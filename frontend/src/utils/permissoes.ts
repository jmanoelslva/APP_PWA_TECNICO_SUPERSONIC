import type { EstadoPermissoes, PerfilPermissao, TecnicoPermissao } from '../api/client'

/** Mesmas chaves de backend/app/permissoes.py ACOES. */
export type AcaoPermissao =
  | 'coletor'
  | 'auditoria'
  | 'onu_remover'
  | 'onu_associar'
  | 'onu_reiniciar'
  | 'cto_cadastrar'
  | 'cto_editar'
  | 'cto_excluir'
  | 'fin_ver'
  | 'fin_liberar'
  | 'os_desfazer'
  | 'chamado_excluir'
  | 'tela_offline'
  | 'tela_mapa'
  | 'tela_rede'
  | 'tela_sinal'
  | 'ceo_editar'
  | 'cabo_editar'
  | 'ficha_editar'
  | 'preventiva_agendar'
  | 'estoque_gerir'
  | 'firmwares'
  | 'firmware_enviar'
  | 'firmware_excluir'

export const NOME_ACAO: Record<AcaoPermissao, string> = {
  coletor: 'Coletor de OLTs',
  auditoria: 'Auditoria',
  onu_remover: 'Remover ONU',
  onu_associar: 'Associar ONU a cliente',
  onu_reiniciar: 'Reiniciar e renomear ONU',
  cto_cadastrar: 'Cadastrar CTO',
  cto_editar: 'Editar CTO',
  cto_excluir: 'Excluir CTO',
  fin_ver: 'Ver Financeiro',
  fin_liberar: 'Liberação de confiança',
  os_desfazer: 'Desfazer etapa da OS',
  chamado_excluir: 'Excluir mensagem e anexo',
  tela_offline: 'Clientes offline',
  tela_mapa: 'Mapa de CTOs',
  tela_rede: 'Rede óptica',
  tela_sinal: 'Sinal piorando e preventivas',
  ceo_editar: 'Editar CEO do projeto',
  cabo_editar: 'Editar cabos de fibra',
  ficha_editar: 'Editar ficha da CTO e da CEO',
  preventiva_agendar: 'Agendar preventiva',
  estoque_gerir: 'Setor de estoque',
  firmwares: 'Firmwares',
  firmware_enviar: 'Enviar firmware',
  firmware_excluir: 'Excluir firmware',
}

export const DESCRICAO_ACAO: Partial<Record<AcaoPermissao, string>> = {
  coletor: 'Atalho e acesso a /olt/',
  auditoria: 'Registro das ações dos técnicos no app',
  onu_remover: 'Remove a ONU da OLT; o cliente fica sem conexão',
  onu_associar: 'Vincular a ONU a um contrato',
  cto_editar: 'Posição, cor e capacidade',
  cto_excluir: 'Só CTO sem conexão gravada nas portas',
  fin_ver: 'Faturas do cliente',
  fin_liberar: 'Libera a internet de cliente em atraso',
  os_desfazer: 'Resposta, início ou finalização',
  chamado_excluir: 'Só o que o próprio técnico enviou, com o chamado aberto',
  tela_rede: 'Projeto da rede: cabos, fibras, emendas e reservas',
  tela_sinal: 'CTOs e clientes com o sinal em queda e a lista de preventivas',
  ficha_editar: 'Fotos, observações, serviços e potência por porta',
  preventiva_agendar: 'Escolher o técnico e a data da preventiva',
  estoque_gerir: 'Abastecer técnicos, responder pedidos e escolher o depósito de cada um',
  ceo_editar: 'Cadastrar, mover, editar e excluir caixas de emenda',
  cabo_editar: 'Nome, metragem, fibras e traçado dos cabos do projeto',
  firmwares: 'Baixar firmwares de equipamentos',
  firmware_enviar: 'Enviar, mover e renomear arquivos, criar pastas e escrever observações',
  firmware_excluir: 'Excluir arquivos e pastas vazias',
}

/** Ações agrupadas na ordem que o servidor manda. */
export function agruparAcoes(estado: EstadoPermissoes): { grupo: string; acoes: AcaoPermissao[] }[] {
  const grupos: { grupo: string; acoes: AcaoPermissao[] }[] = []
  for (const a of estado.acoes) {
    const ultimo = grupos[grupos.length - 1]
    if (ultimo?.grupo === a.grupo) ultimo.acoes.push(a.chave)
    else grupos.push({ grupo: a.grupo, acoes: [a.chave] })
  }
  return grupos
}

export function liberadas(perfil: PerfilPermissao): number {
  return Object.values(perfil.acoes).filter(Boolean).length
}

/** Busca por nome/usuário e filtro por perfil ("todos" = sem filtro). */
export function filtrarTecnicos(estado: EstadoPermissoes, busca: string, perfil: string): TecnicoPermissao[] {
  const q = busca.trim().toLowerCase()
  return estado.usuarios.filter((t) => {
    if (q && !t.usuario.includes(q) && !(t.nome ?? '').toLowerCase().includes(q)) return false
    return perfil === 'todos' || t.perfil === perfil
  })
}

/** "2026-11-29 17:42:00" → { dia: "Hoje" | "Ontem" | "27/11", hora: "17:42" }. */
export function quandoCurto(quando: string, hoje: Date = new Date()): { dia: string; hora: string } {
  const [data = '', hora = ''] = quando.split(' ')
  const [ano, mes, dia] = data.split('-').map(Number)
  const alvo = new Date(ano, mes - 1, dia)
  const zero = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())
  const dias = Math.round((zero.getTime() - alvo.getTime()) / 86_400_000)
  const rotulo = dias === 0 ? 'Hoje' : dias === 1 ? 'Ontem' : `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}`
  return { dia: rotulo, hora: hora.slice(0, 5) }
}

export const USUARIO_VALIDO = /^[a-z0-9._@-]{2,64}$/
