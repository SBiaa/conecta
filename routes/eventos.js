const express = require('express')
const router = express.Router()
const eventoController = require('../controllers/eventoController')
const { exigirPapel } = require('../middlewares/auth')

router.get('/', eventoController.listar)
router.post('/', exigirPapel('ADMIN'), eventoController.criar)
router.delete('/:id', exigirPapel('ADMIN'), eventoController.apagar)
router.post('/:id/inscricao', eventoController.participar)
router.delete('/:id/inscricao', eventoController.desistir)

module.exports = router
