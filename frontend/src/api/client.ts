/** Cliente HTTP do backend próprio (nunca o Controllr direto). Sessão por cookie httpOnly TECSESSION. */

import { buscarTodasPaginas } from '../utils/paginacao'
import type { AcaoPermissao } from '../utils/permissoes'
import { cabecalhoLocalizacaoAcao, ehAcaoDeCampo, motivoSemLocal } from '../utils/localizacaoAuditoria'

const API_BASE = '/api'
const TEMPO_LIMITE_CONSULTA_MS = 30_000
const STATUS_SERVIDOR_FORA = [502, 503, 504]

export class SessaoExpiradaError extends Error {
  constructor() {
    super('Sessão expirada.')
    this.name = 'SessaoExpiradaError'
  }
}

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

/** SessionProvider se registra aqui para deslogar e avisar quando a sessão expira. */
let ouvinteSessaoExpirada: (() => void) | null = null

export function aoExpirarSessao(ouvinte: (() => void) | null): void {
  ouvinteSessaoExpirada = ouvinte
}

interface ErroPadrao {
  detail?: string
}

function querystring(params?: Record<string, string | number | boolean | undefined>): string {
  if (!params) return ''
  const busca = new URLSearchParams()
  for (const [chave, valor] of Object.entries(params)) {
    if (valor !== undefined) busca.append(chave, String(valor))
  }
  const texto = busca.toString()
  return texto ? `?${texto}` : ''
}

async function tratarResposta<T>(response: Response, path: string): Promise<T> {
  // 401 = sessão ausente ou expirada (senha errada vem como 200 {success:false}).
  if (response.status === 401) {
    ouvinteSessaoExpirada?.()
    throw new SessaoExpiradaError()
  }
  if (!response.ok) {
    // 502/503/504 sem JSON: backend reiniciando.
    let mensagem = STATUS_SERVIDOR_FORA.includes(response.status)
      ? 'Servidor em atualização. Tente novamente em alguns segundos.'
      : `Erro ${response.status} ao chamar ${path}`
    try {
      const corpo = (await response.json()) as ErroPadrao
      if (corpo.detail) mensagem = corpo.detail
    } catch {
      // corpo não era JSON — mantém a mensagem genérica
    }
    throw new ApiError(mensagem, response.status)
  }
  // 204 = sem conteúdo (ex.: histórico sem o Coletor).
  if (response.status === 204) return null as T
  return (await response.json()) as T
}

export async function get<T>(path: string, params?: Record<string, string | number | boolean | undefined>): Promise<T> {
  // Tempo-limite só em consultas; envios não são cortados para não deixar dúvida se gravou.
  let response: Response
  try {
    response = await fetch(`${API_BASE}/${path}${querystring(params)}`, {
      method: 'GET',
      credentials: 'include',
      signal: AbortSignal.timeout(TEMPO_LIMITE_CONSULTA_MS),
    })
  } catch (erro) {
    if (erro instanceof DOMException && erro.name === 'TimeoutError') {
      throw new ApiError('Sem resposta em 30 segundos (conexão lenta). Tente novamente.', 0)
    }
    throw erro
  }
  return tratarResposta<T>(response, path)
}

// Cabeçalhos das ações (envios): localização do técnico para a auditoria.
// Versão e modo do app para a auditoria.
function cabecalhoApp(): string {
  const instalado = typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches
  return `${__APP_VERSION__};${instalado ? 'instalado' : 'navegador'}`
}

// No Android o Chrome congela o User-Agent em "Android 10; K": modelo e versão reais vêm das Client Hints.
interface DicasUa {
  platform?: string
  getHighEntropyValues?: (dicas: string[]) => Promise<{ model?: string; platformVersion?: string }>
}
let aparelho: string | null = null
const lendoAparelho: Promise<void> = (async () => {
  const dados = (typeof navigator !== 'undefined' ? (navigator as Navigator & { userAgentData?: DicasUa }).userAgentData : undefined)
  if (dados?.platform !== 'Android' || !dados.getHighEntropyValues) return
  try {
    const { model, platformVersion } = await dados.getHighEntropyValues(['model', 'platformVersion'])
    // Só ASCII: cabeçalho com outro caractere faria o fetch falhar.
    const modelo = (model ?? '').replace(/[^\w .()-]/g, '').trim().slice(0, 40)
    const versao = (platformVersion ?? '').split('.')[0].replace(/\D/g, '')
    aparelho = modelo || versao ? `${modelo};${versao}` : null
  } catch {
    aparelho = null
  }
})()

async function cabecalhosAcao(path: string, json: boolean): Promise<Record<string, string>> {
  const cabecalhos: Record<string, string> = json ? { 'Content-Type': 'application/json' } : {}
  cabecalhos['X-App'] = cabecalhoApp()
  await lendoAparelho
  if (aparelho) cabecalhos['X-Aparelho'] = aparelho
  const local = await cabecalhoLocalizacaoAcao(path)
  if (local) cabecalhos['X-Localizacao'] = local
  else if (ehAcaoDeCampo(path)) cabecalhos['X-Localizacao-Motivo'] = motivoSemLocal()
  return cabecalhos
}

export async function post<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API_BASE}/${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: await cabecalhosAcao(path, true),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  return tratarResposta<T>(response, path)
}

