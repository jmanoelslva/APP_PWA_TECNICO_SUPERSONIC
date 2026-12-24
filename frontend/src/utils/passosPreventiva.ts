// O que fazer em cada motivo de preventiva.

export const PASSOS_PREVENTIVA: Record<string, string[]> = {
  'Sinal piorando': [
    'Medir a potência na entrada da CTO e comparar com o esperado.',
    'Limpar os conectores e os adaptadores.',
    'Medir as portas e gravar em Potência por porta.',
    'Entrada baixa: verificar o cabo e a emenda anterior.',
  ],
  'Muitas quedas': [
    'Perguntar aos clientes se faltou energia nos horários das quedas.',
    'Verificar conectores e adaptadores soltos na CTO.',
    'Verificar cabo dobrado ou forçado na entrada da CTO.',
    'Medir as portas e gravar em Potência por porta.',
  ],
  'Rompimento repetido': [
    'Percorrer o cabo entre os pontos já rompidos.',
    'Verificar altura, galhos e atrito com poste ou outros cabos.',
    'Verificar a reserva e a fixação do cabo.',
    'Trecho exposto: pedir ao escritório a troca do percurso.',
  ],
  'Sem visita': [
    'Tirar foto da CTO fechada e aberta, pela Ficha.',
    'Medir as portas e gravar em Potência por porta.',
    'Verificar vedação, fixação e identificação da caixa.',
    'Escrever nas Observações o que estiver fora do padrão.',
  ],
}
