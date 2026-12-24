import type { OperacaoDto } from '../api/client'

const EXTENSOES_IMAGEM = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.heic', '.heif']
const EXTENSOES_VIDEO = ['.mp4', '.mov', '.3gp', '.avi', '.mkv', '.webm']

export function ehImagem(nome: string | null): boolean {
  return !!nome && EXTENSOES_IMAGEM.some((ext) => nome.toLowerCase().endsWith(ext))
}

export function ehVideo(nome: string | null): boolean {
  return !!nome && EXTENSOES_VIDEO.some((ext) => nome.toLowerCase().endsWith(ext))
}

export interface AnexoDoChamado {
  pk: number
  nome: string
  /** "AAAA-MM-DD HH:mm:ss". */
  quando?: string
  /** Usuário que enviou; null quando foi o cliente. */
  login: string | null
  /** Só op_type 0 (mensagem/anexo) pode ser excluído. */
  excluivel: boolean
}

/** Arquivos das mensagens do chamado, mais novos primeiro. */
export function anexosDoChamado(eventos: OperacaoDto[]): AnexoDoChamado[] {
  return eventos
    .flatMap((e) =>
      e.op_pk != null && e.op_file?.trim()
        ? [{
            pk: e.op_pk,
            nome: e.op_file.trim(),
            quando: e.op_date_create,
            login: e.op_client ? null : (e.user_username?.trim().toLowerCase() ?? null),
            excluivel: e.op_type === 0,
          }]
        : [],
    )
    .sort((a, b) => b.pk - a.pk)
}

/** Foto ou vídeo anexado depois do início (visita antiga do mesmo chamado não conta). */
export function temFotoDoAtendimento(anexos: AnexoDoChamado[], inicio?: string): boolean {
  return anexos.some(
    (a) => (ehImagem(a.nome) || ehVideo(a.nome)) && (!inicio || !a.quando || a.quando.slice(0, 16) >= inicio.slice(0, 16)),
  )
}
