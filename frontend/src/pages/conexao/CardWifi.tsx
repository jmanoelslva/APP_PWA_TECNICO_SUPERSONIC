import { useEffect, useState } from 'react'
import { FaWhatsapp } from 'react-icons/fa'
import { LuEye, LuEyeOff, LuQrCode, LuSave } from 'react-icons/lu'
import { ApiError, atualizarWifiCpe, buscarNomeWifiCpe, type CpeDto } from '../../api/client'
import ModalQrWifi from '../../components/ModalQrWifi'
import { useToast } from '../../components/Toast/useToast'
import { OPCOES_CRIPTOGRAFIA_WIFI } from '../../utils/formatacao'
import { mensagemWifi } from '../../utils/wifiQr'
import CartaoConexao from './CartaoConexao'

/** Wi-Fi do roteador: nome da rede (guardado no app), criptografia (0 Nenhum, 1 WEP, 2 WPA, 3 EAP) e senha,
 *  com QR Code e envio pelo WhatsApp. Nenhum = sem senha. */
export default function CardWifi({
  cpe,
  onAtualizado,
}: {
  cpe: CpeDto
  onAtualizado: (parcial: Partial<CpeDto>) => void
}) {
  const { toast } = useToast()
  // Sem valor, assume Nenhum.
  const [wifiTipo, setWifiTipo] = useState(cpe.wifi_encryption_type != null ? String(cpe.wifi_encryption_type) : '0')
  const [wifiSenha, setWifiSenha] = useState(cpe.wifi_encryption_password ?? '')
  const [mostrarSenha, setMostrarSenha] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [nomeRede, setNomeRede] = useState('')
  // Nome salvo: o QR e o WhatsApp usam o que está gravado, não o que está sendo digitado.
  const [nomeSalvo, setNomeSalvo] = useState('')
  const [qrAberto, setQrAberto] = useState(false)
  const semCriptografia = wifiTipo === '0'
  const senhaSalva = semCriptografia ? '' : (cpe.wifi_encryption_password ?? '')

  useEffect(() => {
    if (!cpe.pk) return
    let ativo = true
    buscarNomeWifiCpe(cpe.pk)
      .then((r) => {
        if (!ativo) return
        setNomeRede(r.nome_rede ?? '')
        setNomeSalvo(r.nome_rede ?? '')
      })
      .catch(() => {})
    return () => {
      ativo = false
    }
  }, [cpe.pk])

  async function salvar() {
    if (!cpe.pk) return
    setSalvando(true)
    try {
      const senhaParaEnviar = semCriptografia ? '' : wifiSenha
      const tipo = wifiTipo.trim() ? Number(wifiTipo.trim()) : undefined
      await atualizarWifiCpe(cpe.pk, {
        wifi_encryption_type: tipo,
        wifi_encryption_password: senhaParaEnviar,
        nome_rede: nomeRede.trim(),
      })
      setNomeSalvo(nomeRede.trim())
      setWifiSenha(senhaParaEnviar)
      onAtualizado({ wifi_encryption_type: tipo, wifi_encryption_password: senhaParaEnviar })
      toast('Wi-Fi do CPE atualizado.', 'sucesso')
    } catch (excecao) {
      toast(excecao instanceof ApiError ? excecao.message : 'Não foi possível atualizar o Wi-Fi.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <CartaoConexao titulo="Wi-Fi do roteador">
      <div className="conexao-campo">
        <label htmlFor="wifi-nome-rede">Nome da rede (SSID)</label>
        <input
          id="wifi-nome-rede"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="conexao-input"
          maxLength={32}
          value={nomeRede}
          onChange={(e) => setNomeRede(e.target.value)}
          placeholder="ex.: CASA_MARIA_5G"
        />
        <small className="conexao-dica">Guardado no app técnico, por conexão. O Controllr não tem esse campo.</small>
      </div>
      <div className="conexao-campo">
        <span>Tipo de criptografia</span>
        <select
          className="conexao-input"
          value={wifiTipo}
          onChange={(e) => {
            setWifiTipo(e.target.value)
            if (e.target.value === '0') setWifiSenha('')
          }}
        >
          {OPCOES_CRIPTOGRAFIA_WIFI.map((opcao) => (
            <option key={opcao.valor} value={opcao.valor}>
              {opcao.rotulo}
            </option>
          ))}
        </select>
      </div>
      <div className="conexao-campo">
        <span>Senha do Wi-Fi</span>
        <div className="conexao-campo-valor">
          <input
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="conexao-input"
            type={mostrarSenha ? 'text' : 'password'}
            value={semCriptografia ? '' : wifiSenha}
            onChange={(e) => setWifiSenha(e.target.value)}
            disabled={semCriptografia}
            placeholder={semCriptografia ? 'Sem criptografia — sem senha' : 'Não informado'}
          />
          <button
            onClick={() => setMostrarSenha((v) => !v)}
            disabled={semCriptografia}
            aria-label={mostrarSenha ? 'Ocultar senha do Wi-Fi' : 'Mostrar senha do Wi-Fi'}
          >
            {mostrarSenha ? <LuEyeOff size={16} /> : <LuEye size={16} />}
          </button>
        </div>
      </div>
      <button aria-busy={salvando}
        className="botao botao-secundario botao-pequeno botao-largo"
        onClick={salvar}
        disabled={salvando}
      >
        <LuSave size={16} /> {salvando ? 'Salvando…' : 'Salvar Wi-Fi'}
      </button>
      {/* Para o cliente: conectar pela câmera ou receber os dados no WhatsApp (com o que está salvo). */}
      {nomeSalvo && (
        <div className="acoes-cartao">
          <button type="button" className="botao botao-secundario acao-rede" onClick={() => setQrAberto(true)}>
            <LuQrCode size={20} /> QR Code
          </button>
          <a
            className="botao botao-secundario acao-contato"
            href={`https://wa.me/?text=${encodeURIComponent(mensagemWifi(nomeSalvo, senhaSalva))}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <FaWhatsapp size={20} /> Enviar
          </a>
        </div>
      )}
      <ModalQrWifi aberto={qrAberto} rede={nomeSalvo} senha={senhaSalva} onFechar={() => setQrAberto(false)} />
    </CartaoConexao>
  )
}
