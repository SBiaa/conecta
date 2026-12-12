const prisma = require('../db')
const { hojeBrasil } = require('../utils/hoje')
const { filtroAlcance } = require('../lib/alcance')

const MAX_PERGUNTAS = 20
const MAX_OPCOES = 8

const limpar = (texto) => (typeof texto === 'string' ? texto.trim() : '')

const estaAberta = (enquete) =>
  !enquete.encerradaEm && (!enquete.encerraEm || enquete.encerraEm >= hojeBrasil())

const INCLUDE = {
  projeto: { select: { id: true, nome: true } },
  turma: { select: { id: true, nome: true } },
  perguntas: {
    orderBy: { ordem: 'asc' },
    include: {
      opcoes: {
        orderBy: { ordem: 'asc' },
        include: { _count: { select: { respostas: true } } }
      }
    }
  },
  _count: { select: { participacoes: true } }
}

// Resultado e gabarito só saem quando `revelar` é verdadeiro. Antes disso nem
// vão na resposta: quem abrir o navegador não descobre a certa do quiz.
function serializar(enquete, { revelar, participacao }) {
  const marcadas = participacao ? participacao.respostas.map((r) => r.opcaoId) : null
  const ehQuiz = enquete.tipo === 'QUIZ'
  const corretas = new Set(
    enquete.perguntas.flatMap((p) => p.opcoes.filter((o) => o.correta).map((o) => o.id))
  )
  return {
    id: enquete.id,
    tipo: enquete.tipo,
    titulo: enquete.titulo,
    descricao: enquete.descricao,
    secreta: enquete.secreta,
    encerraEm: enquete.encerraEm ? enquete.encerraEm.toISOString().slice(0, 10) : null,
    aberta: estaAberta(enquete),
    projeto: enquete.projeto,
    turma: enquete.turma,
    criadoEm: enquete.criadoEm,
    totalRespostas: enquete._count.participacoes,
    minhasRespostas: marcadas,
    acertos: ehQuiz && marcadas ? marcadas.filter((id) => corretas.has(id)).length : null,
    perguntas: enquete.perguntas.map((p) => ({
      id: p.id,
      texto: p.texto,
      ...(revelar ? { explicacao: p.explicacao } : {}),
      opcoes: p.opcoes.map((o) => ({
        id: o.id,
        texto: o.texto,
        ...(revelar ? { votos: o._count.respostas } : {}),
        ...(revelar && ehQuiz ? { correta: o.correta } : {})
      }))
    }))
  }
}

