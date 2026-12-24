// Equipamentos recolhidos na OS de retirada; guardados no campo de material do registro.

import type { ItemMaterial } from '../api/campo'
import type { EquipamentoContratoDto } from '../api/client'

export interface EquipamentoARecolher {
  item: ItemMaterial
  detalhe: string
  codigos: string[]
}

const soCodigo = (texto?: string | null) => (texto ?? '').replace(/[^0-9a-z]/gi, '').toUpperCase()

export function equipamentosDoContrato(equipamentos: EquipamentoContratoDto[]): EquipamentoARecolher[] {
  return equipamentos.map((e) => {
    const mac = e.equipment_mac?.trim() || e.contract_item_tag?.trim()
    const numero = e.equipment_number != null ? String(e.equipment_number).trim() : ''
    const codigo = (mac || numero).slice(0, 60)
    return {
      item: { nome: (e.equipment_name || e.contract_item_description || 'Equipamento').trim().slice(0, 60), quantidade: 1, unidade: '', ...(codigo ? { codigo } : {}) },
      detalhe: [mac && `MAC ${mac}`, numero && `Nº ${numero}`, e.contract_item_rent && 'Comodato'].filter(Boolean).join(' · '),
      codigos: [soCodigo(mac), soCodigo(numero)].filter(Boolean),
    }
  })
}

export function mesmoItem(a: ItemMaterial, b: ItemMaterial): boolean {
  return a.codigo || b.codigo ? soCodigo(a.codigo) === soCodigo(b.codigo) : a.nome === b.nome
}

/** Equipamento do contrato com o MAC ou o número lido na etiqueta. */
export function peloCodigo(lista: EquipamentoARecolher[], lido: string): EquipamentoARecolher | undefined {
  const codigo = soCodigo(lido)
  return codigo ? lista.find((e) => e.codigos.includes(codigo)) : undefined
}

export function textoRecolhidos(itens: ItemMaterial[]): string {
  const nomes = itens.map((i) => `${i.quantidade > 1 ? `${i.quantidade} ` : ''}${i.nome}${i.codigo ? ` (${i.codigo})` : ''}`)
  return nomes.length ? `Recolhido: ${nomes.join(', ')}.` : ''
}
