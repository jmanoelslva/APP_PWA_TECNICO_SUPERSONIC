import type { ContratoDto, EnderecoDto, OrdemServicoDto } from '../api/client'

type Endereco = Pick<EnderecoDto, 'address' | 'address_number' | 'address_neighborhood'>

function chave(e: Endereco): string {
  return [e.address, e.address_number, e.address_neighborhood]
    .map((v) => (v ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim())
    .join('|')
}

/** Endereço da OS no cadastro: pelo código, depois pelo texto. Sem achar, vale o texto da OS (null).
    Só a OS sem endereço nenhum usa o primeiro do cadastro, marcado como presumido. */
export function escolherEndereco(os: OrdemServicoDto, enderecos: EnderecoDto[]): { endereco: EnderecoDto | null; presumido: boolean } {
  const temTexto = !!os.address?.trim()
  const daOs =
    (os.address_pk != null ? enderecos.find((e) => e.address_pk === os.address_pk) : undefined) ??
    (temTexto ? enderecos.find((e) => chave(e) === chave(os)) : undefined)
  if (daOs) return { endereco: daOs, presumido: false }
  if (temTexto || enderecos.length === 0) return { endereco: null, presumido: false }
  return { endereco: enderecos[0], presumido: true }
}

/** OS a mostrar no chamado: a pedida (null se não estiver nele); sem pedido, a em andamento, a ainda não fechada ou a mais nova.
    `ordens` da mais antiga à mais nova. */
export function escolherOs(ordens: OrdemServicoDto[], osPk?: number | null): OrdemServicoDto | null {
  if (osPk) return ordens.find((o) => o.op_pk === osPk) ?? null
  const naoFechadas = ordens.filter((o) => !o.op_date_close && !o.op_date_cancel)
  return naoFechadas.find((o) => o.etapa !== 'finalizada') ?? naoFechadas[0] ?? ordens.at(-1) ?? null
}

/** Contrato da OS; sem contrato na OS, só quando o cliente tem um único. */
export function escolherContrato(os: OrdemServicoDto, contratos: ContratoDto[]): ContratoDto | null {
  if (os.contract_pk != null) return contratos.find((c) => c.contract_pk === os.contract_pk) ?? null
  return contratos.length === 1 ? contratos[0] : null
}
