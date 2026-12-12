const prisma = require('../db')
const { hojeBrasilISO } = require('../utils/hoje')
const { CAMPANHAS, RECESSOS, datasDoDia, motivoSemAula, feriadosEntre } = require('../lib/calendario')

const DIA_SEMANA = ['DOMINGO', 'SEGUNDA', 'TERCA', 'QUARTA', 'QUINTA', 'SEXTA', 'SABADO']

const ehDataISO = (texto) => /^\d{4}-\d{2}-\d{2}$/.test(texto ?? '') && !isNaN(new Date(texto).getTime())

function somarDias(iso, n) {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

function diaDaSemana(iso) {
  return DIA_SEMANA[new Date(`${iso}T12:00:00Z`).getUTCDay()]
}

// Data e hora no Brasil de um instante (eventos guardam o horário em UTC).
function noBrasil(instante) {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    })
      .formatToParts(instante)
      .map((p) => [p.type, p.value])
  )
  return { data: `${partes.year}-${partes.month}-${partes.day}`, hora: `${partes.hour}:${partes.minute}` }
}

// Dias que a coordenação liberou (feriado/recesso com aula). Se a tabela
// ainda não existir no banco (migração não aplicada), segue a regra pura.
async function diasLiberados(inicio, fim) {
  try {
    const dias = await prisma.diaComAula.findMany({
      where: { data: { gte: new Date(inicio), lte: new Date(fim) } },
      select: { data: true }
    })
    return new Set(dias.map((d) => d.data.toISOString().slice(0, 10)))
  } catch (erro) {
    if (erro?.code === 'P2021') return new Set()
    throw erro
  }
}

// As aulas de quem está logada: as dela, as dos filhos e as que ela dá.
async function aulasDe(usuario) {
  const vinculos = await prisma.matriculaTurma.findMany({
    where: {
      matricula: {
        ativa: true,
        usuario: { OR: [{ id: usuario.id }, { responsavelId: usuario.id }] }
      }
    },
    select: {
      dias: true,
      matricula: { select: { usuario: { select: { id: true, nome: true } } } },
      turma: { select: { id: true, nome: true, horario: true, local: true, projetoId: true } }
    }
  })
  const aulas = vinculos.map((v) => ({
    ...v.turma,
    dias: v.dias,
    // Aula do filho aparece com o nome dele: "Natação (Pedro)".
    de: v.matricula.usuario.id === usuario.id ? null : v.matricula.usuario.nome.split(' ')[0]
  }))

  const turmasProfessora = await prisma.turma.findMany({
    where: { professorId: usuario.id },
    select: { id: true, nome: true, horario: true, local: true, projetoId: true, dias: true }
  })
  return [...aulas, ...turmasProfessora.map((t) => ({ ...t, de: null }))]
}

// Monta, dia a dia, o que interessa a essa pessoa entre "inicio" e "fim".
// Só entram no resultado os dias que têm alguma coisa.
async function montarDias(usuario, inicio, fim) {
  const [aulas, liberados, eventos, avisos, eu] = await Promise.all([
    aulasDe(usuario),
    diasLiberados(inicio, fim),
    prisma.evento.findMany({
      // Folga de um dia nas pontas por causa do fuso.
      where: { inicio: { gte: new Date(somarDias(inicio, -1)), lt: new Date(somarDias(fim, 2)) } },
      orderBy: { inicio: 'asc' },
      select: {
        id: true,
        titulo: true,
        local: true,
        inicio: true,
        inscricoes: { where: { usuarioId: usuario.id }, select: { id: true } }
      }
    }),
    prisma.avisoAula.findMany({
      where: { dataInicio: { lte: new Date(fim) }, dataFim: { gte: new Date(inicio) } },
      orderBy: { dataInicio: 'asc' },
      select: { id: true, titulo: true, texto: true, dataInicio: true, dataFim: true, projetoId: true, turmaId: true }
    }),
    prisma.usuario.findUnique({ where: { id: usuario.id }, select: { dataNascimento: true } })
  ])

  const turmaIds = new Set(aulas.map((a) => a.id))
  const projetoIds = new Set(aulas.map((a) => a.projetoId))
  const avisosMeus = avisos.filter(
    (a) =>
      usuario.papel === 'ADMIN' ||
      (a.projetoId === null && a.turmaId === null) ||
      (a.turmaId !== null && turmaIds.has(a.turmaId)) ||
      (a.turmaId === null && projetoIds.has(a.projetoId))
  )
  const eventosNoBrasil = eventos.map((e) => ({ ...e, ...noBrasil(e.inicio) }))
  const aniversario = eu?.dataNascimento ? eu.dataNascimento.toISOString().slice(5, 10) : null

  const dias = {}
  for (let iso = inicio; iso <= fim; iso = somarDias(iso, 1)) {
    const semAula = motivoSemAula(iso, liberados)
    const semana = diaDaSemana(iso)
    const dia = {
      datas: datasDoDia(iso).map((d) => ({ titulo: d.titulo, feriado: Boolean(d.feriado) })),
      semAula,
      aulas: aulas
        .filter((a) => a.dias.includes(semana))
        .sort((a, b) => (a.horario ?? '').localeCompare(b.horario ?? ''))
        .map((a) => ({ turmaId: a.id, nome: a.nome, horario: a.horario, local: a.local, de: a.de, cancelada: Boolean(semAula) })),
      eventos: eventosNoBrasil
        .filter((e) => e.data === iso)
        .map((e) => ({ id: e.id, titulo: e.titulo, hora: e.hora, local: e.local, inscrita: e.inscricoes.length > 0 })),
      avisos: avisosMeus
        .filter((a) => a.dataInicio.toISOString().slice(0, 10) <= iso && a.dataFim.toISOString().slice(0, 10) >= iso)
        .map((a) => ({ id: a.id, titulo: a.titulo, texto: a.texto })),
      aniversario: aniversario === iso.slice(5)
    }
    const temAlgo =
      dia.datas.length || dia.semAula || dia.aulas.length || dia.eventos.length || dia.avisos.length || dia.aniversario
    if (temAlgo) dias[iso] = dia
  }
  return dias
}

