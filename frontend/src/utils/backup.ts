import type { ResumoBackup } from '../api/client'
import { formatarDataHora } from './formatacao'

/** Dias inteiros desde o último envio ("AAAA-MM-DD HH:MM:SS"); null = nunca. */
export function diasSemBackup(quando: string | undefined, agora = new Date()): number | null {
  if (!quando) return null
  const data = new Date(quando.replace(' ', 'T'))
  return Number.isNaN(data.getTime()) ? null : Math.max(0, Math.floor((agora.getTime() - data.getTime()) / 86_400_000))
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
