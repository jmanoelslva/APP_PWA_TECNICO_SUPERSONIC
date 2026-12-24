import type { BuscaClienteResultado, CpeDto, DpDto, OnuDto } from '../api/client'
import { corMaisProxima } from './coresFibra'
import { formatarDocumento } from './formatacao'

/** Um resultado das listas de busca (GrupoBusca). */
export interface LinhaBusca {
  chave: string
  titulo: string
  detalhe?: string
  /** Cor da fibra da CTO: bolinha no lugar do ícone do grupo. */
  ponto?: string
  /** Classe do símbolo do projeto (caixa, cabo), no lugar do ícone do grupo. */
  simbolo?: string
  /** Portas livres da CTO, à frente do detalhe. */
  livres?: number
}

const juntar = (partes: unknown[]) => partes.filter(Boolean).join(' · ')

export function linhaOnu(onu: OnuDto): LinhaBusca {
  const posicao = [onu.slot, onu.pon, onu.id].every((v) => v != null) && `${onu.slot}/${onu.pon}:${onu.id}`
  return {
    chave: `onu-${onu.pk}`,
    titulo: onu.sn ?? `ONU #${onu.pk}`,
    detalhe: juntar([onu.client_name || 'Sem cliente', onu.olt_name, posicao]),
  }
}

export function linhaConexao(cpe: CpeDto): LinhaBusca {
  return {
    chave: `cpe-${cpe.pk}`,
    titulo: cpe.username ?? `Conexão #${cpe.pk}`,
    detalhe: juntar([
      cpe.client_complete_name,
      cpe.contract_number != null && `Contrato\u00a0${cpe.contract_number}`,
      cpe.dp_name && `CTO\u00a0${cpe.dp_name}`,
    ]),
  }
}

export function linhaCliente(r: BuscaClienteResultado): LinhaBusca {
  const contratos = [...new Set(r.cpes.map((c) => c.contract_number ?? c.contract_pk).filter(Boolean))]
  return {
    chave: `cliente-${r.client_pk}`,
    titulo: r.cliente.client_complete_name ?? r.cliente.client_name ?? `Cliente #${r.client_pk}`,
    detalhe: juntar([
      r.cliente.client_doc1 && formatarDocumento(r.cliente.client_doc1),
      r.cpes.length === 1 ? '1 conexão' : `${r.cpes.length} conexões`,
      contratos.length > 0 && `${contratos.length === 1 ? 'Contrato' : 'Contratos'}\u00a0${contratos.join(', ')}`,
    ]),
  }
}

/** `extra`: distância ou "sem localização". */
export function linhaCto(dp: DpDto, extra?: string | false): LinhaBusca {
  const temPortas = !!dp.limite && dp.ativos != null
  return {
    chave: `cto-${dp.pk}`,
    titulo: dp.name,
    detalhe: juntar([temPortas && `${dp.ativos}/${dp.limite} portas`, extra]),
    ponto: corMaisProxima(dp.cor)?.hex ?? '#555555',
    livres: temPortas ? Number(dp.limite) - Number(dp.ativos) : undefined,
  }
}
