// "Por que está sem internet?": veredito e próximo passo (regra pura).

import { nivelSinalOnu } from './formatacao'
import { traduzirCausa } from './historicoSinal'
import type { ResumoQuedas } from './quedas'

type GravidadeDiagnostico = 'ok' | 'atencao' | 'problema' | 'verificando'

export interface Diagnostico {
  gravidade: GravidadeDiagnostico
  titulo: string
  passo: string
  // Atalho sugerido para o próximo passo.
  atalho?: 'financeiro' | 'onu' | 'cto' | 'roteador' | 'historico' | 'escritorio'
  // Queda geral: a PON da ONU (Coletor de OLTs), para o card desenhar.
  pon?: SituacaoPon
}

/** PON da ONU no Coletor de OLTs: total, online e quantas caíram nos últimos 15 minutos. */
export interface SituacaoPon {
  porta?: number | null
  total: number
  online: number
  caidas15min: number
}

// ONUs caídas juntas na PON (15 min) para ser queda geral.
export const QUEDAS_PON_GERAL = 3

export interface EntradaDiagnostico {
  contratoStatus?: number | null
  cpeStatus?: number | null
  // true = sessão PPPoE agora; false = consultou e não há; null = consultando/falhou.
  sessaoOnline: boolean | null
  // undefined = ainda carregando; null = sem ONU vinculada.
  onu?: { state?: string | null; rx?: number | null; ultimaQuedaMotivo?: string | null } | null
  // Consulta que falhou: não é "sem ONU" nem "consultando".
  falhaOnu?: boolean
  falhaSessao?: boolean
  quedas?: ResumoQuedas | null
  // Sem o Coletor de OLTs: null/undefined (a regra da queda geral não entra).
  pon?: SituacaoPon | null
}

// onu_state no Controllr: Online, Up, Offline, Down; o resto cobre outros fabricantes.
const ONU_SEM_LINK = /\b(los|offline|off-line|dying|dyinggasp|power ?off|down|inativ|desconect)/i

export function onuSemLink(state: string | null | undefined): boolean {
  return !!state && ONU_SEM_LINK.test(state)
}

