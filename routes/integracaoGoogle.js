const express = require('express')
const router = express.Router()
const google = require('../controllers/integracaoGoogleController')
const { autenticar, exigirPapel } = require('../middlewares/auth')

const soAdmin = [autenticar, exigirPapel('ADMIN')]

// Volta do Google: sem login, protegida pelo state assinado.
router.get('/google/callback', google.retorno)

router.get('/google', soAdmin, google.status)
router.post('/google/conectar', soAdmin, google.conectar)
router.delete('/google', soAdmin, google.desconectar)

module.exports = router
