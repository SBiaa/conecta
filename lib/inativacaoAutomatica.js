const prisma = require('../db')

// Quantas mensalidades vencidas e em aberto levam à inativação automática.
const LIMITE = Number(process.env.INATIVACAO_LIMITE_MENSALIDADES) || 4

function inicioDeHoje() {
  const agora = new Date()
  return new Date(Date.UTC(agora.getFullYear(), agora.getMonth(), agora.getDate()))
}

// Matrículas ativas com LIMITE ou mais mensalidades vencidas e ainda pendentes.
async function encontrarCandidatas() {
  const pagamentos = await prisma.pagamento.findMany({
    where: {
      tipo: 'MENSALIDADE',
      status: 'PENDENTE',
      vencimento: { lt: inicioDeHoje() },
      matricula: { ativa: true }
    },
    orderBy: { vencimento: 'asc' },
    select: {
      id: true,
      matriculaId: true,
      valor: true,
      mesReferencia: true,
      matricula: { select: { usuario: { select: { id: true, nome: true } } } }
    }
  })

  const porMatricula = new Map()
  for (const p of pagamentos) {
    const atual = porMatricula.get(p.matriculaId) ?? {
      matriculaId: p.matriculaId,
      usuario: p.matricula.usuario,
      pagamentoIds: [],
      meses: [],
      valor: 0
    }
    atual.pagamentoIds.push(p.id)
    atual.meses.push(p.mesReferencia)
    atual.valor += Number(p.valor)
    porMatricula.set(p.matriculaId, atual)
  }

  return [...porMatricula.values()].filter((c) => c.pagamentoIds.length >= LIMITE)
}

// Inativa as candidatas: encerra a matrícula, cancela as cobranças em aberto
// (mesma regra do encerramento manual) e grava a auditoria com os ids
// cancelados, para a reativação conseguir restaurá-los.
// "apenas": lista opcional de ids de matrícula, para rodar só para um grupo.
async function executar(apenas) {
  const todas = await encontrarCandidatas()
  const candidatas = apenas ? todas.filter((c) => apenas.includes(c.matriculaId)) : todas
  const inativadas = []

  for (const c of candidatas) {
    await prisma.$transaction(async (tx) => {
      // Reconfere dentro da transação: alguém pode ter encerrado ou pago nesse meio tempo.
      const matricula = await tx.matricula.findUnique({
        where: { id: c.matriculaId },
        select: { ativa: true }
      })
      if (!matricula?.ativa) return

      const pendentes = await tx.pagamento.findMany({
        where: {
          matriculaId: c.matriculaId,
          status: 'PENDENTE'
        },
        select: { id: true, tipo: true, vencimento: true }
      })
      const vencidas = pendentes.filter(
        (p) => p.tipo === 'MENSALIDADE' && p.vencimento < inicioDeHoje()
      )
      if (vencidas.length < LIMITE) return

      const ids = pendentes.map((p) => p.id)
      await tx.pagamento.updateMany({ where: { id: { in: ids } }, data: { status: 'CANCELADA' } })
      await tx.matricula.update({
        where: { id: c.matriculaId },
        data: { ativa: false, encerradaEm: new Date() }
      })
      await tx.inativacaoAutomatica.create({
        data: {
          matriculaId: c.matriculaId,
          mensalidadesEmAtraso: c.pagamentoIds.length,
          valorEmAtraso: c.valor,
          mesesEmAtraso: c.meses,
          pagamentosCanceladosIds: ids
        }
      })
      inativadas.push(c.matriculaId)
    })
  }

  return inativadas
}

// Só roda sozinha se INATIVACAO_AUTOMATICA_LIGADA=true, para a primeira ativação
// ser uma decisão consciente (antes, dá para conferir com "simular").
function agendar() {
  if (process.env.INATIVACAO_AUTOMATICA_LIGADA !== 'true') {
    console.log('Inativação automática por atraso: desligada (INATIVACAO_AUTOMATICA_LIGADA)')
    return
  }
  const rodar = () =>
    executar()
      .then((ids) => ids.length && console.log(`Inativação automática: ${ids.length} matrícula(s)`))
      .catch((erro) => console.error('Inativação automática falhou', erro))

  setTimeout(rodar, 60 * 1000)
  setInterval(rodar, 6 * 60 * 60 * 1000)
  console.log(`Inativação automática por atraso: ligada (limite ${LIMITE} mensalidades)`)
}

module.exports = { LIMITE, encontrarCandidatas, executar, agendar }
