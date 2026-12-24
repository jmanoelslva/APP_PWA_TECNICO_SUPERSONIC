/** Registros de campo do app (backend/app/routers/campo_os.py e campo_rede.py). */

import { del, get, post, postForm, put, type EquipamentoContratoDto } from './client'

type Ok = { success: boolean }

// ------------------------------------------------------------------ OS

export interface Vizinho {
  cpe_pk: number
  cliente: string | null
  porta: number | null
  online: boolean
  rx: number | null
}

export const buscarVizinhos = (cpePk: number) =>
  get<{ dp_pk: number | null; cto: string | null; results: Vizinho[] }>('campo/vizinhos', { cpe_pk: cpePk })

export interface OsAnterior {
  op_pk: number
  ticket_pk: number
  servico: string | null
  quando: string
  tecnico: string | null
  causa: string | null
  solucao: string | null
  texto: string | null
  sinal_onu: number | null
}

export const buscarOsAnteriores = (ticketPk: number, osPk: number) =>
  get<{ results: OsAnterior[]; em_60_dias: number }>(`campo/os/${ticketPk}/anteriores`, { op_os_pk: osPk })

export interface ItemMaterial {
  nome: string
  quantidade: number
  unidade: string
  codigo?: string | null
  // Produto do estoque do técnico; ausente = item digitado.
  product_pk?: number | null
}

export interface RegistroOs {
  causa: string | null
  solucao: string | null
  material: ItemMaterial[]
  // Passo do roteiro feito à mão ou com foto → hora e, na foto, a mensagem do chamado com o anexo.
  roteiro: Record<string, { em: string; anexo?: number | null }>
  conferencia: Record<string, { ok: boolean; detalhe?: string | null }>
}

export const lerRegistroOs = (ticketPk: number, osPk: number) =>
  get<{ registro: RegistroOs }>(`campo/os/${ticketPk}/registro`, { op_os_pk: osPk })

export const equipamentosDaOs = (ticketPk: number, osPk: number) =>
  get<{ results: EquipamentoContratoDto[] }>(`campo/os/${ticketPk}/equipamentos`, { op_os_pk: osPk })

export const salvarRegistroOs = (ticketPk: number, osPk: number, registro: Partial<RegistroOs>) =>
  put<Ok>(`campo/os/${ticketPk}/registro`, { op_os_pk: osPk, ...registro })

export interface TecnicoApoio {
  usuario: string
  nome: string
  atendendo_desde: string | null
  proxima: string | null
  avisos: boolean
}

export const tecnicosParaApoio = () => get<{ results: TecnicoApoio[]; escritorio: boolean }>('campo/apoio/tecnicos')

export const pedirApoio = (pedido: {
  para: string[]
  escritorio: boolean
  motivo: string
  mensagem: string
  ticket_pk: number
  op_os_pk: number
}) => post<{ enviados: number }>('campo/apoio', pedido)

export interface PedidoApoioDto {
  id: number
  de: string
  criado_em: string
  motivo: string
  mensagem: string
  ticket_pk: number | null
  op_pk: number | null
  cliente: string | null
  cto: string | null
  lat: number | null
  lng: number | null
}

export const lerApoio = (id: string) => get<{ apoio: PedidoApoioDto }>(`campo/apoio/${encodeURIComponent(id)}`)

// ------------------------------------------------------------------ rompimentos e fotos

export interface FotoCampo {
  id: number
  tipo: string
  tecnico: string
  criado_em: string
}

export const linkFoto = (id: number) => `/api/campo/fotos/${id}`

export function enviarFotoCampo(alvo: string, tipo: string, arquivo: File, nome = '') {
  const form = new FormData()
  form.append('alvo', alvo)
  form.append('tipo', tipo)
  form.append('nome', nome)
  form.append('file', arquivo)
  return postForm<{ id: number }>('campo/fotos', form)
}

export const excluirFotoCampo = (id: number) => del<Ok>(`campo/fotos/${id}`)

export interface RompimentoResumo {
  id: number
  criado_em: string
  tecnico: string
  cabo: string
  lat: number
  lng: number
  texto: string
  perto: string | null
  perto_m: number | null
  causa: string | null
  equipe_em: string | null
  concluido_em: string | null
}

export interface RompimentoDto extends RompimentoResumo {
  texto_faixa: string
  faixa: [number, number][][]
  concluido_por: string | null
}

export interface CaboRepetido {
  cabo: string
  vezes: number
  causa: string | null
  vezes_causa: number
}

export const listarRompimentos = () => get<{ results: RompimentoResumo[]; repetidos: CaboRepetido[]; meses: number }>('campo/rompimentos')

export const lerRompimento = (id: string) =>
  get<{ rompimento: RompimentoDto; fotos: FotoCampo[] }>(`campo/rompimentos/${encodeURIComponent(id)}`)

