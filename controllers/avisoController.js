const prisma = require('../db')
const { hojeBrasil } = require('../utils/hoje')

const SELECT_AVISO = {
  id: true,
  titulo: true,
  texto: true,
  dataInicio: true,
  dataFim: true,
  projeto: { select: { id: true, nome: true } },
  turma: { select: { id: true, nome: true } }
}

const serializar = (aviso) => ({
  ...aviso,
  dataInicio: aviso.dataInicio.toISOString().slice(0, 10),
  dataFim: aviso.dataFim.toISOString().slice(0, 10)
})

// Turmas que interessam a quem está logada: as dela, as que ela dá aula e as
// dos filhos (a mãe precisa saber que a natação foi cancelada).
async function turmasDe(usuarioId) {
  return prisma.turma.findMany({
    where: {
      OR: [
        { professorId: usuarioId },
        {
          matriculaTurmas: {
            some: {
              matricula: {
                ativa: true,
                usuario: { OR: [{ id: usuarioId }, { responsavelId: usuarioId }] }
              }
            }
          }
        }
      ]
    },
    select: { id: true, projetoId: true }
  })
}

// Avisos que ainda valem. A coordenação vê todos.
const listar = async (req, res) => {
  try {
    let alcance = {}
    if (req.usuario.papel !== 'ADMIN') {
      const turmas = await turmasDe(req.usuario.id)
      alcance = {
        OR: [
          { projetoId: null, turmaId: null },
          { turmaId: { in: turmas.map((t) => t.id) } },
          { turmaId: null, projetoId: { in: turmas.map((t) => t.projetoId) } }
        ]
      }
    }
    const avisos = await prisma.avisoAula.findMany({
      where: { dataFim: { gte: hojeBrasil() }, ...alcance },
      orderBy: [{ dataInicio: 'asc' }, { id: 'asc' }],
      select: SELECT_AVISO
    })
    res.json(avisos.map(serializar))
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

const dataValida = (texto) =>
  /^\d{4}-\d{2}-\d{2}$/.test(texto ?? '') && !isNaN(new Date(texto).getTime())

const criar = async (req, res) => {
  const { titulo, texto, dataInicio, dataFim, projetoId, turmaId } = req.body

  if (!titulo || !String(titulo).trim()) {
    return res.status(400).json({ erro: 'Escreva o título do aviso' })
  }
  const fim = dataFim || dataInicio
  if (!dataValida(dataInicio) || !dataValida(fim)) {
    return res.status(400).json({ erro: 'Informe a data' })
  }
  if (fim < dataInicio) {
    return res.status(400).json({ erro: 'A data final não pode ser antes da inicial' })
  }

  try {
    const aviso = await prisma.avisoAula.create({
      data: {
        titulo: String(titulo).trim(),
        texto: texto ? String(texto).trim() || null : null,
        dataInicio: new Date(dataInicio),
        dataFim: new Date(fim),
        // Turma é o alcance mais estreito: se veio turma, o projeto não conta.
        turmaId: turmaId ? Number(turmaId) : null,
        projetoId: !turmaId && projetoId ? Number(projetoId) : null,
        autorId: req.usuario.id
      },
      select: SELECT_AVISO
    })
    res.status(201).json(serializar(aviso))
  } catch (erro) {
    if (erro.code === 'P2003') return res.status(400).json({ erro: 'Projeto ou turma não encontrado' })
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

const apagar = async (req, res) => {
  try {
    await prisma.avisoAula.delete({ where: { id: Number(req.params.id) } })
    res.json({ ok: true })
  } catch (erro) {
    if (erro.code === 'P2025') return res.status(404).json({ erro: 'Aviso não encontrado' })
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

module.exports = { listar, criar, apagar }