function campanhaDe(mes) {
  return CAMPANHAS[mes] ?? null
}

// GET /calendario?mes=2027-02 — o mês inteiro, personalizado.
const mes = async (req, res) => {
  const hoje = hojeBrasilISO()
  const mesPedido = req.query.mes ?? hoje.slice(0, 7)
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mesPedido)) {
    return res.status(400).json({ erro: 'Mês inválido' })
  }
  try {
    const [ano, m] = mesPedido.split('-').map(Number)
    const inicio = `${mesPedido}-01`
    const fim = new Date(Date.UTC(ano, m, 0)).toISOString().slice(0, 10)
    res.json({ mes: mesPedido, hoje, campanha: campanhaDe(mesPedido), dias: await montarDias(req.usuario, inicio, fim) })
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

// GET /calendario/resumo — para o Início: campanha do mês, como está hoje e
// as próximas datas (feriados, eventos, aniversário) das próximas semanas.
const resumo = async (req, res) => {
  const hoje = hojeBrasilISO()
  try {
    const fim = somarDias(hoje, 30)
    const dias = await montarDias(req.usuario, hoje, fim)
    const proximos = []
    for (const [data, dia] of Object.entries(dias)) {
      if (data === hoje) continue
      for (const d of dia.datas) proximos.push({ data, titulo: d.titulo, tipo: d.feriado ? 'feriado' : 'data', semAula: Boolean(dia.semAula && d.feriado) })
      for (const e of dia.eventos) proximos.push({ data, titulo: e.titulo, tipo: 'evento', hora: e.hora, inscrita: e.inscrita })
      if (dia.aniversario) proximos.push({ data, titulo: 'Seu aniversário', tipo: 'aniversario' })
    }
    for (const r of RECESSOS) {
      if (r.inicio > hoje && r.inicio <= fim) proximos.push({ data: r.inicio, titulo: `Começa o ${r.titulo.charAt(0).toLowerCase()}${r.titulo.slice(1)}`, tipo: 'recesso', semAula: true })
    }
    proximos.sort((a, b) => a.data.localeCompare(b.data))
    res.json({
      hoje,
      campanha: campanhaDe(hoje.slice(0, 7)),
      // Próximo mês, para o cartão mostrar "em janeiro: Janeiro Branco" no fim do mês.
      proximaCampanha: campanhaDe(somarDias(`${hoje.slice(0, 7)}-28`, 7).slice(0, 7)),
      diaDeHoje: dias[hoje] ?? null,
      proximos: proximos.slice(0, 4)
    })
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

// GET /calendario/feriados — coordenação: feriados de hoje a um ano, e se
// a aula foi liberada em cada um.
const feriados = async (req, res) => {
  const hoje = hojeBrasilISO()
  const fim = somarDias(hoje, 400)
  try {
    const liberados = await diasLiberados(hoje, fim)
    res.json(feriadosEntre(hoje, fim).map((f) => ({ data: f.data, titulo: f.titulo, temAula: liberados.has(f.data) })))
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

// PUT/DELETE /calendario/dias-com-aula/:data — libera (ou volta a cancelar)
// a aula num feriado ou dia de recesso.
const liberarDia = async (req, res) => {
  const { data } = req.params
  if (!ehDataISO(data)) return res.status(400).json({ erro: 'Data inválida' })
  try {
    await prisma.diaComAula.upsert({ where: { data: new Date(data) }, update: {}, create: { data: new Date(data) } })
    res.json({ data, temAula: true })
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

const cancelarDia = async (req, res) => {
  const { data } = req.params
  if (!ehDataISO(data)) return res.status(400).json({ erro: 'Data inválida' })
  try {
    await prisma.diaComAula.deleteMany({ where: { data: new Date(data) } })
    res.json({ data, temAula: false })
  } catch (erro) {
    console.error(erro)
    res.status(500).json({ erro: 'Erro interno do servidor' })
  }
}

module.exports = { mes, resumo, feriados, liberarDia, cancelarDia, diasLiberados }