export function diagnosticar(e: EntradaDiagnostico): Diagnostico {
  const contrato = e.contratoStatus == null ? null : Number(e.contratoStatus)
  if (contrato === 4) {
    return {
      gravidade: 'problema',
      titulo: 'Contrato bloqueado',
      passo: 'O cliente é redirecionado para a página de aviso. Verificar o financeiro antes de intervir no equipamento.',
      atalho: 'financeiro',
    }
  }
  if (contrato === 0 || contrato === 5) {
    return {
      gravidade: 'problema',
      titulo: contrato === 5 ? 'Contrato cancelado' : 'Contrato desativado',
      passo: 'Sem contrato ativo a conexão não autentica. Confirme a situação com o escritório.',
    }
  }
  if (e.cpeStatus === 0) {
    return {
      gravidade: 'problema',
      titulo: 'Conexão desabilitada no sistema',
      passo: 'O PPPoE está desabilitado no Controllr. Peça ao escritório para habilitar.',
    }
  }
  if (e.sessaoOnline == null && e.falhaSessao) {
    return {
      gravidade: 'atencao',
      titulo: 'Não foi possível consultar a conexão',
      passo: 'Puxe a tela para atualizar antes de concluir que o cliente está sem internet.',
    }
  }
  if (e.sessaoOnline == null) {
    return { gravidade: 'verificando', titulo: 'Verificando a conexão…', passo: 'Consultando a sessão PPPoE e a ONU.' }
  }

  const sinal = nivelSinalOnu(e.onu?.rx ?? null)
  const caindo = e.quedas && e.quedas.nivel !== 'normal' ? e.quedas : null

  if (e.sessaoOnline) {
    if (sinal === 'critica') {
      return {
        gravidade: 'atencao',
        titulo: 'Online, mas com sinal crítico',
        passo: 'Risco de queda a qualquer momento. Limpe ou refaça os conectores e confira o drop até a CTO.',
        atalho: 'onu',
      }
    }
    if (caindo) {
      const link = caindo.perdaDeLink > 0 ? `, ${caindo.perdaDeLink} por perda de link` : ''
      return {
        gravidade: 'atencao',
        titulo: `Online, com ${caindo.total} quedas em 7 dias${link}`,
        passo:
          caindo.perdaDeLink > 0
            ? 'Queda por perda de link aponta para energia (fonte, tomada) ou fibra (conector, drop).'
            : 'Confira o sinal, a fonte da ONU e o roteador; veja os horários na aba Histórico.',
        atalho: 'historico',
      }
    }
    if (sinal === 'alerta') {
      return {
        gravidade: 'atencao',
        titulo: 'Online, com sinal fraco',
        passo: 'Sinal no limite. Recomenda-se limpar os conectores durante a visita.',
        atalho: 'onu',
      }
    }
    if (e.falhaOnu) {
      return {
        gravidade: 'atencao',
        titulo: 'Online, sinal não consultado',
        passo: 'PPPoE conectado, mas a consulta da ONU falhou. Puxe a tela para atualizar.',
      }
    }
    return {
      gravidade: 'ok',
      titulo: 'Conexão funcionando',
      passo: 'PPPoE conectado e sinal bom. Se o cliente reclama, confira o Wi-Fi (sinal no cômodo, canal, aparelhos).',
      atalho: 'roteador',
    }
  }

  // Sem sessão PPPoE agora.
  if (e.onu === undefined) {
    return { gravidade: 'verificando', titulo: 'Sem sessão PPPoE', passo: 'Consultando a ONU…' }
  }
  if (e.onu === null && e.falhaOnu) {
    return {
      gravidade: 'atencao',
      titulo: 'Sem sessão PPPoE, ONU não consultada',
      passo: 'A consulta da ONU falhou. Puxe a tela para atualizar.',
    }
  }
  if (e.onu === null) {
    return {
      gravidade: 'problema',
      titulo: 'Sem sessão PPPoE e sem ONU vinculada',
      passo: 'Nenhuma ONU está ligada a este PPPoE. Registre o cliente na ONU instalada.',
      atalho: 'onu',
    }
  }
  if (onuSemLink(e.onu.state)) {
    // Queda geral na PON: rede, não a casa do cliente.
    if (e.pon && e.pon.caidas15min >= QUEDAS_PON_GERAL) {
      return {
        gravidade: 'problema',
        titulo: 'Queda geral na PON, não só neste cliente',
        passo:
          `${e.pon.caidas15min} ONUs da mesma PON caíram nos últimos 15 minutos (${e.pon.online} de ${e.pon.total} online). ` +
          'Causa: rede (fibra principal, splitter ou OLT). Avisar o escritório antes de trocar equipamento.',
        atalho: 'escritorio',
        pon: e.pon,
      }
    }
    // "Dying gasp": a ONU avisou a OLT que perdeu a energia.
    if (/dying/i.test(e.onu.ultimaQuedaMotivo ?? '')) {
      return {
        gravidade: 'problema',
        titulo: 'ONU sem energia (DGI)',
        passo: 'Causa: ONU sem energia. Verificar tomada e fonte.',
      }
    }
    // OMCC: a OLT vê a ONU, mas não consegue gerenciá-la.
    if (/omcc/i.test(e.onu.ultimaQuedaMotivo ?? '')) {
      return {
        gravidade: 'problema',
        titulo: 'ONU com falha de gerência (OMCC)',
        passo: 'Causa: ONU travada ou incompatível. Verificar: desligar por 30 s; se continuar, trocar a ONU.',
      }
    }
    const motivo = e.onu.ultimaQuedaMotivo ? ` (última queda: ${traduzirCausa(e.onu.ultimaQuedaMotivo).toLowerCase()})` : ''
    return {
      gravidade: 'problema',
      titulo: `ONU sem link${motivo}`,
      passo: 'Confira se a ONU está ligada na tomada e depois a fibra: conector, drop e porta na CTO.',
      atalho: 'cto',
    }
  }
  if (sinal === 'critica') {
    return {
      gravidade: 'problema',
      titulo: 'Sem sessão PPPoE, sinal crítico',
      passo: 'O sinal não sustenta a conexão. Limpe ou refaça os conectores e confira o drop até a CTO.',
      atalho: 'onu',
    }
  }
  return {
    gravidade: 'problema',
    titulo: 'ONU com sinal, mas sem PPPoE',
    passo: 'Confira se o roteador está ligado, o cabo da ONU ao roteador e o usuário e a senha PPPoE no roteador.',
    atalho: 'roteador',
  }
}
