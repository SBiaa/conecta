const prisma = require('../db')

// O fuso do servidor pode não ser o de Brasília — monta "hoje" pelos
// componentes locais, mesma abordagem do saudeController/professorController.
function hojeLocalISO() {
  const agora = new Date()
  const ano = agora.getFullYear()
  const mes = String(agora.getMonth() + 1).padStart(2, '0')
  const dia = String(agora.getDate()).padStart(2, '0')
  return `${ano}-${mes}-${dia}`
}

function dataISO(data) {
  return data.toISOString().slice(0, 10)
}

function paraDataUTC(texto) {
  return new Date(`${texto}T00:00:00.000Z`)
}

function serializarConfig(config) {
  return {
    chavePix: config.chavePix,
    pixCopiaCola: config.pixCopiaCola,
    desafioInicio: dataISO(config.desafioInicio),
    desafioFim: dataISO(config.desafioFim),
    desafioMinimoCheckins: config.desafioMinimoCheckins,
    desafioAbertoATodos: config.desafioAbertoATodos,
    desafioPermiteRetroativo: config.desafioPermiteRetroativo
  }
}

// Configuração é uma linha só (id = 1), criada pela migration. Se por algum
// motivo não existir, cria com os valores padrão do schema.
async function obterOuCriarConfig() {
  const existente = await prisma.configuracaoCampanha.findUnique({ where: { id: 1 } })
  if (existente) return existente

  return prisma.configuracaoCampanha.create({
    data: {
      id: 1,
      desafioInicio: paraDataUTC('2026-12-18'),
      desafioFim: paraDataUTC('2027-01-07')
    }
  })
}

/* ---------- configuração (admin) ---------- */

