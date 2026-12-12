const express = require('express')
const cors = require('cors')
require('dotenv').config()

const authRoutes = require('./routes/auth')
const usuariosRoutes = require('./routes/usuarios')      // associados REMOVIDO daqui
const projetosRoutes = require('./routes/projetos')
const turmasRoutes = require('./routes/turmas')
const matriculasRoutes = require('./routes/matriculas')
const pagamentosRoutes = require('./routes/pagamentos')
const meRoutes = require('./routes/me')
const professorRoutes = require('./routes/professor')
const postsRoutes = require('./routes/posts')
const produtosRoutes = require('./routes/produtos')
const vendasRoutes = require('./routes/vendas')
const despesasRoutes = require('./routes/despesas')
const categoriasDespesaRoutes = require('./routes/categoriasDespesa')
const financeiroRoutes = require('./routes/financeiro')
const viagensRoutes = require('./routes/viagens')
const acessoViagemRoutes = require('./routes/acessoViagem')
const integracaoGoogleRoutes = require('./routes/integracaoGoogle')
const inativacoesRoutes = require('./routes/inativacoes')
const campanhaRecessoRoutes = require('./routes/campanhaRecesso')
const avisosRoutes = require('./routes/avisos')
const eventosRoutes = require('./routes/eventos')
const enquetesRoutes = require('./routes/enquetes')
const calendarioRoutes = require('./routes/calendario')
const { agendar: agendarInativacao } = require('./lib/inativacaoAutomatica')
const { autenticar, autenticarViagem, exigirPapel } = require('./middlewares/auth')
const app = express()
// Atrás do proxy do Render: req.ip e req.protocol passam a ser os do visitante
// (https), usados no freio do link da viagem e na volta do login do Google.
app.set('trust proxy', 1)

app.use(cors())
// limite maior por causa da foto de perfil (base64), que passa no corpo do JSON
app.use(express.json({ limit: '3mb' }))

// ...
app.use('/turmas', autenticar, exigirPapel('ADMIN'), turmasRoutes)
app.use('/auth', authRoutes)
app.use('/me', autenticar, meRoutes)
app.use('/professor', autenticar, exigirPapel('PROFESSOR', 'ADMIN'), professorRoutes)
app.use('/posts', autenticar, postsRoutes)
app.use('/avisos', autenticar, avisosRoutes)
app.use('/eventos', autenticar, eventosRoutes)
app.use('/enquetes', autenticar, enquetesRoutes)
app.use('/calendario', autenticar, calendarioRoutes)
// a linha do /associados foi REMOVIDA
app.use('/usuarios', autenticar, exigirPapel('ADMIN'), usuariosRoutes)
app.use('/projetos', autenticar, exigirPapel('ADMIN'), projetosRoutes)
app.use('/matriculas', autenticar, exigirPapel('ADMIN'), matriculasRoutes)
app.use('/inativacoes', autenticar, exigirPapel('ADMIN'), inativacoesRoutes)
app.use('/pagamentos', autenticar, exigirPapel('ADMIN'), pagamentosRoutes)
app.use('/produtos', autenticar, exigirPapel('ADMIN'), produtosRoutes)
app.use('/vendas', autenticar, exigirPapel('ADMIN'), vendasRoutes)
app.use('/despesas', autenticar, exigirPapel('ADMIN'), despesasRoutes)
app.use('/categorias-despesa', autenticar, exigirPapel('ADMIN'), categoriasDespesaRoutes)
app.use('/financeiro', autenticar, exigirPapel('ADMIN'), financeiroRoutes)
app.use('/admin/campanha-recesso', autenticar, exigirPapel('ADMIN'), campanhaRecessoRoutes)
app.use('/viagens', autenticarViagem, viagensRoutes)
// Entrada pelo link da viagem (sem login): a pessoa digita o celular.
app.use('/acesso-viagem', acessoViagemRoutes)
// Conta Google da ONG pra guardar os vídeos das viagens no Drive.
app.use('/integracoes', integracaoGoogleRoutes)

app.get('/', (req, res) => {
  res.json({ mensagem: 'API Conecta funcionando!' })
}) 

const PORT = process.env.PORT || 3001
app.listen(PORT, () => {
  console.log(`run: ${PORT}`)
  agendarInativacao()
}) 