export async function put<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API_BASE}/${path}`, {
    method: 'PUT',
    credentials: 'include',
    headers: await cabecalhosAcao(path, true),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  return tratarResposta<T>(response, path)
}

export async function del<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE}/${path}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: await cabecalhosAcao(path, false),
  })
  return tratarResposta<T>(response, path)
}

export async function postForm<T>(path: string, form: FormData): Promise<T> {
  const response = await fetch(`${API_BASE}/${path}`, { method: 'POST', credentials: 'include', headers: await cabecalhosAcao(path, false), body: form })
  return tratarResposta<T>(response, path)
}

// ---------------------------------------------------------------------
// Autenticação
// ---------------------------------------------------------------------

export interface TecnicoDto {
  username: string
  /** Nome no Controllr (ex.: "Pedro Carlos"); null sem permissão para ler. */
  nome?: string | null
  /** Acesso ao Coletor de OLTs (tela Permissões). */
  coletor_olt?: boolean
  /** Admin (ADMIN_USUARIOS no servidor): abre Permissões. */
  admin?: boolean
  /** Abaixo disto o sinal da ONU é crítico (Coletor, plano no Controllr ou −25). */
  sinal_critico_onu?: number
  /** Ações liberadas (tela Permissões). */
  permissoes?: Partial<Record<AcaoPermissao, boolean>>
}

export interface LoginResponse {
  success: boolean
  message?: string
  tecnico?: TecnicoDto
}

export function login(username: string, password: string): Promise<LoginResponse> {
  return post<LoginResponse>('auth/login', { username, password })
}

export function logout(): Promise<{ success: boolean }> {
  return post('auth/logout')
}

export function buscarTecnicoAtual(): Promise<TecnicoDto> {
  return get<TecnicoDto>('auth/me')
}

// ---------------------------------------------------------------------
// Clientes
// ---------------------------------------------------------------------

interface ClienteDto {
  client_pk?: number
  client_name?: string
  client_lastname?: string
  client_complete_name?: string
  client_doc1?: string
  client_doc2?: string
  client_phones?: string
  client_emails?: string
  client_status?: number
  client_type?: number
}

// Campos crus de /aaa_ctl/cpe/list_combo (cpe_username), diferente de CpeDto.
export interface CpeComboDto {
  cpe_pk?: number
  client_pk?: number
  contract_pk?: number
  // Completado pelo backend (list_combo só traz contract_pk).
  contract_number?: number
  cpe_circuit_id?: string
  client_complete_name?: string
  dp_name?: string
  dp_pk?: number
  cpe_mac?: string
  nas_name?: string
  plan_pk?: number
  cpe_username?: string
}

interface ItemContratoDto {
  item_pk?: number
  contract_pk?: number
  item_name?: string
  item_amount?: string
  item_type?: number
  item_rent?: boolean
  plan_name?: string
  plan_pk?: number
}

// Comodato (stock_lend/list): roteador, ONU etc. vinculados ao contrato.
export interface EquipamentoContratoDto {
  contract_item_pk?: number
  contract_pk?: number
  contract_item_description?: string | null
  contract_item_tag?: string | null
  contract_item_rent?: boolean
  equipment_pk?: number | null
  equipment_name?: string | null
  equipment_number?: string | null
  equipment_mac?: string | null
}

export interface ContratoDto {
  contract_pk?: number
  contract_number?: number
  contract_status?: number
  contract_pay_day?: number
  contract_date_activation?: string
  client_pk?: number
  // sign_date vazio = não assinado; sign_doc_link abre o documento. Demais contract_sign_* vêm pelo índice abaixo.
  contract_sign_date?: string
  contract_sign_doc_link?: string
  itens?: ItemContratoDto[]
  equipamentos?: EquipamentoContratoDto[]
  [chave: string]: unknown
}

export interface EnderecoDto {
  address_pk?: number
  address_identification?: string
  address?: string
  address_number?: string
  address_neighborhood?: string
  address_zipcode?: string
  address_province?: string
  address_state?: string
  address_completation?: string
  address_default?: number
  // Obrigatório no Controllr; sempre reenviado como veio.
  address_siafi?: number
  address_latitude?: string
  address_longitude?: string
  client_pk?: number
}

export interface BuscaClienteResultado {
  client_pk: number
  cliente: ClienteDto
  cpes: CpeComboDto[]
}

export interface BuscaClienteResponse {
  success: boolean
  results: BuscaClienteResultado[]
  /** Há mais clientes com este nome do que os devolvidos. */
  mais?: boolean
}

export function buscarClientes(filtros: { doc?: string; contrato?: string; nome?: string }): Promise<BuscaClienteResponse> {
  return get<BuscaClienteResponse>('clientes/busca', filtros)
}

// Telefone com phone_pk (client_phones é só resumo), campos crus do Controllr.
export interface TelefoneDto {
  phone_pk?: number
  client_pk?: number
  phone_identification?: string
  phone_number?: string
  phone_operator?: string
  phone_type?: number
  phone_sva?: number
  phone_status?: number
  phone_valid?: number
  phone_code?: string
}

export interface DetalheClienteResponse {
  success: boolean
  cliente: ClienteDto
  contratos: ContratoDto[]
  enderecos: EnderecoDto[]
  cpes: CpeComboDto[]
  telefones: TelefoneDto[]
  /** Listas que o Controllr recusou (vieram vazias por falha). */
  falhas?: ('enderecos' | 'conexoes' | 'telefones' | 'contratos')[]
}

export function buscarDetalheCliente(clientPk: number): Promise<DetalheClienteResponse> {
  return get<DetalheClienteResponse>(`clientes/${clientPk}`)
}

// phone/update exige o registro completo.
export function atualizarTelefone(phonePk: number, dados: TelefoneDto): Promise<{ success: boolean; results: unknown }> {
  return put(`telefones/${phonePk}`, dados)
}

// O backend completa os padrões do painel.
export function criarTelefone(dados: {
  client_pk: number
  phone_identification: string
  phone_number: string
}): Promise<{ success: boolean; results: unknown }> {
  return post('telefones', dados)
}

// ---------------------------------------------------------------------
// Endereço / localização
// ---------------------------------------------------------------------

export interface EnderecoPayload {
  // Obrigatórios no Controllr: reenviar os valores já carregados.
  client_pk?: number
  address?: string
  address_number?: string
  address_neighborhood?: string
  address_zipcode?: string
  address_province?: string
  address_state?: string
  address_siafi?: number
  address_default?: number
  address_completation?: string
  address_identification?: string
  address_latitude?: string
  address_longitude?: string
}

export function atualizarEndereco(
  addressPk: number,
  payload: EnderecoPayload,
): Promise<{ success: boolean; results: unknown }> {
  return put(`enderecos/${addressPk}`, payload)
}

// ---------------------------------------------------------------------
// Conexão (CPE)
// ---------------------------------------------------------------------

export interface CpeDto {
  pk?: number
  username?: string
  // Senha PPPoE (cpe_password). access_login/access_password é o acesso ao roteador.
  password?: string
  access_login?: string
  access_password?: string
  access_port?: number
  v4_ip?: string
  v4_ip_last?: string
  mac?: string
  // Último MAC visto, quando cpe_mac está vazio.
  mac_last?: string
  // Última autenticação do cliente (cpe_date_auth na API).
  date_auth?: string
  // Último accounting RADIUS: hora da queda de um cliente offline.
  date_acct?: string
  status?: number
  state?: number
  address?: string
  address_number?: string
  address_neighborhood?: string
  address_zipcode?: string
  address_latitude?: string
  address_longitude?: string
  client_complete_name?: string
  client_pk?: number
  contract_pk?: number
  contract_number?: number
  plan_name?: string
  dp_name?: string
  dp_pk?: number
  dp_port?: number
  obs?: string
  // contract_status (0 desativado … 5 cancelado) e sessões RADIUS abertas.
  contract_status?: number
  sessions?: number
  // Criptografia do Wi-Fi do CPE; tipo sem enum documentado.
  wifi_encryption_type?: number
  wifi_encryption_password?: string
}

export interface BuscaCpeResponse {
  success: boolean
  results: CpeDto[]
  /** Há mais conexões com este usuário do que as devolvidas. */
  mais?: boolean
}

export function buscarCpe(
  filtro: { client_pk?: number; contract_pk?: number; cpe_pk?: number; username?: string; exato?: boolean; dp_pk?: number },
): Promise<BuscaCpeResponse> {
  return get<BuscaCpeResponse>('cpe/busca', filtro)
}

export interface SessaoOnlineResponse {
  success: boolean
  results: Record<string, unknown>[]
}

export function buscarSessaoOnlineCpe(cpePk: number): Promise<SessaoOnlineResponse> {
  return get<SessaoOnlineResponse>(`cpe/${cpePk}/sessao`)
}

// /aaa_ctl/session_history/list; rx/tx em KB.
export interface SessaoHistoricoDto {
  session_date_start?: string
  session_date_close?: string
  session_username?: string
  session_callingid?: string
  session_rx_byte?: number
  session_tx_byte?: number
  session_v4_ip?: string
  session_v6_px?: string
  session_v6_pd?: string
  session_acct_time?: number
  // Acct-Terminate-Cause (RFC 2866); 0 = sem causa.
  session_terminate_cause?: number
  session_nas_port_id?: string
}

export interface HistoricoSessoesResponse {
  success: boolean
  results: SessaoHistoricoDto[]
  // Sessões no período inteiro, não só nesta página.
  total?: number
}

export function buscarHistoricoSessoesCpe(
  cpePk: number,
  opcoes: { username?: string; dataInicio?: string; dataFim?: string; page?: number; limit?: number } = {},
): Promise<HistoricoSessoesResponse> {
  return get<HistoricoSessoesResponse>(`cpe/${cpePk}/historico-sessoes`, {
    username: opcoes.username,
    data_inicio: opcoes.dataInicio,
    data_fim: opcoes.dataFim,
    page: opcoes.page,
    limit: opcoes.limit,
  })
}

export function atualizarWifiCpe(
  cpePk: number,
  // wifi_encryption_password: "SSID | SENHA".
  dados: { wifi_encryption_type?: number; wifi_encryption_password?: string },
): Promise<{ success: boolean; results: unknown }> {
  return put(`cpe/${cpePk}/wifi`, dados)
}

export interface DetalhesCpePayload {
  cpe_obs?: string
  dp_pk?: number
  cpe_dp_port?: number
  cpe_access_login?: string
  cpe_access_password?: string
  cpe_access_port?: number
}

export function atualizarDetalhesCpe(cpePk: number, dados: DetalhesCpePayload): Promise<{ success: boolean; results: unknown }> {
  return put(`cpe/${cpePk}/detalhes`, dados)
}

export interface ListarCpeOfflineResponse {
  success: boolean
  results: CpeDto[]
  total: number
}

// Contrato ativo, CPE habilitada e sem sessão RADIUS.
export function listarCpeOffline(opcoes: { start?: number; limit?: number } = {}): Promise<ListarCpeOfflineResponse> {
  return get<ListarCpeOfflineResponse>('cpe/offline', { start: opcoes.start ?? 0, limit: opcoes.limit ?? 20 })
}

export interface MotivoOfflineDto {
  username: string
  erro?: boolean
  // null = PPPoE sem ONU no Controllr; ausente = consulta falhou.
  onu?: { state?: string | null; rx?: number | null; last_down_reason?: string | null; last_down_time?: string | null } | null
  // Sem o Coletor de OLTs ou ONU desconhecida por ele: null.
  coletor?: {
    online: boolean
    causa?: string | null
    em?: string | null
    pon?: { olt?: string | null; porta?: number | string | null; total?: number | null; online?: number | null; caidas15min?: number | null }
  } | null
}

/** ONU (Controllr) e última queda (Coletor) de cada PPPoE offline. */
export function motivosOffline(usernames: string[]): Promise<{ success: boolean; results: MotivoOfflineDto[] }> {
  return post('cpe/offline/motivos', { usernames })
}

export interface DpDto {
  pk: number
  name: string
  lat: number | null
  lng: number | null
  // Mesmos dados do "Mapa - Informações" do painel (Distribuição: Sim).
  cor: string | null
  limite: number | null
  ativos: number | null
  setor: string | null
  setor_pk?: number | null
  // dp_desc sem o "*" de vazio.
  descricao?: string | null
}

export function listarDps(): Promise<{ success: boolean; results: DpDto[] }> {
  return get<{ success: boolean; results: DpDto[] }>('dp/lista')
}

export interface SetorDpDto {
  pk: number
  nome: string
  // "FTTH-VSJ" → "VSJ"; null quando o nome não segue o padrão (técnico informa).
  sigla: string | null
}

/** Setores para a CTO nova (e as cores/capacidades que o servidor aceita). */
export function listarSetoresDp(): Promise<{
  success: boolean
  results: SetorDpDto[]
  capacidades: number[]
  // "{sigla}-CTO-{hub}.{numero}": padrão de nome do provedor.
  formato_nome?: string
}> {
  return get('dp/setores')
}

// De onde veio a posição da CTO (vai para a auditoria).
export type OrigemPosicaoDp = 'gps' | 'mapa' | 'coordenadas'

/** Posição, cor, capacidade, descrição, hub e número. Depende da ACL do técnico (403 com mensagem). */
export function editarDp(
  dpPk: number,
  dados: {
    lat?: number
    lng?: number
    precisao_m?: number
    origem?: OrigemPosicaoDp
    cor?: string
    limite?: number
    descricao?: string
    sigla?: string
    hub?: number
    numero?: number
  },
): Promise<{ success: boolean; projeto?: SituacaoNoProjeto }> {
  return post(`dp/${dpPk}/editar`, dados)
}

/** Exclui a CTO; o servidor recusa (409) se houver conexão gravada nas portas. */
export function excluirDp(dpPk: number): Promise<{ success: boolean; projeto?: SituacaoNoProjeto }> {
  return post(`dp/${dpPk}/excluir`, {})
}

export function criarDp(dados: {
  setor_pk: number
  sigla?: string
  hub: number
  numero: number
  limite: number
  cor: string
  lat: number
  lng: number
  precisao_m?: number
  origem?: OrigemPosicaoDp
  descricao?: string
}): Promise<{ success: boolean; nome: string; projeto?: SituacaoNoProjeto }> {
  return post('dp/criar', dados)
}

// Projeto da rede (KMZ do servidor), inteiro. coords em [lat, lng].
export interface ItemProjetoDto {
  tipo: 'ponto' | 'linha' | 'poligono'
  nome: string
  pasta: string
  cor: string | null
  coords: [number, number][]
  // Texto do KMZ, sem os dados de acesso às OLTs.
  descricao?: string
}

export interface ProjetoRedeResponse {
  success: boolean
  results: ItemProjetoDto[]
  atualizado_em?: string
  versao?: string
}

// CTO gravada no Controllr: o que houve com ela no projeto da rede (null = servidor sem projeto).
export type SituacaoNoProjeto = 'atualizado' | 'igual' | 'fora' | 'falhou' | null

// Exige a permissão Rede óptica.
export function buscarProjetoRede(): Promise<ProjetoRedeResponse> {
  return get<ProjetoRedeResponse>('mapa/projeto')
}

export interface AjustesProjeto {
  posicao: number
  portas: number
  cor: number
  nova: number
  // Só no Controllr e sem ramal ou posição para entrar no projeto.
  fora: number
  renomeada: number
  removida: number
}

// KMZ com os dados do Controllr nas CTOs (só admin).
export async function baixarProjetoRede(): Promise<{ arquivo: Blob; ajustes: AjustesProjeto }> {
  const response = await fetch(`${API_BASE}/mapa/projeto/arquivo`, {
    credentials: 'include',
    headers: await cabecalhosAcao('mapa/projeto/arquivo', false),
    signal: AbortSignal.timeout(TEMPO_LIMITE_CONSULTA_MS),
  })
  if (!response.ok) await tratarResposta(response, 'mapa/projeto/arquivo')
  return { arquivo: await response.blob(), ajustes: JSON.parse(response.headers.get('X-Ajustes') ?? '{}') as AjustesProjeto }
}

// Troca o KMZ do servidor (só admin).
export async function enviarProjetoRede(arquivo: File): Promise<{ itens: number }> {
  const response = await fetch(`${API_BASE}/mapa/projeto`, {
    method: 'PUT',
    credentials: 'include',
    headers: { ...(await cabecalhosAcao('mapa/projeto', false)), 'Content-Type': 'application/octet-stream' },
    body: arquivo,
  })
  return tratarResposta<{ itens: number }>(response, 'mapa/projeto')
}

/** Só admin: grava no projeto as diferenças vistas na conferência. Os valores saem do Controllr. */
export function aplicarControllrNoProjeto(dados: {
  ctos?: string[]
  renomear?: { de: string; para: string }[]
  remover?: string[]
}): Promise<{ ajustes: AjustesProjeto }> {
  return post('mapa/projeto/controllr', dados)
}

export interface AlteracaoProjeto {
  id: string
  quando: string
  usuario: string
  texto: string
}

// Só admin. null = nada para desfazer.
export function buscarUltimaAlteracaoProjeto(): Promise<{ ultima: AlteracaoProjeto | null }> {
  return get('mapa/projeto/ultima')
}

export function desfazerAlteracaoProjeto(id: string): Promise<{ success: boolean }> {
  return post('mapa/projeto/desfazer', { id })
}

export interface DadosCeo {
  nome?: string
  descricao?: string
  lat?: number
  lng?: number
  precisao_m?: number
  origem?: OrigemPosicaoDp
}

// A caixa como estava na tela: se mudou no servidor, ele recusa (409).
export interface AlvoCeo {
  nome: string
  lat: number
  lng: number
}

export function criarCeo(dados: DadosCeo): Promise<{ success: boolean }> {
  return post('mapa/ceo/criar', dados)
}

export function editarCeo(alvo: AlvoCeo, dados: DadosCeo): Promise<{ success: boolean }> {
  return post('mapa/ceo/editar', { ...dados, alvo })
}

export function excluirCeo(alvo: AlvoCeo): Promise<{ success: boolean }> {
  return post('mapa/ceo/excluir', { alvo })
}

export interface DadosCabo {
  nome?: string
  descricao?: string
  coords?: [number, number][]
}

// O cabo como estava na tela: se mudou no servidor, ele recusa (409).
export function editarCabo(alvo: { nome: string; coords: [number, number][] }, dados: DadosCabo): Promise<{ success: boolean }> {
  return post('mapa/cabo/editar', { ...dados, alvo })
}

// ---------------------------------------------------------------------
// ONU
// ---------------------------------------------------------------------

export interface OnuDto {
  pk?: number
  sn?: string
  name?: string
  state?: string
  cmd_status?: number
  // ms desde a última coleta; zera em "Atualizar agora".
  info_timer?: number
  // time em "yyyy-mm-dd hh:mm:ss UTC-3" (ver formatarUltimaQueda).
  last_down_reason?: string
  last_down_time?: string
  omddm_rx_power?: number
  omddm_tx_power?: number
  omddm_temperature?: number
  omddm_voltage?: number
  distance?: number
  signal_alert?: number
  signal_warning?: number
  dp_name?: string
  olt_pk?: number
  olt_name?: string
  olt_omddm_rx_power?: number
  olt_omddm_tx_power?: number
  model?: string
  vendor?: string
  frame?: number
  slot?: number
  pon?: number
  id?: number
  cpe_pk?: number
  cpe_v4_ip_last?: string
  // Porta da CTO (fora da doc de onu/list).
  cpe_dp_port?: number
  client_name?: string
  client_pk?: number
  contract_pk?: number
  contract_number?: number
  // PPPoE configurado na própria ONU.
  wancfg_pppoe_username?: string
  wancfg_pppoe_passwd?: string
  // WAN reenviada ao associar cliente: apply_wan exige o registro completo.
  wancfg_pppoe_svcname?: string
  wancfg_conntype?: number
  wan_tpl_pk?: number
  wancfg_vlanid?: number
  wancfg_user_vlanid?: number
  wancfg_cos?: number
  wancfg_tcont?: number
  wancfg_gemport?: number
  wancfg_svlan?: number
  wancfg_stpid?: number
  wancfg_scos?: number
  wancfg_pon_profile?: string
  wancfg_local_ip?: string
  // Wi-Fi e acesso web da ONU.
  wificfg_name?: string
  wificfg_password?: string
  webcfg_login?: string
  webcfg_password?: string
}

export interface BuscaOnuResponse {
  success: boolean
  results: OnuDto[]
}

/** 0 dBm não é leitura real: vira "sem leitura". */
export function normalizarSinalOnu(onu: OnuDto): OnuDto {
  const semZero = (rx: number | undefined) => (rx === 0 ? undefined : rx)
  return {
    ...onu,
    omddm_rx_power: semZero(onu.omddm_rx_power),
    olt_omddm_rx_power: semZero(onu.olt_omddm_rx_power),
    // Controllr manda 0.0 quando não lê o TX da OLT; aí vale o do Coletor.
    olt_omddm_tx_power: semZero(onu.olt_omddm_tx_power),
  }
}

export async function buscarOnu(
  filtro: { serial?: string; username?: string; cpe_pk?: number; olt_pk?: number },
): Promise<BuscaOnuResponse> {
  const resposta = await get<BuscaOnuResponse>('onu/busca', filtro)
  return { ...resposta, results: (resposta.results ?? []).map(normalizarSinalOnu) }
}

export function atualizarInfoOnu(
  onuPk: number,
  parametros: { olt_pk: number; onu_serial: string; slot_id: number; port_id: number; onu_id: number; frame_id?: number },
): Promise<{ success: boolean; results: unknown }> {
  // Parâmetros por querystring.
  const query = querystring({ ...parametros, frame_id: parametros.frame_id ?? 1 })
  return post(`onu/${onuPk}/atualizar${query}`)
}

interface OspoOnu {
  olt_pk: number
  slot_id: number
  port_id: number
  onu_id: number
  frame_id?: number
  // O servidor confere a posição e lê OLT, nome e cliente para a auditoria.
  onu_serial?: string
}

export function reiniciarOnu(onuPk: number, parametros: OspoOnu): Promise<{ success: boolean; results: unknown }> {
  const query = querystring({ ...parametros, frame_id: parametros.frame_id ?? 1 })
  return post(`onu/${onuPk}/reiniciar${query}`)
}

export function removerOnu(onuPk: number, parametros: OspoOnu): Promise<{ success: boolean; results: unknown }> {
  const query = querystring({ ...parametros, frame_id: parametros.frame_id ?? 1 })
  return post(`onu/${onuPk}/remover${query}`)
}

export function renomearOnu(
  onuPk: number,
  parametros: OspoOnu & { onu_name: string },
): Promise<{ success: boolean; results: unknown }> {
  const query = querystring({ ...parametros, frame_id: parametros.frame_id ?? 1 })
  return post(`onu/${onuPk}/renomear${query}`)
}

export interface AssociarClienteOnuPayload extends OspoOnu {
  client_pk: number
  // Conexão escolhida pelo técnico.
  cpe_pk: number
  onu_serial: string
  wancfg_conntype?: number
  wan_tpl_pk?: number
  wancfg_vlanid?: number
  wancfg_user_vlanid?: number
  wancfg_cos?: number
  wancfg_tcont?: number
  wancfg_gemport?: number
  wancfg_svlan?: number
  wancfg_stpid?: number
  wancfg_scos?: number
  wancfg_pon_profile?: string
  wancfg_pppoe_svcname?: string
  wancfg_local_ip?: string
}

/** ONU ligada na fibra e ainda não registrada numa OLT ZTE (routers/onu.py). */
export interface OnuNaoRegistradaDto {
  olt_pk: number
  olt_nome?: string
  frame_id: number
  slot_id: number
  port_id: number
  serial: string
  modelo: string
}

export function listarOnusNaoRegistradas(): Promise<{ success: boolean; results: OnuNaoRegistradaDto[]; olts: string[] }> {
  return get('onu/nao-registradas')
}

export interface TemplateWanDto {
  pk: number
  nome: string
}

/** Templates de WAN que podem ir para a ONU desta OLT (vazio nas VSOL) e o padrão da OLT. */
export function listarTemplatesWan(
  oltPk: number,
): Promise<{ success: boolean; results: TemplateWanDto[]; padrao: number | null }> {
  return get('onu/templates', { olt_pk: oltPk })
}

/** Aplica o template de WAN na ONU (com ou sem cliente): routers/onu.py::alterar_template_onu. */
export function aplicarTemplateOnu(dados: {
  olt_pk: number
  onu_serial: string
  wan_tpl_pk: number
}): Promise<{ success: boolean; results: unknown }> {
  return post('onu/template', dados)
}

export function provisionarOnu(dados: {
  olt_pk: number
  slot_id: number
  port_id: number
  onu_serial: string
  onu_name: string
}): Promise<{ success: boolean; results: unknown }> {
  return post('onu/provisionar', dados)
}

export function associarClienteOnu(
  onuPk: number,
  dados: AssociarClienteOnuPayload,
): Promise<{ success: boolean; results: unknown }> {
  return post(`onu/${onuPk}/associar-cliente`, dados)
}

// ---------------------------------------------------------------------
// Suporte / Tickets: o chamado do cliente; as OS ficam na seção abaixo.
// ---------------------------------------------------------------------

export interface TicketDto {
  ticket_pk?: number
  ticket_protocol?: string
  ticket_title?: string
  ticket_desc?: string
  ticket_status?: number
  ticket_date_create?: string
  ticket_date_last?: string
  ticket_date_close?: string
  category_name?: string
  contract_number?: number
  // apidoc.brbyte.com/#post-/support_ctl/ticket/list
  client_pk?: number
  client_complete_name?: string
  address_pk?: number
}

export function detalheTicket(ticketPk: number): Promise<{ success: boolean; ticket: TicketDto }> {
  return get(`suporte/tickets/${ticketPk}`)
}

/** Chamados fechados no período (só o admin). */
export function listarSuportesFechados(filtro: {
  de: string
  ate: string
  busca?: string
  inicio?: number
}): Promise<{ results: TicketDto[]; total: number; mais: boolean }> {
  return get('suporte/fechados', filtro)
}

export interface OperacaoDto {
  op_pk?: number
  op_desc?: string
  op_file?: string
  op_date_create?: string
  op_type?: number
  op_code?: number
  op_client?: boolean
  // Quem escreveu (staff_* é quem executa a OS).
  user_username?: string
  user_name?: string
  // Eventos de etapa da OS: op_os_pk = op_pk da OS raiz; a etapa vale pelo evento mais recente de cada tipo.
  op_os_pk?: number
  op_date_answer?: string
  op_date_start?: string
  op_date_finish?: string
}

export function listarMensagensTicket(ticketPk: number): Promise<{ success: boolean; results: OperacaoDto[] }> {
  return get(`suporte/tickets/${ticketPk}/mensagens`)
}

export function criarMensagemTicket(ticketPk: number, opDesc: string): Promise<{ success: boolean; results: unknown }> {
  return post(`suporte/tickets/${ticketPk}/mensagens`, { op_desc: opDesc })
}

export async function enviarAnexoTicket(ticketPk: number, arquivo: File): Promise<{ success: boolean; results: unknown; arquivo?: string | null }> {
  const form = new FormData()
  form.append('file', arquivo)
  return postForm(`suporte/tickets/${ticketPk}/anexos`, form)
}

/** Exclui a mensagem e, se houver, o arquivo dela. */
export async function excluirMensagemTicket(ticketPk: number, opPk: number): Promise<{ success: boolean }> {
  return del(`suporte/tickets/${ticketPk}/mensagens/${opPk}`)
}

// ---------------------------------------------------------------------
// Ordem de Serviço: trabalho de campo do técnico (staff_username).
// ---------------------------------------------------------------------

export interface OrdemServicoDto {
  op_pk?: number
  // Etapa calculada pelo backend (só na lista em aberto).
  // finalizada: só nas OS de um chamado (a lista de abertas tira as finalizadas).
  etapa?: 'agendada' | 'respondida' | 'iniciada' | 'finalizada'
  op_os_pk?: number
  // Número legível da OS (não é op_pk nem ticket_protocol).
  op_number?: string
  ticket_pk?: number
  op_date_sched?: string
  op_date_create?: string
  op_date_answer?: string
  op_date_start?: string
  op_date_finish?: string
  op_date_close?: string
  op_date_cancel?: string
  op_status?: number
  op_priority?: number
  op_desc?: string
  op_obs?: string
  op_client_show?: boolean
  address_pk?: number
  user_pk?: number
  staff_pk?: number
  // Login do técnico que executa a OS ("Minhas OS" compara com o login no app).
  staff_username?: string
  task_pk?: number
  // Tipo de serviço definido pelo escritório (fora da doc).
  task_name?: string
  // CTO e porta gravadas na conexão da OS.
  dp_name?: string
  dp_pk?: number
  cpe_dp_port?: number
  cpe_username?: string
  // Cliente, contrato e endereço já vêm na OS.
  client_pk?: number
  client_complete_name?: string
  contract_pk?: number
  contract_number?: number
  // Conexão da OS: o contrato pode ter mais de uma.
  cpe_pk?: number
  ticket_protocol?: string
  address_identification?: string
  address?: string
  address_number?: string
  address_neighborhood?: string
  address_province?: string
  address_state?: string
  address_zipcode?: string
  address_completation?: string
  address_latitude?: string | number | null
  address_longitude?: string | number | null
}

export interface ListarOrdensServicoResponse {
  success: boolean
  results: OrdemServicoDto[]
  total: number
  // Total do Controllr antes dos filtros do backend (controla a paginação).
  total_controllr?: number
}

/** Todas as OS, em páginas de 200, até cobrir o total do Controllr. */
export function listarTodasOrdensServico(
  opcoes: { minhas?: boolean; abertas?: boolean },
): Promise<OrdemServicoDto[]> {
  return buscarTodasPaginas(async (start, limit) => {
    const resposta = await listarOrdensServico({ ...opcoes, start, limit })
    return { results: resposta.results, totalBruto: resposta.total_controllr }
  }, 200)
}

/** Todas as OS do cliente, mais novas primeiro (só admin; 403 para os demais). */
export function listarOsDoCliente(clientPk: number): Promise<{ success: boolean; results: OrdemServicoDto[]; mais: boolean }> {
  return get(`os/cliente/${clientPk}`)
}

export function listarOrdensServico(
  opcoes: { minhas?: boolean; abertas?: boolean; ticketPk?: number; start?: number; limit?: number },
): Promise<ListarOrdensServicoResponse> {
  return get<ListarOrdensServicoResponse>('os', {
    minhas: opcoes.minhas ?? true,
    abertas: opcoes.abertas ?? true,
    ticket_pk: opcoes.ticketPk,
    start: opcoes.start ?? 0,
    limit: opcoes.limit ?? 20,
  })
}

/** OS do dia (AAAA-MM-DD) e concluídas. */
export function resumoDoDia(data: string): Promise<{ success: boolean; total: number; concluidas: number }> {
  return get('os/resumo-dia', { data })
}

// Etapas do técnico: responder, iniciar e finalizar. Fechar é só do escritório.
export function responderOrdemServico(
  ticketPk: number,
  parametros: { opOsPk: number; opDesc?: string; feitoEm?: string },
): Promise<{ success: boolean; results: unknown }> {
  return post(`os/${ticketPk}/responder`, { op_os_pk: parametros.opOsPk, op_desc: parametros.opDesc, feito_em: parametros.feitoEm })
}

// onuSerial (iniciar e finalizar): o servidor lê o sinal no Controllr e registra na auditoria.
export function iniciarOrdemServico(
  ticketPk: number,
  parametros: { opOsPk: number; opDesc?: string; onuSerial?: string; feitoEm?: string },
): Promise<{ success: boolean; results: unknown }> {
  return post(`os/${ticketPk}/iniciar`, {
    feito_em: parametros.feitoEm,
    op_os_pk: parametros.opOsPk,
    op_desc: parametros.opDesc,
    onu_serial: parametros.onuSerial || undefined,
  })
}

export function finalizarOrdemServico(
  ticketPk: number,
  parametros: { opOsPk: number; opDesc?: string; onuSerial?: string; pendencias?: string[]; feitoEm?: string; registro?: unknown },
): Promise<{ success: boolean; results: unknown }> {
  return post(`os/${ticketPk}/finalizar`, {
    feito_em: parametros.feitoEm,
    registro: parametros.registro,
    op_os_pk: parametros.opOsPk,
    op_desc: parametros.opDesc,
    onu_serial: parametros.onuSerial || undefined,
    pendencias: parametros.pendencias?.length ? parametros.pendencias.slice(0, 10) : undefined,
  })
}

export interface SinalInicioOsDto {
  /** "AAAA-MM-DD HH:mm:ss", hora do servidor. */
  quando: string
  sinal_onu: number
  sinal_olt?: number | null
}

/** Sinal lido no Controllr quando a OS foi iniciada; null se não houve leitura. */
export function buscarSinalInicioOs(
  ticketPk: number,
  opOsPk: number,
): Promise<{ success: boolean; sinal: SinalInicioOsDto | null }> {
  return get(`os/${ticketPk}/sinal-inicio`, { op_os_pk: opOsPk })
}

// ---------------------------------------------------------------------
// Coletor de OLTs: histórico de sinal, quedas e PON. A leitura atual é a do Controllr.
// ---------------------------------------------------------------------

interface QuedaColetorDto {
  caiu_em: string | null
  hora_estimada: boolean
  motivo: string | null
  /** Códigos do Coletor: dgi = dying gasp; losi/lofi = sem sinal; omcc, ranging, queda = outros. */
  codigos?: string[]
  voltou_em: string | null
  duracao_s: number | null
}

interface PonColetorDto {
  porta: number | null
  total: number
  online: number
  caidas_15min: number
  // TX do SFP da PON (dBm), última leitura do Coletor.
  tx?: number | null
}

export interface HistoricoSinalDto {
  success: boolean
  olt: string | null
  historico_desde: string | null
  /** Causa da última queda lida na OLT (ex.: "OMCC problem"). */
  ultima_queda_causa?: string | null
  /** Última queda registrada pela OLT; `em` no horário da OLT, sem fuso. */
  ultima_queda?: { em: string | null; causa: string | null } | null
  /** Lido na OLT; horários no relógio da OLT, sem fuso. */
  identificacao?: {
    online: boolean
    last_down_cause: string | null
    last_down: string | null
    last_up: string | null
    last_dying_gasp: string | null
    online_seg: number | null
    distancia_m: number | null
    /** Entradas/saídas guardadas pela OLT (ZTE: 10), mais recente primeiro; hora da OLT. */
    historico_olt?: { entrou: string | null; saiu: string | null; causa: string | null }[]
  }
  /** [ISO UTC, dBm] */
  onu: [string, number][]
  olt_rx: [string, number][]
  quedas: QuedaColetorDto[]
  pon: PonColetorDto
}

export interface PortaLanDto {
  porta: number
  /** GE/FE (só C-DATA). */
  tipo: string | null
  velocidade_mbps: number | null
  duplex: string | null
  /** up, down ou disabled */
  link: string | null
}

export interface PortasLanDto {
  success: boolean
  portas_lan: PortaLanDto[] | null
  /** ISO UTC da leitura. */
  portas_lan_em: string | null
  /** false = ONU offline: veio a última leitura. */
  lida: boolean
}

/** Portas LAN pelo Coletor (um comando na OLT). */
export function lerPortasLan(sn: string): Promise<PortasLanDto> {
  return post(`onu/portas-lan/atualizar${querystring({ sn })}`)
}

/** null = sem o Coletor ou ONU que ele não conhece (204). */
export function buscarHistoricoSinal(sn: string, horas: number): Promise<HistoricoSinalDto | null> {
  return get<HistoricoSinalDto | null>('onu/historico', { sn, horas })
}

/** "Ler agora" do Coletor: lê só esta ONU na OLT (até ~90 s) e devolve o histórico. */
export function lerOnuNoColetor(sn: string, horas: number): Promise<HistoricoSinalDto> {
  return post(`onu/historico/atualizar${querystring({ sn, horas })}`)
}

// Desfazer exige op_desc.
export function desfazerRespostaOrdemServico(
  ticketPk: number,
  parametros: { opOsPk: number; opDesc: string },
): Promise<{ success: boolean; results: unknown }> {
  return post(`os/${ticketPk}/desfazer-resposta`, { op_os_pk: parametros.opOsPk, op_desc: parametros.opDesc })
}

export function desfazerInicioOrdemServico(
  ticketPk: number,
  parametros: { opOsPk: number; opDesc: string },
): Promise<{ success: boolean; results: unknown }> {
  return post(`os/${ticketPk}/desfazer-inicio`, { op_os_pk: parametros.opOsPk, op_desc: parametros.opDesc })
}

export function desfazerFinalizacaoOrdemServico(
  ticketPk: number,
  parametros: { opOsPk: number; opDesc: string },
): Promise<{ success: boolean; results: unknown }> {
  return post(`os/${ticketPk}/desfazer-finalizacao`, { op_os_pk: parametros.opOsPk, op_desc: parametros.opDesc })
}

// ---------------------------------------------------------------------
// Financeiro: faturas e pagamentos em observação. 403 = sem ACL.
// ---------------------------------------------------------------------

export interface FaturaDto {
  invoice_pk?: number
  contract_pk?: number
  contract_number?: number
  invoice_nosso_num?: string
  invoice_document_number?: string
  invoice_date_due?: string
  invoice_date_document?: string
  // Vazio = não paga.
  invoice_date_credit?: string
  invoice_amount_document?: number
  invoice_amount_paid?: number
  invoice_late?: boolean
  invoice_deleted?: boolean
  // Presentes quando há observação ativa.
  obs_pk?: number
  obs_date_end?: string
}

export interface ListarFaturasResponse {
  success: boolean
  results: FaturaDto[]
  total: number
}

export function listarFaturas(
  clientPk: number,
  opcoes: { start?: number; limit?: number } = {},
): Promise<ListarFaturasResponse> {
  return get<ListarFaturasResponse>('financeiro/faturas', {
    client_pk: clientPk,
    start: opcoes.start ?? 0,
    limit: opcoes.limit ?? 30,
  })
}

export interface CriarObservacaoPayload {
  client_pk: number
  contract_pk: number
  invoice_pk: number
  obs_text: string
  // Exatamente um dos dois ("Liberar Tipo").
  obs_release_date?: string
  obs_period_dias?: number
}

export function criarObservacaoFatura(payload: CriarObservacaoPayload): Promise<{ success: boolean; results: unknown }> {
  return post('financeiro/observacoes', payload)
}

// ---------------------------------------------------------------------
// Ferramentas
// ---------------------------------------------------------------------

export interface MeuIpResponse {
  success: boolean
  ip: string
  location?: {
    country?: string
    region?: string
    city?: string
    postalCode?: string
    timezone?: string
  }
  isp?: string
  as_info?: {
    asn?: number
    name?: string
    domain?: string
    type?: string
  }
}

// Geolocalização do IP (sem ip, o backend usa o da conexão). Chave só no servidor.
export function consultarMeuIp(ip?: string): Promise<MeuIpResponse> {
  return get<MeuIpResponse>('ferramentas/meu-ip', { ip })
}

// CEP pelo ViaCEP; campos vazios vêm null.
export interface CepResponse {
  success: boolean
  cep: string
  address: string | null
  address_neighborhood: string | null
  address_province: string | null
  address_state: string | null
  address_siafi: number | null
}

export function consultarCep(cep: string): Promise<CepResponse> {
  return get<CepResponse>(`ferramentas/cep/${encodeURIComponent(cep)}`)
}

// ---------------------------------------------------------------------
// Auditoria (usuários em AUDITORIA_USUARIOS)
// ---------------------------------------------------------------------

export interface EventoAuditoria {
  quando: string
  tecnico: string
  user_pk?: number | null
  ip: string
  acao: string
  alvo: Record<string, unknown>
  // Localização do técnico na ação (só ações de campo).
  local?: { lat: number; lng: number; precisao_m: number; idade_s: number } | null
  local_motivo?: string
  // Distância do técnico até o endereço do cliente (início/fim da OS).
  distancia_cliente_m?: number
  app?: string
  app_modo?: 'instalado' | 'navegador'
  aparelho?: string
}

export type CampoFiltroAuditoria = 'ticket_pk' | 'client_pk' | 'cliente' | 'serial' | 'pppoe' | 'cto'
export type ProblemaAuditoria = 'sem_local' | 'longe' | 'sinal_ruim' | 'offline'

export interface PerfilPermissao {
  id: string
  nome: string
  acoes: Record<AcaoPermissao, boolean>
  /** Perfil de quem entra no app pela primeira vez. */
  padrao: boolean
}

export interface TecnicoPermissao {
  usuario: string
  nome: string | null
  admin: boolean
  nunca_entrou: boolean
  /** null no admin. */
  perfil: string | null
  /** Ações diferentes do perfil, só deste técnico. */
  excecoes: Partial<Record<AcaoPermissao, boolean>>
  /** O que vale de fato (perfil + exceções; admin = tudo). */
  acoes: Record<AcaoPermissao, boolean>
}

interface AlteracaoPermissao {
  quando: string
  por: string
  texto: string
}

export interface EstadoPermissoes {
  acoes: { chave: AcaoPermissao; nome: string; grupo: string }[]
  perfis: PerfilPermissao[]
  usuarios: TecnicoPermissao[]
  historico: AlteracaoPermissao[]
}

export function lerPermissoes(): Promise<EstadoPermissoes> {
  return get<EstadoPermissoes>('permissoes')
}

export function incluirTecnico(usuario: string, perfil: string | null): Promise<EstadoPermissoes> {
  return post<EstadoPermissoes>('permissoes/tecnicos', { usuario, perfil })
}

export function trocarPerfilTecnico(usuario: string, perfil: string): Promise<EstadoPermissoes> {
  return put<EstadoPermissoes>('permissoes/tecnicos/perfil', { usuario, perfil })
}

/** ligado null = volta ao perfil. */
export function definirExcecao(usuario: string, acao: AcaoPermissao, ligado: boolean | null): Promise<EstadoPermissoes> {
  return put<EstadoPermissoes>('permissoes/tecnicos/excecao', { usuario, acao, ligado })
}

export function limparExcecoes(usuario: string): Promise<EstadoPermissoes> {
  return del<EstadoPermissoes>(`permissoes/tecnicos/${encodeURIComponent(usuario)}/excecoes`)
}

export function criarPerfil(nome: string, acoes: Record<AcaoPermissao, boolean>): Promise<EstadoPermissoes> {
  return post<EstadoPermissoes>('permissoes/perfis', { nome, acoes })
}

export function alterarPerfil(
  id: string,
  mudanca: { acao: AcaoPermissao; ligado: boolean } | { padrao: true },
): Promise<EstadoPermissoes> {
  return put<EstadoPermissoes>(`permissoes/perfis/${encodeURIComponent(id)}`, mudanca)
}

export function excluirPerfil(id: string): Promise<EstadoPermissoes> {
  return del<EstadoPermissoes>(`permissoes/perfis/${encodeURIComponent(id)}`)
}

export function acessoAuditoria(): Promise<{ permitido: boolean }> {
  return get<{ permitido: boolean }>('auditoria/acesso')
}

export function listarAuditoria(filtro: {
  tecnico?: string
  acao?: string
  de?: string
  ate?: string
  limite?: number
  // Cliente, PPPoE, serial ou número do chamado/OS.
  busca?: string
  // Toque num cartão: igualdade exata num campo.
  campo?: CampoFiltroAuditoria
  valor?: string
  problema?: ProblemaAuditoria
}): Promise<{ eventos: EventoAuditoria[]; mais: boolean }> {
  return get<{ eventos: EventoAuditoria[]; mais: boolean }>('auditoria', filtro)
}

// ---------------------------------------------------------------------
// Log do sistema Controllr (só admin)
// ---------------------------------------------------------------------

export interface EventoLogControllr {
  pk: number
  quando: string
  falha: boolean
  // Gravado pelo próprio Controllr (rotina), não por um clique no painel.
  sistema: boolean
  codigo: number
  acao: string
  url: string
  item: number | null
  ref: string | null
  usuario: string | null
  ip: string | null
  client_pk: number | null
  campos: { nome: string; valor: string }[]
}

export function listarLogControllr(filtro: {
  client_pk?: number
  de?: string
  ate?: string
  usuario?: string
  busca?: string
  area?: string
  origem?: string
  inicio?: number
}): Promise<{ eventos: EventoLogControllr[]; total: number; mais: boolean }> {
  return get('log-controllr', filtro)
}

// ---------------------------------------------------------------------
// Avisos de OS nova (Web Push)
// ---------------------------------------------------------------------

export function configAvisos(): Promise<{ disponivel: boolean; chave: string }> {
  return get<{ disponivel: boolean; chave: string }>('avisos/config')
}

// confirmar: envia um aviso de teste (só ao ligar).
export function inscreverAvisos(inscricao: PushSubscriptionJSON, confirmar = false): Promise<{ success: boolean }> {
  return post<{ success: boolean }>('avisos/inscricao', { endpoint: inscricao.endpoint, keys: inscricao.keys, confirmar })
}

export function removerAvisos(endpoint: string): Promise<{ success: boolean }> {
  return post<{ success: boolean }>('avisos/remover', { endpoint })
}

// ---------------------------------------------------------------------
// Firmwares (Ferramentas › Firmwares)
// ---------------------------------------------------------------------

export interface FirmwareItem {
  /** Relativo à raiz, com "/" (ex.: "Datacom/DM956/v3.4.0.bin"). */
  caminho: string
  pasta: boolean
  tamanho?: number
  /** Unix, segundos. */
  modificado?: number
  observacao?: string
}

export interface FirmwaresResponse {
  itens: FirmwareItem[]
  /** Enviar, criar pasta, renomear, mover e escrever a observação. */
  pode_enviar: boolean
  pode_excluir: boolean
  max_mb: number
}

export function listarFirmwares(): Promise<FirmwaresResponse> {
  return get<FirmwaresResponse>('firmwares')
}

/** Link direto: o navegador baixa com o cookie da sessão. */
export function linkBaixarFirmware(caminho: string): string {
  return `${API_BASE}/firmwares/baixar${querystring({ caminho })}`
}

export function criarPastaFirmware(pai: string, nome: string): Promise<{ caminho: string }> {
  return post('firmwares/pasta', { pai, nome })
}

export function renomearFirmware(caminho: string, nome: string): Promise<{ caminho: string }> {
  return post('firmwares/renomear', { caminho, nome })
}

export function moverFirmware(caminho: string, pasta: string): Promise<{ caminho: string }> {
  return post('firmwares/mover', { caminho, pasta })
}

export function salvarObservacaoFirmware(caminho: string, texto: string): Promise<{ observacao: string }> {
  return post('firmwares/observacao', { caminho, texto })
}

export function excluirFirmware(caminho: string): Promise<{ success: boolean }> {
  return post('firmwares/excluir', { caminho })
}

export function enviarFirmware(
  pasta: string,
  arquivo: File,
  aoProgresso: (fracao: number) => void,
  sinal?: AbortSignal,
): Promise<{ caminho: string; tamanho: number }> {
  return enviarArquivo(`firmwares/arquivo${querystring({ pasta, nome: arquivo.name })}`, arquivo, aoProgresso, sinal)
}

/** XHR em vez de fetch: o fetch não informa o progresso do envio. Corpo = arquivo cru. */
function enviarArquivo<T>(rota: string, arquivo: File, aoProgresso: (fracao: number) => void, sinal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', `${API_BASE}/${rota}`)
    xhr.withCredentials = true
    xhr.setRequestHeader('Content-Type', 'application/octet-stream')
    xhr.setRequestHeader('X-App', cabecalhoApp())
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) aoProgresso(e.loaded / e.total)
    }
    xhr.onload = () => {
      if (xhr.status === 401) {
        ouvinteSessaoExpirada?.()
        reject(new SessaoExpiradaError())
        return
      }
      let corpo: { detail?: string } = {}
      try {
        corpo = JSON.parse(xhr.responseText)
      } catch {
        // sem JSON: mensagem genérica abaixo
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(corpo as T)
      else
        reject(
          new ApiError(
            corpo.detail ??
              (STATUS_SERVIDOR_FORA.includes(xhr.status) ? 'Servidor em atualização. Tente novamente em alguns segundos.' : `Erro ${xhr.status} ao enviar.`),
            xhr.status,
          ),
        )
    }
    xhr.onerror = () => reject(new ApiError('Falha de conexão durante o envio. Verifique a internet e envie novamente.', 0))
    xhr.onabort = () => reject(new DOMException('Envio cancelado.', 'AbortError'))
    sinal?.addEventListener('abort', () => xhr.abort())
    xhr.send(arquivo)
  })
}

// ---------------------------------------------------------------------
// Backup (Ferramentas › Admin › Backup), só admin
// ---------------------------------------------------------------------

export interface EstadoBackup {
  senha_definida: boolean
  senha_minima: number
  max_mb: number
  /** Tamanho da cópia feita antes da última importação. */
  copia_anterior: number | null
  /** Envio anterior ao MEGA (deploy/backup-mega.sh). */
  diario: { quando: string; tamanho: number } | null
  envio: EstadoEnvio | { falha: string }
  /** Último arquivo gerado pela tela. */
  download: { quando: string; usuario: string } | null
  importacao: { quando: string; usuario: string; criado_em: string } | null
}

/** Situação do backup diário num destino ("servidor", "mega", "mega-2", "drive", "ftp"...). */
export interface SituacaoEnvio {
  agendado?: string
  tentativas?: number
  quando?: string
  erro?: string
  aviso?: string
  copias?: number
  free?: number
}

export interface EstadoEnvio {
  ajustes: Record<string, { hora: number; manter?: number }>
  /** Destino → e-mail ou usuário da conta. */
  contas: Record<string, string>
  pedido: boolean
  andamento: boolean
  destinos: Record<string, SituacaoEnvio>
  bytes: number | null
}

export type TipoDestino = 'mega' | 'drive' | 'ftp'

export type ContaDestino = { destino?: string } & (
  | { tipo: 'mega'; email: string; senha: string }
  | { tipo: 'drive'; cliente: string; segredo: string }
  | { tipo: 'ftp'; servidor: string; porta: number; usuario: string; senha: string; seguro: boolean }
)

/** Drive: código que a pessoa digita no Google. */
export interface CodigoDrive {
  codigo: string
  endereco: string
  intervalo: number
}

export const fazerBackupAgora = () => post<{ success: boolean }>('backup/envio/agora')
export const ajustarDestino = (destino: string, hora: number, manter: number | undefined, senhaUsuario: string) =>
  put<{ success: boolean }>('backup/envio/ajustes', { destino, hora, manter, senha_usuario: senhaUsuario })
export const conectarDestino = (conta: ContaDestino, senhaUsuario: string) =>
  post<{ destino: string } | CodigoDrive>('backup/envio/conta', { ...conta, senha_usuario: senhaUsuario })
export const concluirDrive = () => post<{ conectado: boolean; destino?: string }>('backup/envio/drive')
export const testarDestino = (destino: string) => get<{ copias: number }>('backup/envio/testar', { destino })
export const desconectarDestino = (destino: string, senhaUsuario: string) =>
  post<{ success: boolean }>('backup/envio/desconectar', { destino, senha_usuario: senhaUsuario })

export interface BackupGerado {
  token: string
  nome: string
  tamanho: number
}

export interface ResumoBackup {
  versao: string
  criado_em: string
  tecnicos: number
  fotos: number
  projeto: boolean
  meses_auditoria: number
}

export function lerBackup(): Promise<EstadoBackup> {
  return get<EstadoBackup>('backup')
}

export function definirSenhaBackup(senha: string, senhaUsuario: string): Promise<{ success: boolean }> {
  return put('backup/senha', { senha, senha_usuario: senhaUsuario })
}

export function gerarBackup(senhaUsuario: string, anterior: boolean): Promise<BackupGerado> {
  return post('backup/gerar', { senha_usuario: senhaUsuario, anterior })
}

export function linkBaixarBackup(token: string): string {
  return `${API_BASE}/backup/baixar${querystring({ token })}`
}

export function enviarBackup(arquivo: File, aoProgresso: (fracao: number) => void, sinal?: AbortSignal): Promise<{ tamanho: number }> {
  return enviarArquivo('backup/arquivo', arquivo, aoProgresso, sinal)
}

export function descartarBackup(): Promise<{ success: boolean }> {
  return del('backup/arquivo')
}

export function conferirBackup(senha: string): Promise<ResumoBackup> {
  return post('backup/conferir', { senha })
}

export function importarBackup(senhaUsuario: string): Promise<{ reiniciando: boolean }> {
  return post('backup/importar', { senha_usuario: senhaUsuario })
}

export async function servidorRespondendo(): Promise<boolean> {
  try {
    return (await fetch(`${API_BASE}/health`, { cache: 'no-store', signal: AbortSignal.timeout(3000) })).ok
  } catch {
    return false
  }
}
