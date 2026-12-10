const { hojeBrasilISO } = require('../utils/hoje')

// Mesma faixa "boa" usada no resto do app.
const PRESENCA_BOA = 75
const MARCOS = [1, 3, 6, 12]

// Meses seguidos com presença boa. Conta os meses fechados; o mês atual entra
// só quando já está bom, e nunca quebra a sequência (ainda dá tempo). Mês sem
// chamada nenhuma (recesso, férias da turma) é pulado.
function calcularConstancia(presencas, mesAtual = hojeBrasilISO().slice(0, 7)) {
  const porMes = new Map()
  for (const p of presencas) {
    const mes = p.data.toISOString().slice(0, 7)
    if (mes > mesAtual) continue
    const m = porMes.get(mes) ?? { total: 0, presentes: 0 }
    m.total++
    if (p.presente) m.presentes++
    porMes.set(mes, m)
  }

  let atual = 0
  let recorde = 0
  for (const mes of [...porMes.keys()].sort()) {
    const { total, presentes } = porMes.get(mes)
    const bom = (presentes / total) * 100 >= PRESENCA_BOA
    if (bom) atual++
    else if (mes !== mesAtual) atual = 0
    recorde = Math.max(recorde, atual)
  }

  return {
    mesesSeguidos: atual,
    // Conquista ganha não é tirada: vale o melhor período dela.
    conquistas: MARCOS.filter((m) => recorde >= m),
    proximoMarco: MARCOS.find((m) => m > atual) ?? null
  }
}

module.exports = { calcularConstancia }
