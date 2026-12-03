const jwt = require('jsonwebtoken')
const prisma = require('../db')
const drive = require('../lib/googleDrive')

const comErro = (handler) => async (req, res) => {
  try {
    await handler(req, res)
  } catch (erro) {
    console.error(erro)
    if (!res.headersSent) res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

// Endereço de volta cadastrado no Google Cloud. Pode vir fixo da configuração;
// senão é o desta própria API (atrás do proxy do Render, por isso o trust proxy).
const enderecoDeVolta = (req) =>
  process.env.GOOGLE_REDIRECT_URI || `${req.protocol}://${req.get('host')}/integracoes/google/callback`

const status = comErro(async (req, res) => {
  res.json(await drive.conectado())
})

// A coordenação clica em "Conectar Google Drive": devolve o endereço do Google.
// O state leva quem pediu e pra qual site voltar, assinado pra ninguém forjar.
const conectar = comErro(async (req, res) => {
  if (!drive.configurado()) {
    return res.status(503).json({ erro: 'Falta configurar o Google na API (GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET).' })
  }
  const origem = String(req.body?.voltarPara || req.headers.origin || '')
  if (!/^https?:\/\/[^/]+$/.test(origem)) return res.status(400).json({ erro: 'Endereço do site inválido' })

  const redirectUri = enderecoDeVolta(req)
  const state = jwt.sign({ id: req.usuario.id, origem, redirectUri }, process.env.JWT_SECRET, { expiresIn: '15m' })
  res.json({ url: drive.urlDeAutorizacao({ redirectUri, state }) })
})

// O Google manda a pessoa de volta pra cá. Sem login (é o navegador vindo do
// Google); quem garante que foi a coordenação é o state assinado.
const retorno = async (req, res) => {
  let dados
  try {
    dados = jwt.verify(String(req.query.state || ''), process.env.JWT_SECRET)
  } catch {
    return res.status(400).send('Link de conexão vencido. Volte ao Conecta e clique em "Conectar Google Drive" de novo.')
  }
  const voltar = (resultado) => res.redirect(`${dados.origem}/viagens?drive=${encodeURIComponent(resultado)}`)

  try {
    if (req.query.error) return voltar('cancelado')
    const admin = await prisma.usuario.findFirst({ where: { id: dados.id, papel: 'ADMIN', status: 'ATIVO' } })
    if (!admin) return voltar('erro')

    const { refreshToken, email } = await drive.trocarCodigo({ code: String(req.query.code || ''), redirectUri: dados.redirectUri })
    await prisma.integracaoGoogle.upsert({
      where: { id: 1 },
      create: { id: 1, email, refreshToken, conectadoPorId: admin.id },
      update: { email, refreshToken, conectadoPorId: admin.id, conectadoEm: new Date() }
    })
    voltar('conectado')
  } catch (erro) {
    console.error('Conexão com o Google Drive', erro)
    voltar(erro instanceof drive.ErroDrive && /permissão/.test(erro.message) ? 'sem-permissao' : 'erro')
  }
}

const desconectar = comErro(async (req, res) => {
  await prisma.integracaoGoogle.deleteMany({ where: { id: 1 } })
  res.json({ ok: true })
})

module.exports = { status, conectar, retorno, desconectar }
