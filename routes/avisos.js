const express = require('express')
const router = express.Router()
const avisoController = require('../controllers/avisoController')
const { exigirPapel } = require('../middlewares/auth')

router.get('/', avisoController.listar)
router.post('/', exigirPapel('ADMIN'), avisoController.criar)
router.delete('/:id', exigirPapel('ADMIN'), avisoController.apagar)

module.exports = router
