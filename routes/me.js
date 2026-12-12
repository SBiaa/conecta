const express = require('express')
const router = express.Router()
const {
  meusDados,
  meusPagamentos,
  meusMatriculas,
  minhaFrequencia,
  atualizarFoto,
  removerFoto,
  meusDependentes,
  meuDependente,
  atualizarEmergencia,
  minhasConquistas
} = require('../controllers/meController')
const saudeController = require('../controllers/saudeController')
const desafioRecessoController = require('../controllers/desafioRecessoController')
const { atualizarMeusDados } = require('../controllers/meusDadosController')

router.get('/', meusDados)
router.patch('/dados', atualizarMeusDados)
router.patch('/emergencia', atualizarEmergencia)
router.get('/conquistas', minhasConquistas)
router.patch('/foto', atualizarFoto)
router.delete('/foto', removerFoto)
router.get('/pagamentos', meusPagamentos)
router.get('/matriculas', meusMatriculas)
router.get('/frequencia', minhaFrequencia)
router.get('/saude', saudeController.meusRegistros)
router.post('/saude', saudeController.registrarMeuDia)
router.get('/relatorio', saudeController.meuRelatorio)
router.get('/avaliacoes', saudeController.minhasAvaliacoes)
router.get('/dependentes', meusDependentes)
router.get('/dependentes/:id', meuDependente)
router.get('/configuracao-campanha', desafioRecessoController.minhaConfiguracao)
router.get('/desafio-recesso', desafioRecessoController.meuStatus)
router.post('/desafio-recesso/checkins', desafioRecessoController.meuCheckin)

module.exports = router
