// "Hoje" no fuso do Brasil. O servidor roda em UTC: sem isso, depois das 21h
// já seria "amanhã" para aniversários, avisos e vencimentos.
function hojeBrasilISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
}

// Meia-noite UTC do dia de hoje no Brasil, o formato das colunas de data pura.
function hojeBrasil() {
  return new Date(`${hojeBrasilISO()}T00:00:00.000Z`)
}

module.exports = { hojeBrasilISO, hojeBrasil }