export const registrarRompimento = (dados: {
  cabo: string
  lat: number
  lng: number
  texto: string
  texto_faixa: string
  perto: string
  perto_m: number
  faixa: [number, number][][]
}) => post<{ id: number }>('campo/rompimentos', dados)

export const alterarRompimento = (id: number, dados: { causa?: string; equipe_no_local?: boolean }) =>
  put<Ok>(`campo/rompimentos/${id}`, dados)

export const concluirRompimento = (id: number) => post<Ok>(`campo/rompimentos/${id}/concluir`)
export const excluirRompimento = (id: number) => del<Ok>(`campo/rompimentos/${id}`)

// ------------------------------------------------------------------ ficha e potência por porta

export interface EventoFicha {
  tipo: 'servico' | 'foto' | 'potencia' | 'rompimento'
  id?: number
  texto: string
  tecnico: string
  em: string
}

export interface FichaDto {
  nota: { texto: string; tecnico: string; em: string } | null
  fotos: FotoCampo[]
  historico: EventoFicha[]
}

export const lerFicha = (alvo: string, nome: string) => get<FichaDto>('campo/ficha', { alvo, nome })
export const salvarNotaFicha = (alvo: string, nome: string, texto: string) => put<Ok>('campo/ficha', { alvo, nome, texto })
export const registrarServicoFicha = (alvo: string, nome: string, texto: string) => post<Ok>('campo/ficha/servico', { alvo, nome, texto })

export interface MedidaPorta {
  porta: number
  dbm: number
  tecnico: string
  em: string
}

export const lerPotenciaPortas = (dpPk: number) => get<{ results: MedidaPorta[] }>(`campo/cto/${dpPk}/portas`)
export const gravarPotenciaPorta = (dpPk: number, nome: string, porta: number, dbm: number) =>
  post<Ok>(`campo/cto/${dpPk}/portas`, { nome, porta, dbm })

// ------------------------------------------------------------------ gestão

export type PeriodoDias = '7' | '30' | '90'

interface Tendencia {
  dp_pk: number
  nome: string
  de: number
  para: number
  db: number
  pontos: number[]
}

export type CtoPiorando = Tendencia & { piores: number; total: number }
export type ClientePiorando = Tendencia & { cpe_pk: number; cliente: string | null; porta: number | null }

export const lerSinalPiorando = (dias: PeriodoDias) =>
  get<{ ctos: CtoPiorando[]; clientes: ClientePiorando[]; desde: string | null }>('campo/sinal', { dias })

export interface PreventivaSugerida {
  grupo: string
  alvo: string
  nome: string
  detalhe: string
}

export interface PreventivaDto {
  id: number
  alvo: string
  nome: string
  motivo: string
  detalhe: string
  tecnico: string
  minha: boolean
  data: string
  feita_em: string | null
  feita_por: string | null
  resultado: string | null
}

export const listarPreventivas = () =>
  get<{ sugeridas: PreventivaSugerida[]; agendadas: PreventivaDto[]; feitas: PreventivaDto[] }>('campo/preventivas')

export interface ClienteDaCto {
  cpe_pk: number
  cliente: string | null
  porta: number | null
  de: number | null
  para: number | null
  db: number | null
  quedas: number | null
  afetado: boolean
}

export interface DetalhePreventiva {
  nome: string
  detalhe: string
  agendada: PreventivaDto | null
  clientes: ClienteDaCto[]
  falta: string[]
  visita: { texto: string; tecnico: string; em: string } | null
  rompimentos: { id: number; texto: string; causa: string | null; criado_em: string }[]
}

export const lerPreventiva = (alvo: string, motivo: string) => get<DetalhePreventiva>('campo/preventivas/detalhe', { alvo, motivo })
export const tecnicosPreventiva = () => get<{ results: { usuario: string; nome: string }[] }>('campo/preventivas/tecnicos')
export const agendarPreventiva = (dados: { alvo: string; nome: string; motivo: string; detalhe: string; tecnico: string; data: string }) =>
  post<{ id: number }>('campo/preventivas', dados)
export const concluirPreventiva = (id: number, resultado: string) => post<Ok>(`campo/preventivas/${id}/feita`, { resultado })
export const cancelarPreventiva = (id: number) => del<Ok>(`campo/preventivas/${id}`)

export interface ResumoIndicadores {
  finalizadas: number
  tempo_medio_s: number | null
  voltaram: number
  rompimentos: number
  reparo_medio_s: number | null
}

export interface IndicadoresDto {
  de: string
  ate: string
  atual: ResumoIndicadores
  anterior: ResumoIndicadores
  causas: { nome: string; total: number }[]
  sem_causa: number
  ctos: { nome: string; total: number; piorando: boolean; reincidentes: number }[]
}

export const lerIndicadores = (dias: PeriodoDias) => get<IndicadoresDto>('campo/indicadores', { dias })
