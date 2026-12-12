const express = require('express')
const router = express.Router()
const calendarioController = require('../controllers/calendarioController')
const { exigirPapel } = require('../middlewares/auth')

router.get('/', calendarioController.mes)
router.get('/resumo', calendarioController.resumo)
router.get('/feriados', exigirPapel('ADMIN'), calendarioController.feriados)
router.put('/dias-com-aula/:data', exigirPapel('ADMIN'), calendarioController.liberarDia)
router.delete('/dias-com-aula/:data', exigirPapel('ADMIN'), calendarioController.cancelarDia)

module.exports = router