// A coordenação vê todas, com resultado. As outras pessoas veem as que são
// para elas, e o resultado só depois de responder (ou quando encerra).
const listar = async (req, res) => {
  const ehAdmin = req.usuario.papel === 'ADMIN'
  try {
    const enquetes = await prisma.enquete.findMany({
      where: ehAdmin ? {} : await filtroAlcance(req.usuario.id),
      orderBy: { id: 'desc' },
      include: {
        ...INCLUDE,
        participacoes: {
          where: ehAdmin ? {} : { usuarioId: req.usuario.id },
          orderBy: { usuario: { nome: 'asc' } },
          select: {
            usuario: { select: { id: true, nome: true } },
            respostas: { select: { opcaoId: true } }
          }
        }
      }
    })

    res.json(
      enquetes.map((enquete) => {
        if (!ehAdmin) {
          const participacao = enquete.participacoes[0] ?? null
          const revelar = participacao !== null || !estaAberta(enquete)
          return serializar(enquete, { revelar, participacao })
        }
        return {
          ...serializar(enquete, { revelar: true, participacao: null }),
          // null = secreta: nem a lista de quem já respondeu sai daqui.
          participantes: enquete.secreta
            ? null
            : enquete.participacoes.map((p) => ({
                id: p.usuario.id,
                nome: p.usuario.nome,
                opcoes: p.respostas.map((r) => r.opcaoId)
              }))
        }
      })
    )
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

// Confere e limpa as perguntas. Devolve { erro } ou { perguntas }.
function lerPerguntas(perguntas, ehQuiz) {
  if (!Array.isArray(perguntas) || perguntas.length === 0) {
    return { erro: 'Escreva pelo menos uma pergunta' }
  }
  if (perguntas.length > MAX_PERGUNTAS) {
    return { erro: `No máximo ${MAX_PERGUNTAS} perguntas` }
  }

  const prontas = []
  for (const [i, pergunta] of perguntas.entries()) {
    const numero = i + 1
    const texto = limpar(pergunta?.texto)
    if (!texto) return { erro: `Escreva a pergunta ${numero}` }

    const opcoes = (Array.isArray(pergunta.opcoes) ? pergunta.opcoes : [])
      .map((o) => ({ texto: limpar(o?.texto), correta: ehQuiz && o?.correta === true }))
      .filter((o) => o.texto)
    if (opcoes.length < 2) return { erro: `A pergunta ${numero} precisa de pelo menos 2 respostas` }
    if (opcoes.length > MAX_OPCOES) {
      return { erro: `A pergunta ${numero} pode ter no máximo ${MAX_OPCOES} respostas` }
    }
    if (new Set(opcoes.map((o) => o.texto.toLowerCase())).size !== opcoes.length) {
      return { erro: `A pergunta ${numero} tem respostas repetidas` }
    }
    if (ehQuiz && opcoes.filter((o) => o.correta).length !== 1) {
      return { erro: `Marque a resposta certa da pergunta ${numero}` }
    }

    prontas.push({
      ordem: i,
      texto,
      explicacao: ehQuiz ? limpar(pergunta.explicacao) || null : null,
      opcoes: { create: opcoes.map((o, ordem) => ({ ...o, ordem })) }
    })
  }
  return { perguntas: prontas }
}

const criar = async (req, res) => {
  const { tipo, titulo, descricao, secreta, encerraEm, projetoId, turmaId } = req.body ?? {}

  if (tipo !== 'ENQUETE' && tipo !== 'QUIZ') {
    return res.status(400).json({ erro: 'Escolha enquete ou quiz' })
  }
  if (!limpar(titulo)) return res.status(400).json({ erro: 'Escreva o título' })

  let prazo = null
  if (encerraEm) {
    prazo = /^\d{4}-\d{2}-\d{2}$/.test(encerraEm) ? new Date(encerraEm) : new Date(NaN)
    if (isNaN(prazo.getTime())) return res.status(400).json({ erro: 'Data final inválida' })
    if (prazo < hojeBrasil()) return res.status(400).json({ erro: 'A data final já passou' })
  }

  const { erro: erroPerguntas, perguntas } = lerPerguntas(req.body.perguntas, tipo === 'QUIZ')
  if (erroPerguntas) return res.status(400).json({ erro: erroPerguntas })

  try {
    const enquete = await prisma.enquete.create({
      data: {
        tipo,
        titulo: limpar(titulo),
        descricao: limpar(descricao) || null,
        secreta: secreta === true,
        encerraEm: prazo,
        // Turma é o alcance mais estreito: se veio turma, o projeto não conta.
        turmaId: turmaId ? Number(turmaId) : null,
        projetoId: !turmaId && projetoId ? Number(projetoId) : null,
        perguntas: { create: perguntas }
      },
      select: { id: true }
    })
    res.status(201).json(enquete)
  } catch (erro) {
    if (erro.code === 'P2003') return res.status(400).json({ erro: 'Projeto ou turma não encontrado' })
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

const mudarSituacao = async (req, res) => {
  const { aberta } = req.body ?? {}
  if (typeof aberta !== 'boolean') return res.status(400).json({ erro: 'Informe a situação' })

  try {
    const enquete = await prisma.enquete.findUnique({ where: { id: Number(req.params.id) } })
    if (!enquete) return res.status(404).json({ erro: 'Enquete não encontrada' })

    // Reabrir depois do prazo só faz sentido sem o prazo antigo.
    const vencida = enquete.encerraEm && enquete.encerraEm < hojeBrasil()
    await prisma.enquete.update({
      where: { id: enquete.id },
      data: aberta
        ? { encerradaEm: null, ...(vencida ? { encerraEm: null } : {}) }
        : { encerradaEm: new Date() }
    })
    res.json({ ok: true })
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

const apagar = async (req, res) => {
  try {
    await prisma.enquete.delete({ where: { id: Number(req.params.id) } })
    res.json({ ok: true })
  } catch (erro) {
    if (erro.code === 'P2025') return res.status(404).json({ erro: 'Enquete não encontrada' })
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

// Corpo: { opcoes: [id, id...] }, uma opção de cada pergunta. Devolve a enquete
// já com o resultado (e o gabarito, no quiz).
const responder = async (req, res) => {
  const enqueteId = Number(req.params.id)
  const usuarioId = req.usuario.id
  const escolhidas = req.body?.opcoes

  if (!Array.isArray(escolhidas)) return res.status(400).json({ erro: 'Escolha uma resposta' })

  try {
    const enquete = await prisma.enquete.findFirst({
      where: { id: enqueteId, ...(await filtroAlcance(usuarioId)) },
      include: INCLUDE
    })
    if (!enquete) return res.status(404).json({ erro: 'Enquete não encontrada' })
    if (!estaAberta(enquete)) return res.status(409).json({ erro: 'Esta enquete já foi encerrada' })

    const respostas = []
    for (const pergunta of enquete.perguntas) {
      const marcadas = pergunta.opcoes.filter((o) => escolhidas.includes(o.id))
      if (marcadas.length !== 1) {
        return res.status(400).json({ erro: 'Escolha uma resposta em cada pergunta' })
      }
      respostas.push({ perguntaId: pergunta.id, opcaoId: marcadas[0].id })
    }

    await prisma.enqueteParticipacao.create({
      data: { enqueteId, usuarioId, respostas: { create: respostas } }
    })

    const atualizada = await prisma.enquete.findUnique({ where: { id: enqueteId }, include: INCLUDE })
    res.status(201).json(serializar(atualizada, { revelar: true, participacao: { respostas } }))
  } catch (erro) {
    if (erro.code === 'P2002') return res.status(409).json({ erro: 'Você já respondeu' })
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

module.exports = { listar, criar, mudarSituacao, apagar, responder }
