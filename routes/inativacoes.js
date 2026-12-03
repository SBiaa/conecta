const express = require('express')
const router = express.Router()
const controller = require('../controllers/inativacaoController')

router.get('/', controller.listar)
router.get('/simular', controller.simular)
router.post('/executar', controller.rodarAgora)
router.post('/:id/reativar', controller.reativar)
router.post('/:id/manter', controller.manter)

module.exports = router
