import type { EstadoEnvio, ResumoBackup } from '../api/client'
import { formatarDataHora } from './formatacao'

const NOMES: Record<string, string> = { servidor: 'Neste servidor', mega: 'MEGA', drive: 'Google Drive', ftp: 'Servidor FTP' }
const TENTATIVAS = 4

/** "mega-2" → "MEGA 2". */
export function nomeDestino(destino: string): string {
  const [tipo, numero] = destino.split('-')
  return `${NOMES[tipo] ?? tipo}${numero ? ` ${numero}` : ''}`
}

/** O serviço confere de hora em hora, aos 40 minutos. */
export const horaEnvio = (hora: number) => `${String(hora).padStart(2, '0')}:40`

const diaDe = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const maisDias = (d: Date, dias: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + dias)

export function proximoEnvio(e: EstadoEnvio, destino: string, agora = new Date()): string {
  const s = e.destinos[destino] ?? {}
  const hora = e.ajustes[destino]?.hora ?? 0
  const feito = s.agendado === diaDe(agora) && !(s.erro && (s.tentativas ?? 0) < TENTATIVAS)
  if (feito) return `Amanhã, às ${horaEnvio(hora)}`
  return agora.getHours() < hora ? `Hoje, às ${horaEnvio(hora)}` : 'Em até 1 hora'
}

/** Texto da linha do destino; alerta quando falhou, tem aviso ou está atrasado. */
export function situacaoDestino(e: EstadoEnvio, destino: string, agora = new Date()): { texto: string; alerta: boolean } {
  const s = e.destinos[destino] ?? {}
  if (s.erro || s.aviso) return { texto: (s.erro ?? s.aviso)!, alerta: true }
  if (!s.quando) return { texto: `Primeira cópia: ${proximoEnvio(e, destino, agora).toLowerCase()}`, alerta: false }
  const copias = s.copias ? `, ${s.copias} ${s.copias === 1 ? 'cópia' : 'cópias'}` : ''
  return { texto: `Último: ${formatarDataHora(s.quando)}${copias}`, alerta: s.quando.slice(0, 10) < diaDe(maisDias(agora, -1)) }
}

export function resumoEnvio(e: EstadoEnvio, agora = new Date()): { texto: string; alerta: boolean } {
  const contas = Object.keys(e.contas)
  const ruins = ['servidor', ...contas].filter((d) => situacaoDestino(e, d, agora).alerta).length
  if (ruins) return { texto: ruins === 1 ? '1 destino precisa de atenção.' : `${ruins} destinos precisam de atenção.`, alerta: true }
  if (!contas.length) return { texto: 'Só neste servidor. Conecte um destino para guardar uma cópia fora dele.', alerta: false }
  return { texto: `Próximo: ${proximoEnvio(e, 'servidor', agora).toLowerCase()}. Também em ${contas.map(nomeDestino).join(', ')}.`, alerta: false }
}

export function erroNovaSenha(senha: string, repetida: string, usuario: string, minima: number): string | null {
  if (senha.length < minima) return `Use uma senha de backup com pelo menos ${minima} caracteres.`
  if (senha !== repetida) return 'As senhas de backup não são iguais.'
  if (!usuario) return 'Informe a sua senha do Controllr.'
  return null
}

export function itensDoResumo(r: ResumoBackup): { rotulo: string; valor: string }[] {
  return [
    { rotulo: 'Gerado em', valor: formatarDataHora(r.criado_em) },
    { rotulo: 'Versão do app', valor: r.versao },
    { rotulo: 'Técnicos', valor: String(r.tecnicos) },
    { rotulo: 'Fotos', valor: String(r.fotos) },
    { rotulo: 'Projeto da rede', valor: r.projeto ? 'Incluído' : 'Não incluído' },
    { rotulo: 'Auditoria', valor: r.meses_auditoria === 1 ? '1 mês' : `${r.meses_auditoria} meses` },
  ]
}
