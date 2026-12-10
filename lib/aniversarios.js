const prisma = require('../db')
const { hojeBrasilISO } = require('../utils/hoje')

// Aniversariantes do mês: associadas com matrícula ativa e professoras.
// Dependentes (crianças) ficam de fora. Só sai o dia — nunca o ano ou a idade.
async function aniversariantesDoMes() {
  const [ano, mes] = hojeBrasilISO().split('-').map(Number)
  const bissexto = new Date(Date.UTC(ano, 1, 29)).getUTCMonth() === 1

  const pessoas = await prisma.usuario.findMany({
    where: {
      status: 'ATIVO',
      responsavelId: null,
      dataNascimento: { not: null },
      OR: [{ papel: 'PROFESSOR' }, { papel: 'ASSOCIADO', matriculas: { some: { ativa: true } } }]
    },
    select: { id: true, nome: true, dataNascimento: true }
  })

  return pessoas
    .filter((p) => p.dataNascimento.getUTCMonth() + 1 === mes)
    .map((p) => {
      let dia = p.dataNascimento.getUTCDate()
      if (mes === 2 && dia === 29 && !bissexto) dia = 28
      return { id: p.id, nome: p.nome, dia }
    })
    .sort((a, b) => a.dia - b.dia || a.nome.localeCompare(b.nome))
}

// Publica no mural um post por aniversariante do dia, para as colegas usarem a
// reação "Parabéns". Roda quando alguém abre o mural; a chave garante um só.
async function publicarAniversariosDeHoje(pessoas) {
  const hoje = hojeBrasilISO()
  const dia = Number(hoje.slice(8, 10))

  for (const pessoa of pessoas.filter((p) => p.dia === dia)) {
    try {
      await prisma.$transaction([
        prisma.publicacaoAutomatica.create({ data: { chave: `aniversario:${pessoa.id}:${hoje}` } }),
        prisma.post.create({
          data: {
            autorId: pessoa.id,
            tipo: 'GERAL',
            conteudo: `🎂 Hoje é o aniversário de ${pessoa.nome}! Vamos dar os parabéns?`
          }
        })
      ])
    } catch (erro) {
      if (erro.code !== 'P2002') console.error('Falha ao publicar aniversário:', erro)
    }
  }
}

module.exports = { aniversariantesDoMes, publicarAniversariosDeHoje }
