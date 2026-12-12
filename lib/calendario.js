// Calendário da Novo Millenium: o mesmo conteúdo do calendário impresso de
// 2027 (campanha do mês, frase, cor e datas), mais o recesso. É fixo para o
// ano — vai para a gráfica —, por isso fica aqui e não no banco.
//
// Regra combinada com a coordenação: em FERIADO e no RECESSO não tem aula.
// Se em algum desses dias tiver aula, a coordenação libera o dia na tela da
// Agenda (tabela DiaComAula).

// Cores tiradas do PDF impresso: "cor" é a do título, "fundo" a do cabeçalho.
const CAMPANHAS = {
  '2027-01': { titulo: 'Janeiro Branco', frase: 'Comece o ano cuidando da mente e do coração.', cor: '#126f82', fundo: '#e3f1f2' },
  '2027-02': { titulo: 'Fevereiro Roxo', frase: 'Memória se cuida com afeto, conversa e movimento.', cor: '#6a3fa0', fundo: '#efe7f6' },
  '2027-03': { titulo: 'Mês da Mulher', frase: 'Mulheres que se movimentam movimentam o mundo.', cor: '#d5455c', fundo: '#fae8ec' },
  '2027-04': { titulo: 'Abril Azul', frase: 'Conscientização sobre o autismo: incluir é acolher.', cor: '#2e78c3', fundo: '#e6f0fa' },
  '2027-05': { titulo: 'Mês das Mães', frase: 'Amor de mãe é abraço que não acaba.', cor: '#d94e8a', fundo: '#fae7f0' },
  '2027-06': { titulo: 'Junho Violeta', frase: 'Respeito à pessoa idosa. Viu violência? Disque 100.', cor: '#7b3fa7', fundo: '#f1e7f6' },
  '2027-07': { titulo: 'Mês dos Avós', frase: 'Avós são raiz, colo e a história da família.', cor: '#c87900', fundo: '#fdf1db' },
  '2027-08': { titulo: 'Agosto Lilás', frase: 'Nenhuma mulher precisa enfrentar a violência sozinha. Ligue 180.', cor: '#8a5cbf', fundo: '#f1e9f9' },
  '2027-09': { titulo: 'Setembro Amarelo', frase: 'Falar é a melhor solução. Precisa de ajuda? CVV 188.', cor: '#b08300', fundo: '#fdf5d5' },
  '2027-10': { titulo: 'Outubro Rosa', frase: 'Cuide-se com carinho: faça seus exames em dia.', cor: '#d5407d', fundo: '#fae7ef' },
  '2027-11': { titulo: 'Novembro Azul', frase: 'Homem que se cuida vive mais: faça seus exames.', cor: '#1c5ea7', fundo: '#e4edf7' },
  '2027-12': { titulo: 'Boas Festas!', frase: 'Obrigado por mais um ano juntos. Que venha 2028!', cor: '#bf382a', fundo: '#fae8e6' }
}

// feriado: true = não tem aula. As outras são só datas para lembrar.
const DATAS = [
  { data: '2026-12-25', titulo: 'Natal', feriado: true },
  { data: '2026-12-31', titulo: 'Véspera de Ano Novo' },

  { data: '2027-01-01', titulo: 'Confraternização Universal', feriado: true },
  { data: '2027-02-08', titulo: 'Carnaval', feriado: true },
  { data: '2027-02-09', titulo: 'Carnaval', feriado: true },
  { data: '2027-03-08', titulo: 'Dia Internacional da Mulher' },
  { data: '2027-03-26', titulo: 'Sexta-feira Santa', feriado: true },
  { data: '2027-03-28', titulo: 'Páscoa' },
  { data: '2027-04-02', titulo: 'Dia de Conscientização do Autismo' },
  { data: '2027-04-07', titulo: 'Dia Mundial da Saúde' },
  { data: '2027-04-21', titulo: 'Tiradentes', feriado: true },
  { data: '2027-05-01', titulo: 'Dia do Trabalho', feriado: true },
  { data: '2027-05-09', titulo: 'Dia das Mães' },
  { data: '2027-05-27', titulo: 'Corpus Christi', feriado: true },
  { data: '2027-06-15', titulo: 'Dia de Combate à Violência contra a Pessoa Idosa' },
  { data: '2027-07-09', titulo: 'Revolução Constitucionalista (SP)', feriado: true },
  { data: '2027-07-26', titulo: 'Dia dos Avós' },
  { data: '2027-08-07', titulo: 'Aniversário da Lei Maria da Penha' },
  { data: '2027-08-08', titulo: 'Dia dos Pais' },
  { data: '2027-09-07', titulo: 'Independência do Brasil', feriado: true },
  { data: '2027-09-10', titulo: 'Dia de Prevenção ao Suicídio' },
  { data: '2027-09-23', titulo: 'Início da primavera' },
  { data: '2027-10-01', titulo: 'Dia Internacional da Pessoa Idosa' },
  { data: '2027-10-12', titulo: 'N. S. Aparecida · Dia das Crianças', feriado: true },
  { data: '2027-11-02', titulo: 'Finados', feriado: true },
  { data: '2027-11-15', titulo: 'Proclamação da República', feriado: true },
  { data: '2027-11-20', titulo: 'Consciência Negra', feriado: true },
  { data: '2027-12-25', titulo: 'Natal', feriado: true },
  { data: '2027-12-31', titulo: 'Véspera de Ano Novo' }
]

// Recesso: sem aula do primeiro ao último dia.
const RECESSOS = [{ inicio: '2026-12-18', fim: '2027-01-18', titulo: 'Recesso — as aulas voltam dia 19/01' }]

function datasDoDia(iso) {
  return DATAS.filter((d) => d.data === iso)
}

// Por que não tem aula nesse dia (texto curto), ou null se tem aula normal.
// "liberados": conjunto de datas ISO em que a coordenação confirmou aula.
function motivoSemAula(iso, liberados) {
  if (liberados?.has(iso)) return null
  const feriado = DATAS.find((d) => d.data === iso && d.feriado)
  if (feriado) return `Feriado — ${feriado.titulo}`
  const recesso = RECESSOS.find((r) => iso >= r.inicio && iso <= r.fim)
  if (recesso) return recesso.titulo
  return null
}

// Feriados de um intervalo, para a coordenação liberar algum deles.
function feriadosEntre(inicio, fim) {
  return DATAS.filter((d) => d.feriado && d.data >= inicio && d.data <= fim)
}

module.exports = { CAMPANHAS, DATAS, RECESSOS, datasDoDia, motivoSemAula, feriadosEntre }
