// Suporte de acesso (troca de senha é feita no Controllr pelo escritório).
const WHATSAPP_SUPORTE = '5582981414870'

export function linkSuporte(motivo: 'senha' | 'acesso', usuario: string): string {
  const quem = usuario.trim() ? ` (usuário: ${usuario.trim()})` : ''
  const texto =
    motivo === 'senha'
      ? `Olá! Esqueci minha senha do app do técnico${quem}.`
      : `Olá! Estou com problema para acessar o app do técnico${quem}.`
  return `https://wa.me/${WHATSAPP_SUPORTE}?text=${encodeURIComponent(texto)}`
}
