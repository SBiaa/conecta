const prisma = require('../db')

// Dados de contato que a própria pessoa mantém. Nome, CPF, RG e data de
// nascimento ficam com a coordenação: identificam a pessoa nos registros e no
// login, e um erro de digitação ali vira problema difícil de achar depois.
const CAMPOS = {
  telefone: { nome: 'O telefone', max: 20 },
  email: { nome: 'O e-mail', max: 120 },
  cep: { nome: 'O CEP', max: 9 },
  logradouro: { nome: 'A rua', max: 120 },
  numero: { nome: 'O número', max: 20 },
  complemento: { nome: 'O complemento', max: 60 },
  bairro: { nome: 'O bairro', max: 60 },
  cidade: { nome: 'A cidade', max: 60 },
  uf: { nome: 'O estado', max: 2 }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const TELEFONE = /^[0-9 ()+\-]{8,20}$/
const CEP = /^\d{5}-?\d{3}$/

// Devolve { dados } com só o que veio no corpo, ou { erro } com a mensagem
// pronta pro 400. Campo em branco apaga o dado (vira null).
function validarMeusDados(corpo) {
  const dados = {}

  for (const [campo, { nome, max }] of Object.entries(CAMPOS)) {
    if (corpo?.[campo] === undefined) continue

    if (corpo[campo] !== null && typeof corpo[campo] !== 'string') {
      return { erro: `${nome} deve ser um texto` }
    }

    const valor = (corpo[campo] ?? '').trim()
    if (valor === '') {
      dados[campo] = null
      continue
    }
    if (valor.length > max) return { erro: `${nome} deve ter no máximo ${max} caracteres` }

    if (campo === 'email' && !EMAIL.test(valor)) {
      return { erro: 'Esse e-mail não parece certo. Confira e tente de novo.' }
    }
    if (campo === 'telefone' && !TELEFONE.test(valor)) {
      return { erro: 'Esse telefone não parece certo. Use só números, com o DDD.' }
    }
    if (campo === 'cep' && !CEP.test(valor)) {
      return { erro: 'Esse CEP não parece certo. Ele tem 8 números.' }
    }
    if (campo === 'uf' && !/^[A-Za-z]{2}$/.test(valor)) {
      return { erro: 'O estado deve ter 2 letras, como SP.' }
    }

    dados[campo] = campo === 'uf' ? valor.toUpperCase() : valor
  }

  if (Object.keys(dados).length === 0) {
    return { erro: 'Não veio nenhum dado para atualizar' }
  }

  return { dados }
}

const atualizarMeusDados = async (req, res) => {
  const { dados, erro } = validarMeusDados(req.body)
  if (erro) return res.status(400).json({ erro })

  try {
    const usuario = await prisma.usuario.update({
      where: { id: req.usuario.id },
      data: dados,
      select: Object.fromEntries(Object.keys(CAMPOS).map((campo) => [campo, true]))
    })
    res.json(usuario)
  } catch (e) {
    // O e-mail é único no cadastro. A mensagem não diz de quem é: pra quem
    // digita, basta saber que não deu.
    if (e.code === 'P2002') {
      return res.status(400).json({ erro: 'Esse e-mail já está em uso em outro cadastro. Fale com a coordenação.' })
    }
    console.error(e)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

module.exports = { atualizarMeusDados, validarMeusDados }
