// Contato de emergência e observações de saúde. Quem vê: a própria pessoa, a
// professora da turma dela e a coordenação.
const CAMPOS_EMERGENCIA = {
  contatoEmergenciaNome: true,
  contatoEmergenciaTelefone: true,
  contatoEmergenciaParentesco: true,
  alergias: true,
  observacoesSaude: true,
  tomaMedicamento: true,
  qualMedicamento: true
}

const TEXTOS = [
  'contatoEmergenciaNome',
  'contatoEmergenciaTelefone',
  'contatoEmergenciaParentesco',
  'alergias',
  'observacoesSaude',
  'qualMedicamento'
]
const LIMITE = 300

// Monta o "data" do Prisma só com o que veio no corpo. Texto vazio apaga.
function dadosDeEmergencia(corpo) {
  const dados = {}
  for (const campo of TEXTOS) {
    if (corpo[campo] === undefined) continue
    const texto = corpo[campo] === null ? '' : String(corpo[campo]).trim()
    if (texto.length > LIMITE) return { erro: `Cada campo aceita no máximo ${LIMITE} caracteres` }
    dados[campo] = texto === '' ? null : texto
  }
  if (typeof corpo.tomaMedicamento === 'boolean') {
    dados.tomaMedicamento = corpo.tomaMedicamento
    if (!corpo.tomaMedicamento) dados.qualMedicamento = null
  }
  return { dados }
}

module.exports = { CAMPOS_EMERGENCIA, dadosDeEmergencia }
