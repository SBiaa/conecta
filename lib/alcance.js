const prisma = require('../db')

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

// Filtro do que foi publicado para a pessoa: para todo mundo, para um projeto
// ou para uma turma dela. Serve para avisos e enquetes.
async function filtroAlcance(usuarioId) {
  const turmas = await turmasDe(usuarioId)
  return {
    OR: [
      { projetoId: null, turmaId: null },
      { turmaId: { in: turmas.map((t) => t.id) } },
      { turmaId: null, projetoId: { in: turmas.map((t) => t.projetoId) } }
    ]
  }
}

module.exports = { filtroAlcance }
