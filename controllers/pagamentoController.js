const prisma = require('../db')
const { planosDoProjeto, projetoDaMatricula } = require('../utils/planos')
const { hojeBrasil } = require('../utils/hoje')

const SELECT_TURMAS_MATRICULA = {
  usuario: { select: { nome: true } },
  turmasVinculadas: {
    select: {
      dias: true,
      turma: { select: { nome: true, projeto: { select: { nome: true } } } }
    }
  }
}

function reshapeMatricula(matricula) {
  const { turmasVinculadas, ...resto } = matricula
  return {
    ...resto,
    turmas: turmasVinculadas.map((vinculo) => ({ ...vinculo.turma, diasContratados: vinculo.dias }))
  }
}

const listar = async (req, res) => {
  const { mes, status, tipo, projetoId, usuarioId } = req.query

  if (!mes && !usuarioId) {
    return res.status(400).json({ erro: 'O parâmetro "mes" é obrigatório' })
  }

  try {
    const pagamentos = await prisma.pagamento.findMany({
      where: {
        ...(mes ? { mesReferencia: mes } : {}),
        ...(status ? { status } : {}),
        ...(tipo ? { tipo } : {}),
        ...(projetoId ? { matricula: { turmasVinculadas: { some: { turma: { projetoId: Number(projetoId) } } } } } : {}),
        ...(usuarioId ? { matricula: { usuarioId } } : {})
      },
      orderBy: usuarioId
        ? [{ mesReferencia: 'desc' }]
        : [{ matricula: { usuario: { nome: 'asc' } } }],
      select: {
        id: true,
        tipo: true,
        valor: true,
        status: true,
        mesReferencia: true,
        vencimento: true,
        dataPagamento: true,
        formaPagamento: true,
        editadoEm: true,
        matricula: { select: SELECT_TURMAS_MATRICULA }
      }
    })
    res.json(pagamentos.map((p) => ({ ...p, matricula: reshapeMatricula(p.matricula) })))
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

const marcarComoPaga = async (req, res) => {
  const { id } = req.params
  const { dataPagamento, formaPagamento, valor } = req.body

  // 1. validação: a data tem que vir
  if (!dataPagamento) {
    return res.status(400).json({ erro: 'Informe a dataPagamento. Ex: "2026-06-05"' })
  }

  // 2. converte string -> Date e checa se é válida
  const data = new Date(dataPagamento)
  if (isNaN(data.getTime())) {
    return res.status(400).json({ erro: 'dataPagamento inválida. Use o formato AAAA-MM-DD' })
  }

  // 3. validação: formaPagamento obrigatória e dentro do enum
  if (!formaPagamento) {
    return res.status(400).json({ erro: 'O campo "formaPagamento" é obrigatório' })
  }

  if (!['DINHEIRO', 'PIX', 'CARTAO', 'ABONADO'].includes(formaPagamento)) {
    return res.status(400).json({ erro: 'formaPagamento inválida. Use DINHEIRO, PIX, CARTAO ou ABONADO' })
  }

  // 4. validação: valor obrigatório (0 é aceito — isenção). Abonado é sempre isenção total.
  const valorFinal = formaPagamento === 'ABONADO' ? 0 : Number(valor)
  if (formaPagamento !== 'ABONADO' && (valor === undefined || valor === null || valor === '' || isNaN(valorFinal) || valorFinal < 0)) {
    return res.status(400).json({ erro: 'O campo "valor" é obrigatório e não pode ser negativo' })
  }

  try {
    const pagamento = await prisma.pagamento.update({
      where: { id: Number(id) },
      data: {
        status: 'PAGA',
        dataPagamento: data,
        formaPagamento,
        valor: valorFinal
      }
    })
    res.json(pagamento)
  } catch (erro) {
    if (erro.code === 'P2025') {
      return res.status(404).json({ erro: 'Pagamento não encontrado' })
    }
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

// Corrige um pagamento já lançado (valor digitado errado, forma de pagamento
// ou mês/vencimento errados) — diferente de marcarComoPaga, não mexe no status
// nem exige dataPagamento, e funciona tanto pra PENDENTE quanto pra PAGA.
const atualizar = async (req, res) => {
  const { id } = req.params
  const { valor, formaPagamento, mesReferencia, vencimento, dataPagamento } = req.body

  if (formaPagamento !== undefined && formaPagamento !== null && !['DINHEIRO', 'PIX', 'CARTAO', 'ABONADO'].includes(formaPagamento)) {
    return res.status(400).json({ erro: 'formaPagamento inválida. Use DINHEIRO, PIX, CARTAO ou ABONADO' })
  }

  const ehAbonado = formaPagamento === 'ABONADO'
  if (valor !== undefined && !ehAbonado && (isNaN(Number(valor)) || Number(valor) < 0)) {
    return res.status(400).json({ erro: 'O campo "valor" não pode ser negativo' })
  }

  if (mesReferencia !== undefined && mesReferencia.trim() === '') {
    return res.status(400).json({ erro: 'O campo "mesReferencia" não pode ficar vazio' })
  }

  let dataVencimento
  if (vencimento !== undefined) {
    dataVencimento = new Date(vencimento)
    if (isNaN(dataVencimento.getTime())) {
      return res.status(400).json({ erro: 'vencimento inválido. Use o formato AAAA-MM-DD' })
    }
  }

  let dataPaga
  if (dataPagamento !== undefined) {
    dataPaga = new Date(dataPagamento)
    if (isNaN(dataPaga.getTime())) {
      return res.status(400).json({ erro: 'dataPagamento inválida. Use o formato AAAA-MM-DD' })
    }
  }

  try {
    const atual = await prisma.pagamento.findUnique({
      where: { id: Number(id) },
      select: { status: true, tipo: true, matriculaId: true, mesReferencia: true }
    })
    if (!atual) {
      return res.status(404).json({ erro: 'Pagamento não encontrado' })
    }

    // Data do pagamento só existe em cobrança paga — numa pendente ela é
    // preenchida ao registrar o pagamento.
    if (dataPaga && atual.status !== 'PAGA') {
      return res.status(400).json({ erro: 'Só é possível mudar a data do pagamento de uma cobrança paga' })
    }

    // Trocar o mês não pode criar duas mensalidades da mesma matrícula no mesmo mês.
    const novoMes = mesReferencia !== undefined ? mesReferencia.trim() : undefined
    if (novoMes && novoMes !== atual.mesReferencia && atual.tipo === 'MENSALIDADE') {
      const conflito = await prisma.pagamento.findFirst({
        where: { matriculaId: atual.matriculaId, mesReferencia: novoMes, tipo: 'MENSALIDADE', id: { not: Number(id) } },
        select: { id: true }
      })
      if (conflito) {
        return res.status(409).json({
          erro: 'Já existe uma mensalidade desta matrícula para o mês escolhido. Se o pagamento foi lançado no mês errado, desfaça o pagamento e registre no mês certo.'
        })
      }
    }

    const pagamento = await prisma.pagamento.update({
      where: { id: Number(id) },
      data: {
        ...(valor !== undefined ? { valor: ehAbonado ? 0 : Number(valor) } : {}),
        ...(formaPagamento !== undefined ? { formaPagamento } : {}),
        ...(novoMes !== undefined ? { mesReferencia: novoMes } : {}),
        ...(dataVencimento ? { vencimento: dataVencimento } : {}),
        ...(dataPaga ? { dataPagamento: dataPaga } : {}),
        editadoEm: new Date(),
        editadoPorId: req.usuario.id
      }
    })
    res.json(pagamento)
  } catch (erro) {
    if (erro.code === 'P2025') {
      return res.status(404).json({ erro: 'Pagamento não encontrado' })
    }
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

// Desfaz um pagamento registrado por engano (ex.: lançado em novembro quando a
// aluna pagou outubro): a cobrança volta a ficar pendente, sem data nem forma
// de pagamento. Mensalidade volta ao valor do plano, porque o registro pode ter
// mudado o valor (desconto, abonado = R$0).
const desfazerPagamento = async (req, res) => {
  const { id } = req.params

  try {
    const atual = await prisma.pagamento.findUnique({
      where: { id: Number(id) },
      select: { status: true, tipo: true, valor: true, matricula: { select: { id: true, frequenciaSemanal: true } } }
    })
    if (!atual) {
      return res.status(404).json({ erro: 'Pagamento não encontrado' })
    }
    if (atual.status !== 'PAGA') {
      return res.status(400).json({ erro: 'Só é possível desfazer uma cobrança que está paga' })
    }

    let valor = atual.valor
    if (atual.tipo === 'MENSALIDADE') {
      const projetoId = await projetoDaMatricula(atual.matricula.id)
      const PLANOS = projetoId ? await planosDoProjeto(projetoId) : {}
      if (PLANOS[atual.matricula.frequenciaSemanal] !== undefined) {
        valor = PLANOS[atual.matricula.frequenciaSemanal]
      }
    }

    const pagamento = await prisma.pagamento.update({
      where: { id: Number(id) },
      data: {
        status: 'PENDENTE',
        dataPagamento: null,
        formaPagamento: null,
        valor,
        editadoEm: new Date(),
        editadoPorId: req.usuario.id
      }
    })
    res.json(pagamento)
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

const gerarMes = async (req, res) => {
  const { projetoId, mesReferencia, vencimento } = req.body

  if (!projetoId) {
    return res.status(400).json({ erro: 'O campo "projetoId" é obrigatório' })
  }

  if (!mesReferencia || mesReferencia.trim() === '') {
    return res.status(400).json({ erro: 'O campo "mesReferencia" é obrigatório' })
  }

  if (!vencimento) {
    return res.status(400).json({ erro: 'O campo "vencimento" é obrigatório' })
  }

  try {
    const PLANOS = await planosDoProjeto(Number(projetoId))

    const matriculas = await prisma.matricula.findMany({
      where: {
        ativa: true,
        turmasVinculadas: { some: { turma: { projetoId: Number(projetoId) } } }
      },
      select: { id: true, frequenciaSemanal: true, usuario: { select: { nome: true } } }
    })

    // Só mensalidades contam como "já gerado": uma inscrição no mesmo mês não pode
    // fazer a mensalidade daquela matrícula ser pulada.
    const existentes = await prisma.pagamento.findMany({
      where: {
        mesReferencia,
        tipo: 'MENSALIDADE',
        status: { not: 'CANCELADA' },
        matriculaId: { in: matriculas.map((matricula) => matricula.id) }
      },
      select: { matriculaId: true }
    })
    const matriculasComPagamento = new Set(existentes.map((pagamento) => pagamento.matriculaId))

    const matriculasParaGerar = matriculas.filter((matricula) => !matriculasComPagamento.has(matricula.id))

    const pendentes = matriculasParaGerar
      .filter((matricula) => PLANOS[matricula.frequenciaSemanal] === undefined)
      .map((matricula) => ({ matriculaId: matricula.id, nome: matricula.usuario.nome }))

    const matriculasComValor = matriculasParaGerar.filter((matricula) => PLANOS[matricula.frequenciaSemanal] !== undefined)

    const criados = await prisma.$transaction(
      matriculasComValor.map((matricula) =>
        prisma.pagamento.create({
          data: {
            tipo: 'MENSALIDADE',
            valor: PLANOS[matricula.frequenciaSemanal],
            mesReferencia,
            vencimento: new Date(vencimento),
            status: 'PENDENTE',
            matriculaId: matricula.id
          }
        })
      )
    )

    res.status(201).json({ criados, pendentes })
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

// Gera a mensalidade de uma matrícula só — usado quando a aluna entra depois
// que o "gerar mensalidades" do mês já rodou.
const gerarParaMatricula = async (req, res) => {
  const { matriculaId, mesReferencia, vencimento } = req.body

  if (!matriculaId) {
    return res.status(400).json({ erro: 'O campo "matriculaId" é obrigatório' })
  }

  if (!mesReferencia || mesReferencia.trim() === '') {
    return res.status(400).json({ erro: 'O campo "mesReferencia" é obrigatório' })
  }

  if (!vencimento) {
    return res.status(400).json({ erro: 'O campo "vencimento" é obrigatório' })
  }

  const dataVencimento = new Date(vencimento)
  if (isNaN(dataVencimento.getTime())) {
    return res.status(400).json({ erro: 'vencimento inválido. Use o formato AAAA-MM-DD' })
  }

  try {
    const matricula = await prisma.matricula.findUnique({
      where: { id: Number(matriculaId) },
      select: { id: true, ativa: true, frequenciaSemanal: true }
    })

    if (!matricula) {
      return res.status(404).json({ erro: 'Matrícula não encontrada' })
    }

    const projetoId = await projetoDaMatricula(matricula.id)
    const PLANOS = projetoId ? await planosDoProjeto(projetoId) : {}
    const valor = PLANOS[matricula.frequenciaSemanal]
    if (valor === undefined) {
      return res.status(400).json({
        erro: 'Esta matrícula não tem um plano válido. Ajuste o plano antes de gerar a mensalidade.'
      })
    }

    const jaExiste = await prisma.pagamento.findFirst({
      where: { matriculaId: matricula.id, mesReferencia, tipo: 'MENSALIDADE', status: { not: 'CANCELADA' } },
      select: { id: true }
    })

    if (jaExiste) {
      return res.status(409).json({
        erro: 'Já existe uma mensalidade desta matrícula para o mês escolhido'
      })
    }

    const pagamento = await prisma.pagamento.create({
      data: {
        tipo: 'MENSALIDADE',
        valor,
        mesReferencia,
        vencimento: dataVencimento,
        status: 'PENDENTE',
        matriculaId: matricula.id
      }
    })

    res.status(201).json(pagamento)
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

const atrasados = async (req, res) => {
  const { projetoId } = req.query

  try {
    const pagamentos = await prisma.pagamento.findMany({
      where: {
        status: 'PENDENTE',
        vencimento: { lt: new Date() },
        matricula: {
          ativa: true,
          ...(projetoId ? { turmasVinculadas: { some: { turma: { projetoId: Number(projetoId) } } } } : {})
        }
      },
      orderBy: { vencimento: 'asc' },
      select: {
        id: true,
        tipo: true,
        valor: true,
        vencimento: true,
        mesReferencia: true,
        matricula: { select: SELECT_TURMAS_MATRICULA }
      }
    })
    res.json(pagamentos.map((p) => ({ ...p, matricula: reshapeMatricula(p.matricula) })))
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

// Mesmos atrasados, mas uma linha por aluna (matrícula), com a última presença —
// pra coordenação decidir rápido quem parou de vir e encerrar a matrícula.
const atrasadosPorAluna = async (req, res) => {
  const { projetoId } = req.query

  try {
    const pagamentos = await prisma.pagamento.findMany({
      where: {
        status: 'PENDENTE',
        vencimento: { lt: new Date() },
        matricula: {
          ativa: true,
          ...(projetoId ? { turmasVinculadas: { some: { turma: { projetoId: Number(projetoId) } } } } : {})
        }
      },
      orderBy: { vencimento: 'asc' },
      select: { matriculaId: true, valor: true, vencimento: true, mesReferencia: true }
    })

    const porMatricula = new Map()
    for (const p of pagamentos) {
      const atual = porMatricula.get(p.matriculaId)
      if (atual) {
        atual.quantidade += 1
        atual.total += Number(p.valor)
        atual.meses.push(p.mesReferencia)
      } else {
        porMatricula.set(p.matriculaId, {
          quantidade: 1,
          total: Number(p.valor),
          vencimentoMaisAntigo: p.vencimento,
          meses: [p.mesReferencia]
        })
      }
    }

    const ids = [...porMatricula.keys()]
    const [matriculas, presencas] = await Promise.all([
      prisma.matricula.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          dataInicio: true,
          usuario: { select: { id: true, nome: true } },
          turmasVinculadas: {
            select: { turma: { select: { id: true, nome: true, projeto: { select: { id: true, nome: true } } } } }
          }
        }
      }),
      prisma.presenca.groupBy({
        by: ['matriculaId'],
        where: { matriculaId: { in: ids }, presente: true },
        _max: { data: true }
      })
    ])
    const ultimaPresenca = new Map(presencas.map((p) => [p.matriculaId, p._max.data]))

    const resultado = matriculas.map((m) => ({
      matriculaId: m.id,
      dataInicio: m.dataInicio,
      usuario: m.usuario,
      turmas: m.turmasVinculadas.map((v) => v.turma),
      ultimaPresenca: ultimaPresenca.get(m.id) ?? null,
      ...porMatricula.get(m.id)
    }))
    resultado.sort((a, b) => a.usuario.nome.localeCompare(b.usuario.nome, 'pt-BR'))

    res.json(resultado)
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

// Cobranças que vencem de hoje até daqui a N dias, para a coordenação mandar o
// lembrete antes de virar atraso. Criança não tem telefone: vale o responsável.
const aVencer = async (req, res) => {
  const dias = Math.min(Math.max(Number(req.query.dias) || 5, 1), 31)
  const inicio = hojeBrasil()
  const fim = new Date(inicio.getTime() + (dias + 1) * 24 * 60 * 60 * 1000)

  try {
    const pagamentos = await prisma.pagamento.findMany({
      where: { status: 'PENDENTE', vencimento: { gte: inicio, lt: fim }, matricula: { ativa: true } },
      orderBy: [{ vencimento: 'asc' }, { matricula: { usuario: { nome: 'asc' } } }],
      select: {
        id: true,
        tipo: true,
        valor: true,
        vencimento: true,
        mesReferencia: true,
        lembreteEnviadoEm: true,
        matricula: {
          select: {
            usuario: {
              select: {
                id: true,
                nome: true,
                telefone: true,
                responsavel: { select: { nome: true, telefone: true } }
              }
            }
          }
        }
      }
    })
    res.json(pagamentos.map(({ matricula, ...p }) => ({ ...p, usuario: matricula.usuario })))
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

const marcarLembrete = async (req, res) => {
  try {
    const { lembreteEnviadoEm } = await prisma.pagamento.update({
      where: { id: Number(req.params.id) },
      data: { lembreteEnviadoEm: new Date() }
    })
    res.json({ lembreteEnviadoEm })
  } catch (erro) {
    if (erro.code === 'P2025') return res.status(404).json({ erro: 'Pagamento não encontrado' })
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

module.exports = { aVencer, marcarLembrete, listar, marcarComoPaga, atualizar, desfazerPagamento, gerarMes, gerarParaMatricula, atrasados, atrasadosPorAluna }
