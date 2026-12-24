import type { CpeDto, EnderecoDto, OnuDto } from '../api/client'
import { nivelSinalOnu } from './formatacao'
import { nivelSinalOlt } from '../pages/onu/formato'

export type SituacaoFechamento = 'ok' | 'atencao' | 'pendente' | 'verificando' | 'falha'

export interface ItemFechamento {
  chave: 'onu' | 'sinal' | 'pppoe' | 'cto' | 'endereco' | 'foto'
  rotulo: string
  situacao: SituacaoFechamento
  detalhe: string
}

export interface DadosFechamento {
  cpe: CpeDto | null
  onu: OnuDto | null
  carregandoOnu: boolean
  /** true/false pela sessão online; null enquanto consulta. */
  online: boolean | null
  clientPk?: number
  endereco: EnderecoDto | null
  /** Consultas ainda sem resposta. */
  carregandoCpe?: boolean
  carregandoCliente?: boolean
  /** Consultas que falharam: não viram pendência do cliente. */
  falhaCpe?: boolean
  falhaOnu?: boolean
  falhaOnline?: boolean
  falhaCliente?: boolean
  /** Foto ou vídeo do atendimento; 'fila' = aguarda internet; null = lista de anexos ainda não lida. */
  temFoto?: boolean | 'fila' | null
  falhaAnexos?: boolean
}

const SEM_CONSULTA = { situacao: 'falha', detalhe: 'Não foi possível consultar' } as const
const CONSULTANDO = { situacao: 'verificando', detalhe: 'Consultando…' } as const

function coordenadaValida(valor: string | undefined): boolean {
  const numero = Number(valor)
  return !!valor && Number.isFinite(numero) && numero !== 0
}

function formatarRx(rx: number | undefined): string {
  return rx != null ? `${rx.toLocaleString('pt-BR')} dBm` : 'sem leitura'
}

/** Retirada de equipamento: ONU, sinal, PPPoE, CTO e localização não se aplicam. */
export function ehRetirada(servico?: string | null): boolean {
  return /desinstala|recolh|retirad/i.test(servico ?? '')
}

/** Itens pendentes na janela de finalizar; "atenção" fica só no quadro Antes de finalizar. */
export function pendenciasFechamento(itens: ItemFechamento[]): ItemFechamento[] {
  return itens.filter((item) => item.situacao === 'pendente')
}

/** Itens para fechar a OS sem voltar ao cliente. */
export function verificarFechamento(d: DadosFechamento): ItemFechamento[] {
  const itens: ItemFechamento[] = []

  // Leitura anterior continua valendo enquanto a nova não chega (ou se ela falhar).
  const semOnu = d.onu ? null : d.carregandoOnu || d.carregandoCpe ? CONSULTANDO : d.falhaOnu || d.falhaCpe ? SEM_CONSULTA : null
  if (semOnu) {
    itens.push({ chave: 'onu', rotulo: 'ONU registrada', ...semOnu })
    itens.push({ chave: 'sinal', rotulo: 'Sinal na faixa', ...semOnu })
  } else if (!d.onu) {
    itens.push({ chave: 'onu', rotulo: 'ONU registrada', situacao: 'pendente', detalhe: 'Nenhuma ONU com este PPPoE' })
    itens.push({ chave: 'sinal', rotulo: 'Sinal na faixa', situacao: 'pendente', detalhe: 'Sem ONU para ler o sinal' })
  } else {
    const doCliente = d.clientPk != null && d.onu.client_pk === d.clientPk
    itens.push({
      chave: 'onu',
      rotulo: 'ONU registrada',
      situacao: doCliente ? 'ok' : 'pendente',
      detalhe: doCliente
        ? (d.onu.sn ?? 'Registrada para este cliente')
        : d.onu.client_pk
          ? `Registrada para ${d.onu.client_name ?? 'outro cliente'}`
          : 'ONU sem cliente registrado',
    })
    const niveis = [nivelSinalOnu(d.onu.omddm_rx_power), nivelSinalOlt(d.onu.olt_omddm_rx_power)]
    const situacao: SituacaoFechamento =
      niveis.includes('critica') || niveis.includes('desconhecida')
        ? 'pendente'
        : niveis.includes('alerta')
          ? 'atencao'
          : 'ok'
    itens.push({
      chave: 'sinal',
      rotulo: 'Sinal na faixa',
      situacao,
      detalhe: `ONU ${formatarRx(d.onu.omddm_rx_power)} · OLT ${formatarRx(d.onu.olt_omddm_rx_power)}`,
    })
  }

  const semCpe = d.cpe ? null : d.carregandoCpe ? CONSULTANDO : d.falhaCpe ? SEM_CONSULTA : null
  const semSessao = semCpe ?? (d.cpe && d.online === null && d.falhaOnline ? SEM_CONSULTA : null)
  if (semSessao) itens.push({ chave: 'pppoe', rotulo: 'PPPoE conectado', ...semSessao })
  else itens.push({
    chave: 'pppoe',
    rotulo: 'PPPoE conectado',
    situacao: !d.cpe ? 'pendente' : d.online === null ? 'verificando' : d.online ? 'ok' : 'pendente',
    detalhe: !d.cpe
      ? 'Sem conexão cadastrada'
      : d.online === null
        ? 'Consultando…'
        : d.online
          ? (d.cpe.username ?? 'Conectado')
          : `${d.cpe.username ?? 'Conexão'} sem sessão`,
  })

  const temCto = !!d.cpe?.dp_pk
  const temPorta = Number(d.cpe?.dp_port) > 0 // 0 no Controllr = sem porta
  if (semCpe) itens.push({ chave: 'cto', rotulo: 'CTO e porta', ...semCpe })
  else itens.push({
    chave: 'cto',
    rotulo: 'CTO e porta',
    situacao: temCto && temPorta ? 'ok' : 'pendente',
    detalhe: !temCto
      ? 'CTO não gravada'
      : !temPorta
        ? `${d.cpe?.dp_name ?? 'CTO'} sem porta`
        : `${d.cpe?.dp_name ?? 'CTO'} · porta ${d.cpe?.dp_port}`,
  })

  const temCoordenada =
    coordenadaValida(d.endereco?.address_latitude) && coordenadaValida(d.endereco?.address_longitude)
  const semCliente = d.endereco ? null : d.carregandoCliente ? CONSULTANDO : d.falhaCliente ? SEM_CONSULTA : null
  if (semCliente) itens.push({ chave: 'endereco', rotulo: 'Localização do endereço', ...semCliente })
  else itens.push({
    chave: 'endereco',
    rotulo: 'Localização do endereço',
    situacao: temCoordenada ? 'ok' : 'pendente',
    detalhe: temCoordenada
      ? 'Coordenada gravada'
      : d.endereco
        ? 'Sem coordenada no endereço'
        : 'Endereço da OS não encontrado no cadastro',
  })

  // Só aviso: não entra nas pendências da janela nem da auditoria.
  if (d.temFoto !== undefined) {
    const semAnexos = d.temFoto ? null : d.falhaAnexos ? SEM_CONSULTA : d.temFoto === null ? CONSULTANDO : null
    itens.push(
      semAnexos
        ? { chave: 'foto', rotulo: 'Foto do atendimento', ...semAnexos }
        : {
            chave: 'foto',
            rotulo: 'Foto do atendimento',
            situacao: d.temFoto ? 'ok' : 'atencao',
            detalhe: d.temFoto === 'fila' ? 'Aguardando envio' : d.temFoto ? 'Anexada ao chamado' : 'Nenhuma foto neste atendimento',
          },
    )
  }

  return itens
}
