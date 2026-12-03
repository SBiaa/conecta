// Google Drive da ONG, usado pra guardar os vídeos das viagens (o Vercel Blob
// gratuito tem pouco espaço). Só usa a permissão "drive.file": o Conecta
// enxerga e mexe apenas nos arquivos e pastas que ele mesmo criou, nunca no
// resto do Drive da ONG.
//
// Precisa de GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET (cliente OAuth do Google
// Cloud). A conta é ligada pela coordenação na tela da viagem; o refresh token
// fica na tabela IntegracaoGoogle.
const prisma = require('../db')

const ESCOPOS = ['https://www.googleapis.com/auth/drive.file', 'openid', 'email']
const DRIVE = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'

class ErroDrive extends Error {
  constructor(mensagem, { desconectado = false } = {}) {
    super(mensagem)
    this.desconectado = desconectado
  }
}

const configurado = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)

const urlDeAutorizacao = ({ redirectUri, state }) => {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: ESCOPOS.join(' '),
    access_type: 'offline',
    prompt: 'consent', // garante o refresh token mesmo se a conta já autorizou antes
    include_granted_scopes: 'true',
    state
  })
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`
}

const pedirToken = async (corpo) => {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      ...corpo
    })
  })
  const dados = await r.json().catch(() => ({}))
  return { ok: r.ok, dados }
}

// Troca o código do retorno do Google pelo refresh token e descobre o e-mail
// da conta (pra tela mostrar "conectado como ...").
const trocarCodigo = async ({ code, redirectUri }) => {
  const { ok, dados } = await pedirToken({ code, redirect_uri: redirectUri, grant_type: 'authorization_code' })
  if (!ok) throw new ErroDrive('O Google recusou a conexão. Tente conectar de novo.')
  if (!dados.refresh_token) throw new ErroDrive('O Google não devolveu a autorização permanente. Tente conectar de novo.')
  const escopos = String(dados.scope || '').split(' ')
  if (!escopos.includes('https://www.googleapis.com/auth/drive.file')) {
    throw new ErroDrive('Marque a permissão do Google Drive na tela do Google e conecte de novo.')
  }
  const info = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${dados.access_token}` }
  }).then((r) => r.json()).catch(() => ({}))
  return { refreshToken: dados.refresh_token, email: info.email || 'conta Google' }
}

// Token de acesso de curta duração, guardado em memória até perto de vencer.
let cache = null
const tokenDeAcesso = async () => {
  if (!configurado()) throw new ErroDrive('O Google Drive ainda não foi configurado.', { desconectado: true })
  const integracao = await prisma.integracaoGoogle.findUnique({ where: { id: 1 } })
  if (!integracao) throw new ErroDrive('O Google Drive não está conectado.', { desconectado: true })
  if (cache && cache.refreshToken === integracao.refreshToken && cache.vence > Date.now() + 60_000) {
    return cache.token
  }
  const { ok, dados } = await pedirToken({ refresh_token: integracao.refreshToken, grant_type: 'refresh_token' })
  if (!ok) {
    // invalid_grant = a conta tirou a autorização (ou a senha mudou).
    const desconectado = dados.error === 'invalid_grant'
    throw new ErroDrive(
      desconectado ? 'A conexão com o Google Drive caiu. A coordenação precisa conectar de novo.' : 'Não foi possível falar com o Google Drive.',
      { desconectado }
    )
  }
  cache = { refreshToken: integracao.refreshToken, token: dados.access_token, vence: Date.now() + dados.expires_in * 1000 }
  return cache.token
}

const chamar = async (url, { metodo = 'GET', corpo, headers = {} } = {}) => {
  const token = await tokenDeAcesso()
  const r = await fetch(url, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: corpo ? JSON.stringify(corpo) : undefined
  })
  return r
}

const conectado = async () => {
  if (!configurado()) return { configurado: false, conectado: false, email: null }
  const integracao = await prisma.integracaoGoogle.findUnique({ where: { id: 1 } })
  return { configurado: true, conectado: Boolean(integracao), email: integracao?.email ?? null }
}

// Pasta da viagem. Se a coordenação apagou a pasta no Drive, cria outra.
const garantirPasta = async (viagem) => {
  if (viagem.driveFolderId) {
    const r = await chamar(`${DRIVE}/files/${viagem.driveFolderId}?fields=id,trashed`)
    if (r.ok) {
      const pasta = await r.json()
      if (!pasta.trashed) return viagem.driveFolderId
    }
  }
  const r = await chamar(`${DRIVE}/files?fields=id`, {
    metodo: 'POST',
    corpo: { name: `Vídeos da viagem ${viagem.nome} (Conecta)`, mimeType: 'application/vnd.google-apps.folder' }
  })
  if (!r.ok) throw new ErroDrive('Não foi possível criar a pasta da viagem no Google Drive.')
  const { id } = await r.json()
  await prisma.viagem.update({ where: { id: viagem.id }, data: { driveFolderId: id } })
  return id
}

// Abre um envio "resumable": o Google devolve um endereço pra onde o celular
// manda o vídeo direto, sem passar pela nossa API. O Origin informado aqui é o
// do site, senão o navegador não consegue mandar pra esse endereço.
const iniciarEnvio = async ({ pastaId, nome, contentType, tamanho, origem, usuarioId, viagemId }) => {
  const r = await chamar(`${UPLOAD}/files?uploadType=resumable&fields=id`, {
    metodo: 'POST',
    corpo: {
      name: nome,
      parents: [pastaId],
      appProperties: { conectaUsuarioId: usuarioId, conectaViagemId: String(viagemId) }
    },
    headers: {
      'X-Upload-Content-Type': contentType,
      'X-Upload-Content-Length': String(tamanho),
      ...(origem ? { Origin: origem } : {})
    }
  })
  const sessao = r.headers.get('location')
  if (!r.ok || !sessao) throw new ErroDrive('O Google Drive não aceitou o envio agora. Tente de novo.')
  return sessao
}

const CAMPOS_ARQUIVO = 'id,name,parents,mimeType,size,trashed,appProperties'

const buscarArquivo = async (id) => {
  const r = await chamar(`${DRIVE}/files/${encodeURIComponent(id)}?fields=${CAMPOS_ARQUIVO}`)
  return r.ok ? r.json() : null
}

const buscarPorNome = async (pastaId, nome) => {
  const q = `name = '${nome.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}' and '${pastaId}' in parents and trashed = false`
  const r = await chamar(`${DRIVE}/files?q=${encodeURIComponent(q)}&fields=files(${CAMPOS_ARQUIVO})&pageSize=1`)
  if (!r.ok) return null
  const { files } = await r.json()
  return files?.[0] ?? null
}

// Qualquer pessoa com o link vê — é o que deixa a galeria tocar o vídeo.
const tornarPublico = async (id) => {
  const r = await chamar(`${DRIVE}/files/${id}/permissions`, { metodo: 'POST', corpo: { role: 'reader', type: 'anyone' } })
  if (!r.ok) throw new ErroDrive('Não foi possível liberar o vídeo para a galeria.')
}

const apagar = async (id) => {
  const r = await chamar(`${DRIVE}/files/${id}`, { metodo: 'DELETE' })
  return r.ok || r.status === 404
}

module.exports = {
  ErroDrive,
  configurado,
  conectado,
  urlDeAutorizacao,
  trocarCodigo,
  garantirPasta,
  iniciarEnvio,
  buscarArquivo,
  buscarPorNome,
  tornarPublico,
  apagar
}
