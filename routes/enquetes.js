const express = require('express')
const router = express.Router()
const enqueteController = require('../controllers/enqueteController')
const { exigirPapel } = require('../middlewares/auth')

router.get('/', enqueteController.listar)
router.post('/', exigirPapel('ADMIN'), enqueteController.criar)
router.patch('/:id/situacao', exigirPapel('ADMIN'), enqueteController.mudarSituacao)
router.delete('/:id', exigirPapel('ADMIN'), enqueteController.apagar)
router.post('/:id/respostas', exigirPapel('ASSOCIADO', 'PROFESSOR'), enqueteController.responder)

module.exports = router
