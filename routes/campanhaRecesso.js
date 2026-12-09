const express = require('express')
const router = express.Router()
const desafioRecessoController = require('../controllers/desafioRecessoController')

router.get('/configuracao', desafioRecessoController.obterConfiguracao)
router.put('/configuracao', desafioRecessoController.atualizarConfiguracao)
router.get('/desafio', desafioRecessoController.listarAdmin)

module.exports = router
