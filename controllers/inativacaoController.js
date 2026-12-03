const prisma = require('../db')
const { LIMITE, encontrarCandidatas, executar } = require('../lib/inativacaoAutomatica')

// ?revisada=false lista só as que ainda aguardam conferência.
const listar = async (req, res) => {
  const { revisada } = req.query
  try {
    const itens = await prisma.inativacaoAutomatica.findMany({
      where: revisada === 'false' ? { revisadaEm: null } : revisada === 'true' ? { revisadaEm: { not: null } } : {},
      orderBy: { criadaEm: 'desc' },
      select: {
        id: true,
        criadaEm: true,
        mensalidadesEmAtraso: true,
        valorEmAtraso: true,
        mesesEmAtraso: true,
        revisadaEm: true,
        resultado: true,
        cobrancasRestauradas: true,
        matricula: {
          select: {
            id: true,
            ativa: true,
            usuario: { select: { id: true, nome: true } },
            turmasVinculadas: {
              select: { turma: { select: { nome: true, projeto: { select: { nome: true } } } } }
            }
          }
        }
      }
    })
    res.json(
      itens.map(({ matricula, ...resto }) => ({
        ...resto,
        matriculaId: matricula.id,
        matriculaAtiva: matricula.ativa,
        usuario: matricula.usuario,
        turmas: matricula.turmasVinculadas.map((v) => v.turma)
      }))
    )
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

// Quem seria inativada se a regra rodasse agora (não altera nada).
const simular = async (req, res) => {
  try {
    const candidatas = await encontrarCandidatas()
    res.json({
      limite: LIMITE,
      candidatas: candidatas.map((c) => ({
        matriculaId: c.matriculaId,
        usuario: c.usuario,
        mensalidadesEmAtraso: c.pagamentoIds.length,
        valorEmAtraso: c.valor,
        mesesEmAtraso: c.meses
      }))
    })
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

const rodarAgora = async (req, res) => {
  try {
    const inativadas = await executar()
    res.json({ inativadas: inativadas.length })
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

// Reativa a matrícula. Com restaurarCobrancas, as cobranças que a inativação
// cancelou voltam a pendentes (a coordenação dá baixa pela tela de cobranças).
const reativar = async (req, res) => {
  const id = Number(req.params.id)
  const restaurar = req.body?.restaurarCobrancas === true

  try {
    const resultado = await prisma.$transaction(async (tx) => {
      const registro = await tx.inativacaoAutomatica.findUnique({
        where: { id },
        include: { matricula: { select: { ativa: true } } }
      })
      if (!registro) return { status: 404, erro: 'Registro não encontrado' }
      if (registro.revisadaEm) return { status: 409, erro: 'Este registro já foi revisado' }
      if (registro.matricula.ativa) {
        return { status: 409, erro: 'Esta matrícula já está ativa' }
      }

      let restauradas = 0
      if (restaurar) {
        const r = await tx.pagamento.updateMany({
          where: { id: { in: registro.pagamentosCanceladosIds }, status: 'CANCELADA' },
          data: { status: 'PENDENTE' }
        })
        restauradas = r.count
      }

      await tx.matricula.update({
        where: { id: registro.matriculaId },
        data: { ativa: true, encerradaEm: null }
      })
      await tx.inativacaoAutomatica.update({
        where: { id },
        data: {
          revisadaEm: new Date(),
          revisadaPorId: req.usuario.id,
          resultado: 'REATIVADA',
          cobrancasRestauradas: restauradas
        }
      })
      return { status: 200, corpo: { ok: true, cobrancasRestauradas: restauradas } }
    })

    if (resultado.erro) return res.status(resultado.status).json({ erro: resultado.erro })
    res.json(resultado.corpo)
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

// Confirma que a inativação estava certa: sai da fila de conferência.
const manter = async (req, res) => {
  const id = Number(req.params.id)
  try {
    const registro = await prisma.inativacaoAutomatica.findUnique({ where: { id } })
    if (!registro) return res.status(404).json({ erro: 'Registro não encontrado' })
    if (registro.revisadaEm) return res.status(409).json({ erro: 'Este registro já foi revisado' })

    await prisma.inativacaoAutomatica.update({
      where: { id },
      data: { revisadaEm: new Date(), revisadaPorId: req.usuario.id, resultado: 'MANTIDA_INATIVA' }
    })
    res.json({ ok: true })
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

module.exports = { listar, simular, rodarAgora, reativar, manter }
