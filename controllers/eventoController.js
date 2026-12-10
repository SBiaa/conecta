const prisma = require('../db')
const { hojeBrasil } = require('../utils/hoje')

// Eventos de hoje em diante. A coordenação recebe também quem se inscreveu.
const listar = async (req, res) => {
  const ehAdmin = req.usuario.papel === 'ADMIN'
  try {
    // Meia-noite no Brasil é 03h UTC: o evento some só no dia seguinte.
    const desde = new Date(hojeBrasil().getTime() + 3 * 60 * 60 * 1000)
    const eventos = await prisma.evento.findMany({
      where: { inicio: { gte: desde } },
      orderBy: { inicio: 'asc' },
      include: {
        inscricoes: {
          orderBy: { usuario: { nome: 'asc' } },
          select: { usuarioId: true, usuario: { select: { id: true, nome: true, telefone: true } } }
        }
      }
    })

    res.json(
      eventos.map(({ inscricoes, ...evento }) => ({
        ...evento,
        totalInscritos: inscricoes.length,
        inscrita: inscricoes.some((i) => i.usuarioId === req.usuario.id),
        ...(ehAdmin ? { inscritos: inscricoes.map((i) => i.usuario) } : {})
      }))
    )
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

const criar = async (req, res) => {
  const { titulo, descricao, local, inicio, vagas } = req.body

  if (!titulo || !String(titulo).trim()) {
    return res.status(400).json({ erro: 'Escreva o nome do evento' })
  }
  const quando = new Date(inicio)
  if (!inicio || isNaN(quando.getTime())) {
    return res.status(400).json({ erro: 'Informe o dia e a hora' })
  }
  const limite = vagas === undefined || vagas === null || vagas === '' ? null : Number(vagas)
  if (limite !== null && (!Number.isInteger(limite) || limite < 1)) {
    return res.status(400).json({ erro: 'Vagas deve ser um número inteiro a partir de 1' })
  }

  try {
    const evento = await prisma.evento.create({
      data: {
        titulo: String(titulo).trim(),
        descricao: descricao ? String(descricao).trim() || null : null,
        local: local ? String(local).trim() || null : null,
        inicio: quando,
        vagas: limite
      }
    })
    res.status(201).json(evento)
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

const apagar = async (req, res) => {
  try {
    await prisma.evento.delete({ where: { id: Number(req.params.id) } })
    res.json({ ok: true })
  } catch (erro) {
    if (erro.code === 'P2025') return res.status(404).json({ erro: 'Evento não encontrado' })
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

const participar = async (req, res) => {
  const eventoId = Number(req.params.id)
  const usuarioId = req.usuario.id

  try {
    // Serializable: duas pessoas pegando a última vaga ao mesmo tempo não
    // passam as duas.
    const resultado = await prisma.$transaction(
      async (tx) => {
        const evento = await tx.evento.findUnique({
          where: { id: eventoId },
          include: { inscricoes: { select: { usuarioId: true } } }
        })
        if (!evento) return { status: 404, erro: 'Evento não encontrado' }
        if (evento.inscricoes.some((i) => i.usuarioId === usuarioId)) return {}
        if (evento.vagas !== null && evento.inscricoes.length >= evento.vagas) {
          return { status: 409, erro: 'As vagas acabaram. Fale com a coordenação.' }
        }
        await tx.eventoInscricao.create({ data: { eventoId, usuarioId } })
        return {}
      },
      { isolationLevel: 'Serializable' }
    )
    if (resultado.erro) return res.status(resultado.status).json({ erro: resultado.erro })
    res.json({ ok: true })
  } catch (erro) {
    if (erro.code === 'P2002') return res.json({ ok: true })
    if (erro.code === 'P2034') {
      return res.status(409).json({ erro: 'Muita gente ao mesmo tempo. Toque de novo.' })
    }
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

const desistir = async (req, res) => {
  try {
    await prisma.eventoInscricao.deleteMany({
      where: { eventoId: Number(req.params.id), usuarioId: req.usuario.id }
    })
    res.json({ ok: true })
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

module.exports = { listar, criar, apagar, participar, desistir }