const obterConfiguracao = async (req, res) => {
  try {
    const config = await obterOuCriarConfig()
    res.json(serializarConfig(config))
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

const CAMPOS_DATA = ['desafioInicio', 'desafioFim']
const CAMPOS_BOOLEANOS = ['desafioAbertoATodos', 'desafioPermiteRetroativo']

const atualizarConfiguracao = async (req, res) => {
  const corpo = req.body ?? {}
  const dados = {}

  for (const campo of CAMPOS_DATA) {
    if (corpo[campo] === undefined) continue
    if (!/^\d{4}-\d{2}-\d{2}$/.test(corpo[campo])) {
      return res.status(400).json({ erro: `O campo "${campo}" deve estar no formato AAAA-MM-DD` })
    }
    dados[campo] = paraDataUTC(corpo[campo])
  }

  if (dados.desafioInicio && dados.desafioFim && dados.desafioInicio > dados.desafioFim) {
    return res.status(400).json({ erro: 'A data de início não pode ser depois da data de fim' })
  }

  if (corpo.desafioMinimoCheckins !== undefined) {
    const minimo = Number(corpo.desafioMinimoCheckins)
    if (!Number.isInteger(minimo) || minimo < 1) {
      return res.status(400).json({ erro: 'O mínimo de check-ins deve ser um número inteiro maior que zero' })
    }
    dados.desafioMinimoCheckins = minimo
  }

  for (const campo of CAMPOS_BOOLEANOS) {
    if (corpo[campo] !== undefined) {
      if (typeof corpo[campo] !== 'boolean') {
        return res.status(400).json({ erro: `O campo "${campo}" deve ser verdadeiro ou falso` })
      }
      dados[campo] = corpo[campo]
    }
  }

  if (corpo.chavePix !== undefined) {
    dados.chavePix = corpo.chavePix === null || String(corpo.chavePix).trim() === '' ? null : String(corpo.chavePix).trim()
  }
  if (corpo.pixCopiaCola !== undefined) {
    dados.pixCopiaCola =
      corpo.pixCopiaCola === null || String(corpo.pixCopiaCola).trim() === '' ? null : String(corpo.pixCopiaCola).trim()
  }

  try {
    await obterOuCriarConfig()
    const config = await prisma.configuracaoCampanha.update({ where: { id: 1 }, data: dados })
    res.json(serializarConfig(config))
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

// Leitura por qualquer pessoa logada (chave Pix e regras do desafio não são
// dado sensível) — usada em Contribuições e no Desafio do Recesso.
const minhaConfiguracao = async (req, res) => {
  try {
    const config = await obterOuCriarConfig()
    res.json(serializarConfig(config))
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

/* ---------- permissão (mesmo padrão de podeVerSaudeDe) ---------- */

// Admin gerencia qualquer check-in. Professor só o de quem está numa turma
// dele. Não é dado de saúde, mas segue a mesma regra de "quem lançou a
// chamada/avaliação pode lançar isso também".
async function podeGerenciarDesafioDe(req, usuarioId) {
  if (req.usuario.papel === 'ADMIN') return true
  if (req.usuario.papel !== 'PROFESSOR') return false

  const vinculo = await prisma.matriculaTurma.findFirst({
    where: {
      matricula: { usuarioId, ativa: true },
      turma: { professorId: req.usuario.id }
    },
    select: { id: true }
  })

  return vinculo !== null
}

// "Em dia" com a mesma régua que o resto do app usa (Início, Contribuições):
// nenhuma cobrança pendente, vencida ou não.
async function estaEmDia(usuarioId) {
  const pendentes = await prisma.pagamento.count({
    where: { status: 'PENDENTE', matricula: { usuarioId, ativa: true } }
  })
  return pendentes === 0
}

async function contarCheckins(usuarioId, config) {
  return prisma.desafioCheckIn.count({
    where: { usuarioId, data: { gte: config.desafioInicio, lte: config.desafioFim } }
  })
}

// Marca o início do texto: usado só pra achar (e não duplicar) o post que já
// anunciou essa conquista, não aparece de outro jeito pra quem lê.
const MARCA_CONQUISTA_DESAFIO = '🎉 Completei o Desafio do Recesso'

// Publica no mural em nome da própria associada quando ela bate o mínimo de
// check-ins. Roda tanto no check-in dela quanto no que a professora/admin
// registra por ela — a conquista é dela de qualquer jeito.
async function anunciarConquistaSeNecessario(usuarioId, config) {
  try {
    const jaPostou = await prisma.post.findFirst({
      where: {
        autorId: usuarioId,
        tipo: 'GERAL',
        conteudo: { startsWith: MARCA_CONQUISTA_DESAFIO },
        criadoEm: { gte: config.desafioInicio }
      },
      select: { id: true }
    })
    if (jaPostou) return

    await prisma.post.create({
      data: {
        autorId: usuarioId,
        tipo: 'GERAL',
        conteudo: `${MARCA_CONQUISTA_DESAFIO} "Meu lugar tá guardado"! 🏅`
      }
    })
  } catch (erro) {
    // Não deixa o check-in falhar por causa do post no mural.
    console.error('Falha ao anunciar conquista do desafio no mural:', erro)
  }
}

/* ---------- status e check-in da própria associada ---------- */

const meuStatus = async (req, res) => {
  try {
    const config = await obterOuCriarConfig()
    const usuarioId = req.usuario.id

    const [checkins, emDia] = await Promise.all([
      prisma.desafioCheckIn.findMany({
        where: { usuarioId, data: { gte: config.desafioInicio, lte: config.desafioFim } },
        select: { data: true },
        orderBy: { data: 'asc' }
      }),
      estaEmDia(usuarioId)
    ])

    const diasMarcados = checkins.map((c) => dataISO(c.data))
    const total = diasMarcados.length
    const bloqueado = !config.desafioAbertoATodos && !emDia

    res.json({
      config: serializarConfig(config),
      hoje: hojeLocalISO(),
      diasMarcados,
      totalCheckins: total,
      completou: total >= config.desafioMinimoCheckins,
      emDia,
      bloqueado
    })
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

// Valida a data do check-in contra a janela do desafio, a retroatividade e
// (quando for a própria associada marcando) o bloqueio por contribuição.
// Devolve { data } ou { erro, status }.
async function validarDataCheckin(corpo, config, { ehAutoRegistro, usuarioId }) {
  const texto = corpo?.data ?? hojeLocalISO()

  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
    return { erro: 'A data deve estar no formato AAAA-MM-DD', status: 400 }
  }

  const hoje = hojeLocalISO()
  if (texto > hoje) {
    return { erro: 'Não dá pra marcar um dia no futuro', status: 400 }
  }

  const data = paraDataUTC(texto)
  if (data < config.desafioInicio || data > config.desafioFim) {
    return { erro: 'Essa data está fora do período do desafio', status: 400 }
  }

  if (texto !== hoje && !config.desafioPermiteRetroativo) {
    return { erro: 'Não é possível marcar dias passados neste desafio', status: 400 }
  }

  if (!config.desafioAbertoATodos) {
    const emDia = await estaEmDia(usuarioId)
    if (!emDia) {
      return {
        erro: ehAutoRegistro
          ? 'Para participar do desafio, regularize sua contribuição.'
          : 'Esta associada está com a contribuição pendente — regularize antes de registrar o check-in.',
        status: 403
      }
    }
  }

  return { data, texto }
}

const meuCheckin = async (req, res) => {
  try {
    const config = await obterOuCriarConfig()
    const { data, erro, status } = await validarDataCheckin(req.body, config, {
      ehAutoRegistro: true,
      usuarioId: req.usuario.id
    })
    if (erro) return res.status(status).json({ erro })

    await prisma.desafioCheckIn.upsert({
      where: { usuarioId_data: { usuarioId: req.usuario.id, data } },
      create: { usuarioId: req.usuario.id, data, registradoPorId: req.usuario.id },
      update: {}
    })

    const total = await contarCheckins(req.usuario.id, config)
    const completou = total >= config.desafioMinimoCheckins
    if (completou) await anunciarConquistaSeNecessario(req.usuario.id, config)

    res.status(201).json({ ok: true, totalCheckins: total, completou })
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

/* ---------- registrar/apagar em nome de outra pessoa (professor/admin) ---------- */

const registrarCheckinDaAluna = async (req, res) => {
  const usuarioId = req.params.usuarioId ?? req.params.id

  try {
    const aluna = await prisma.usuario.findUnique({ where: { id: usuarioId }, select: { id: true } })
    if (!aluna) return res.status(404).json({ erro: 'Associada não encontrada' })

    if (!(await podeGerenciarDesafioDe(req, usuarioId))) {
      return res.status(403).json({ erro: 'Acesso negado' })
    }

    const config = await obterOuCriarConfig()
    const { data, erro, status } = await validarDataCheckin(req.body, config, {
      ehAutoRegistro: false,
      usuarioId
    })
    if (erro) return res.status(status).json({ erro })

    await prisma.desafioCheckIn.upsert({
      where: { usuarioId_data: { usuarioId, data } },
      create: { usuarioId, data, registradoPorId: req.usuario.id },
      update: { registradoPorId: req.usuario.id }
    })

    const total = await contarCheckins(usuarioId, config)
    const completou = total >= config.desafioMinimoCheckins
    if (completou) await anunciarConquistaSeNecessario(usuarioId, config)

    res.status(201).json({ ok: true, totalCheckins: total, completou })
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

const apagarCheckinDaAluna = async (req, res) => {
  const usuarioId = req.params.usuarioId ?? req.params.id
  const dataTexto = req.params.data

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataTexto)) {
    return res.status(400).json({ erro: 'Data inválida' })
  }

  try {
    if (!(await podeGerenciarDesafioDe(req, usuarioId))) {
      return res.status(403).json({ erro: 'Acesso negado' })
    }

    await prisma.desafioCheckIn.deleteMany({
      where: { usuarioId, data: paraDataUTC(dataTexto) }
    })

    res.json({ ok: true })
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

// Cartela de uma aluna específica, pra quem vai registrar em nome dela ver o
// que já está marcado (evita duplicar/apagar por engano).
const checkinsDaAluna = async (req, res) => {
  const usuarioId = req.params.usuarioId ?? req.params.id

  try {
    if (!(await podeGerenciarDesafioDe(req, usuarioId))) {
      return res.status(403).json({ erro: 'Acesso negado' })
    }

    const config = await obterOuCriarConfig()
    const checkins = await prisma.desafioCheckIn.findMany({
      where: { usuarioId, data: { gte: config.desafioInicio, lte: config.desafioFim } },
      orderBy: { data: 'asc' }
    })

    const diasMarcados = checkins.map((c) => dataISO(c.data))
    res.json({
      config: serializarConfig(config),
      diasMarcados,
      totalCheckins: diasMarcados.length,
      completou: diasMarcados.length >= config.desafioMinimoCheckins
    })
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

/* ---------- lista do admin ---------- */

const listarAdmin = async (req, res) => {
  const { filtro } = req.query // 'completas' | 'elegiveis' | undefined

  try {
    const config = await obterOuCriarConfig()

    const [associadas, checkins] = await Promise.all([
      prisma.usuario.findMany({
        where: { papel: 'ASSOCIADO', status: 'ATIVO', responsavelId: null },
        select: { id: true, nome: true },
        orderBy: { nome: 'asc' }
      }),
      prisma.desafioCheckIn.findMany({
        where: { data: { gte: config.desafioInicio, lte: config.desafioFim } },
        select: { usuarioId: true }
      })
    ])

    const contagem = new Map()
    for (const c of checkins) {
      contagem.set(c.usuarioId, (contagem.get(c.usuarioId) ?? 0) + 1)
    }

    let resultado = associadas.map((a) => {
      const totalCheckins = contagem.get(a.id) ?? 0
      const completou = totalCheckins >= config.desafioMinimoCheckins
      return { usuarioId: a.id, nome: a.nome, totalCheckins, completou, elegivelFigurinha: completou }
    })

    if (filtro === 'completas') resultado = resultado.filter((r) => r.completou)
    if (filtro === 'elegiveis') resultado = resultado.filter((r) => r.elegivelFigurinha)

    res.json({ config: serializarConfig(config), associadas: resultado })
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

module.exports = {
  obterConfiguracao,
  atualizarConfiguracao,
  minhaConfiguracao,
  meuStatus,
  meuCheckin,
  registrarCheckinDaAluna,
  apagarCheckinDaAluna,
  checkinsDaAluna,
  listarAdmin
}
