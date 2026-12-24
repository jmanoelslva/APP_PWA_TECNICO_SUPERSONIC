import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useVoltarParaOs } from '../../hooks/useVoltarParaOs'
import { LuLocateFixed, LuMapPin, LuSave, LuX } from 'react-icons/lu'
import { ApiError, atualizarDetalhesCpe, type CpeDto, type DpDto } from '../../api/client'
import { GrupoBusca, ListaBusca } from '../../components/GruposBusca'
import { CORES } from '../../utils/cores'
import { linhaCto } from '../../utils/linhasBusca'
import { useToast } from '../../components/Toast/useToast'
import {
  distanciaMetros,
  formatarDistancia,
  MARGEM_COORDENADA_CTO_M,
  obterMelhorLocalizacao,
  PRECISAO_MAXIMA_ACEITAVEL_M,
  useLocalizacaoAoVivo,
} from './localizacao'

import PortasCto from './PortasCto'

// Leaflet só é baixado quando o bloco CTO aparece.
const MapaCto = lazy(() => import('./MapaCto'))

function coordenadaTexto(lat?: string, lng?: string): { lat: number; lng: number } | null {
  const la = Number(lat)
  const ln = Number(lng)
  return lat && lng && Number.isFinite(la) && Number.isFinite(ln) && (la || ln) ? { lat: la, lng: ln } : null
}

/** CTO e porta da conexão (dp_pk, cpe_dp_port), escolhidas da lista de /dp/lista. */
export default function CardCto({
  cpe,
  dps,
  onAtualizado,
}: {
  cpe: CpeDto
  dps: DpDto[]
  onAtualizado: (parcial: Partial<CpeDto>) => void
}) {
  const { toast } = useToast()
  // dpBusca é o texto do combobox; dpPk só muda ao escolher.
  const [dpPk, setDpPk] = useState(cpe.dp_pk ? String(cpe.dp_pk) : '')
  const [dpBusca, setDpBusca] = useState(cpe.dp_name ?? '')
  const [dpListaAberta, setDpListaAberta] = useState(false)
  // Só o X da CTO tira a CTO; buscar sem escolher não muda nada.
  const [retirarCto, setRetirarCto] = useState(false)
  // Porta 0 no Controllr = sem porta: mostra o campo vazio.
  const [dpPorta, setDpPorta] = useState(cpe.dp_port ? String(cpe.dp_port) : '')

  // ?dp=&porta= (do Mapa de CTOs) preenche o formulário; o técnico salva.
  const [params] = useSearchParams()
  const voltarParaOs = useVoltarParaOs()
  const dpDaUrl = params.get('dp')
  const portaDaUrl = params.get('porta')
  const aplicouDaUrl = useRef(false)
  useEffect(() => {
    if (aplicouDaUrl.current || !dpDaUrl || dps.length === 0) return
    const sugerida = dps.find((dp) => String(dp.pk) === dpDaUrl)
    if (!sugerida) return
    aplicouDaUrl.current = true
    setDpPk(String(sugerida.pk))
    setDpBusca(sugerida.name)
    if (portaDaUrl && /^\d+$/.test(portaDaUrl)) setDpPorta(portaDaUrl)
    toast(`${sugerida.name}${portaDaUrl ? `, porta ${portaDaUrl},` : ''} escolhida no mapa. Confira e toque em Salvar CTO.`, 'info')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dpDaUrl, portaDaUrl, dps])
  const [salvando, setSalvando] = useState(false)
  // Leitura do botão "Usar minha localização": ordena por distância; só escolhe sozinho sem ambiguidade.
  const [minhaLocalizacao, setMinhaLocalizacao] = useState<{ lat: number; lng: number } | null>(null)
  const [precisaoLocalizacaoM, setPrecisaoLocalizacaoM] = useState<number | null>(null)
  const [localizando, setLocalizando] = useState(false)
  // GPS ao vivo para o mapa e as distâncias; a sugestão fica no botão.
  const aoVivo = useLocalizacaoAoVivo()
  const posicaoTecnico = aoVivo ?? minhaLocalizacao
  const precisaoTecnicoM = aoVivo?.precisaoM ?? precisaoLocalizacaoM
  // Centraliza só na primeira leitura.
  const [primeiraPosicao, setPrimeiraPosicao] = useState<{ lat: number; lng: number } | null>(null)
  if (aoVivo && !primeiraPosicao) setPrimeiraPosicao({ lat: aoVivo.lat, lng: aoVivo.lng })

  // Centro: CTO escolhida, senão o técnico, senão o endereço.
  const dpSelecionada = dps.find((dp) => String(dp.pk) === dpPk) ?? null
  const cliente = coordenadaTexto(cpe.address_latitude, cpe.address_longitude)
  const centroMapa =
    dpSelecionada?.lat != null && dpSelecionada.lng != null
      ? { lat: dpSelecionada.lat, lng: dpSelecionada.lng }
      : (minhaLocalizacao ?? cliente ?? primeiraPosicao)
  // Traçado do endereço até a CTO escolhida, com a porta.
  const ligacoes =
    cliente && dpSelecionada?.lat != null && dpSelecionada.lng != null
      ? [
          {
            lat: dpSelecionada.lat,
            lng: dpSelecionada.lng,
            rotulo: `${dpSelecionada.name}${dpPorta.trim() ? ` · porta ${dpPorta.trim()}` : ''}`,
          },
        ]
      : []

  const dpsFiltradas = (
    dpBusca.trim() ? dps.filter((dp) => dp.name.toLowerCase().includes(dpBusca.trim().toLowerCase())) : dps
  )
    .map((dp) => ({
      ...dp,
      distanciaM:
        posicaoTecnico && dp.lat != null && dp.lng != null
          ? distanciaMetros(posicaoTecnico.lat, posicaoTecnico.lng, dp.lat, dp.lng)
          : null,
    }))
    .sort((a, b) => {
      if (a.distanciaM == null && b.distanciaM == null) return 0
      if (a.distanciaM == null) return 1
      if (b.distanciaM == null) return -1
      return a.distanciaM - b.distanciaM
    })

  async function usarLocalizacaoAtual() {
    if (!navigator.geolocation) {
      toast('Este dispositivo/navegador não oferece localização.')
      return
    }
    setLocalizando(true)
    try {
      const posicao = await obterMelhorLocalizacao()
      const minhaLat = posicao.coords.latitude
      const minhaLng = posicao.coords.longitude
      const precisaoM = posicao.coords.accuracy
      setMinhaLocalizacao({ lat: minhaLat, lng: minhaLng })
      setPrecisaoLocalizacaoM(precisaoM)

      const comCoordenada = dps
        .filter((dp): dp is DpDto & { lat: number; lng: number } => dp.lat != null && dp.lng != null)
        .map((dp) => ({ dp, distanciaM: distanciaMetros(minhaLat, minhaLng, dp.lat, dp.lng) }))
        .sort((a, b) => a.distanciaM - b.distanciaM)

      const maisProxima = comCoordenada[0]
      const segundaMaisProxima = comCoordenada[1]
      const precisaoRuim = precisaoM > PRECISAO_MAXIMA_ACEITAVEL_M
      // Escolhe sozinho só se a mais próxima está dentro do erro do GPS e o círculo não alcança a segunda.
      const semAmbiguidade =
        !precisaoRuim &&
        !!maisProxima &&
        maisProxima.distanciaM < precisaoM + MARGEM_COORDENADA_CTO_M &&
        (!segundaMaisProxima || segundaMaisProxima.distanciaM - maisProxima.distanciaM > 2 * precisaoM)

      setDpBusca('')
      if (semAmbiguidade && maisProxima) {
        setDpPk(String(maisProxima.dp.pk))
        setDpBusca(maisProxima.dp.name)
        setDpListaAberta(false)
        toast(
          `CTO mais próxima selecionada: ${maisProxima.dp.name} (${formatarDistancia(maisProxima.distanciaM)}, GPS ±${Math.round(precisaoM)} m).`,
          'sucesso',
        )
      } else {
        setDpPk('')
        setDpListaAberta(true)
        if (precisaoRuim) {
          toast(
            `Localização imprecisa (±${Math.round(precisaoM)} m). CTOs ordenadas pela sua distância — confira e selecione na lista.`,
            'info',
          )
        } else if (maisProxima) {
          toast(
            `CTOs ordenadas pela sua distância. Mais próxima: ${maisProxima.dp.name} (${formatarDistancia(maisProxima.distanciaM)}, GPS ±${Math.round(precisaoM)} m). Confira e selecione na lista.`,
            'sucesso',
          )
        } else {
          toast('Nenhuma CTO cadastrada tem coordenada para comparar com sua localização.', 'info')
        }
      }
    } catch (erro) {
      toast(
        erro instanceof GeolocationPositionError && erro.code === erro.PERMISSION_DENIED
          ? 'Permissão de localização negada. Habilite a localização para o navegador e tente novamente.'
          : 'Não foi possível obter sua localização.',
      )
    } finally {
      setLocalizando(false)
    }
  }

  async function salvar() {
    if (!cpe.pk) return
    const tirar = retirarCto && !!cpe.dp_pk
    // Nome digitado por inteiro vale como escolha.
    const digitada = dpBusca.trim().toLowerCase()
    const escolhida = dpPk.trim() || String(dps.find((dp) => dp.name.trim().toLowerCase() === digitada)?.pk ?? '')
    // Sem CTO escolhida a porta iria para a antiga; só limpar uma porta sem CTO passa.
    const soLimpaPorta = !cpe.dp_pk && !digitada && !dpPorta.trim() && !!cpe.dp_port
    if (!tirar && !escolhida && !soLimpaPorta) {
      toast('Escolha a CTO na lista antes de salvar.', 'info')
      setDpListaAberta(true)
      return
    }
    setSalvando(true)
    try {
      // dp_pk 0 tira a CTO (confirmado no Controllr); a porta vai junto.
      const novoDpPk = tirar ? 0 : escolhida ? Number(escolhida) : undefined
      // Campo vazio (ou 0) com porta gravada: manda 0, que limpa a porta.
      const novaPorta = tirar ? (cpe.dp_port ? 0 : undefined) : dpPorta.trim() ? Number(dpPorta.trim()) : cpe.dp_port ? 0 : undefined
      await atualizarDetalhesCpe(cpe.pk, { dp_pk: novoDpPk, cpe_dp_port: novaPorta })
      const dpEscolhida = dps.find((dp) => String(dp.pk) === escolhida)
      if (tirar) {
        onAtualizado({ dp_pk: undefined, dp_port: 0, dp_name: undefined })
        setRetirarCto(false)
      } else {
        setDpPk(escolhida)
        onAtualizado({ dp_pk: novoDpPk, dp_port: novaPorta, dp_name: dpEscolhida?.name ?? cpe.dp_name })
      }
      toast(tirar ? 'CTO retirada da conexão.' : 'CTO atualizada.', 'sucesso')
      voltarParaOs?.()
    } catch (excecao) {
      // O Controllr recusa porta de outro CPE habilitado com "duplicate".
      const mensagem = excecao instanceof ApiError ? excecao.message : ''
      toast(
        /duplicat|já está em uso/i.test(mensagem)
          ? `A porta ${dpPorta.trim()} já está em uso por outra conexão nesta CTO. Escolha uma porta livre.`
          : mensagem || 'Não foi possível atualizar a CTO.',
      )
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="conexao-card">
      <h2>CTO</h2>
      <div className="conexao-campo conexao-combobox">
        <span>Nome da CTO</span>
        <div className="conexao-campo-valor">
          <input
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            className="conexao-input"
            type="text"
            value={dpBusca}
            placeholder="Buscar CTO"
            onChange={(e) => {
              setDpBusca(e.target.value)
              setDpPk('')
              setRetirarCto(false)
              setDpListaAberta(true)
            }}
            onFocus={() => setDpListaAberta(true)}
            onBlur={() => setTimeout(() => setDpListaAberta(false), 150)}
          />
          {(dpBusca.trim() !== '' || (!!cpe.dp_pk && !retirarCto)) && (
            <button
              type="button"
              className="conexao-campo-limpar"
              onClick={() => {
                setDpPk('')
                setDpBusca('')
                setDpPorta('')
                setRetirarCto(true)
              }}
              aria-label="Tirar a CTO da conexão"
              title="Tirar a CTO da conexão"
            >
              <LuX size={20} strokeWidth={2.5} />
            </button>
          )}
          <button
            type="button"
            onClick={usarLocalizacaoAtual}
            disabled={localizando}
            aria-label="Usar minha localização para sugerir a CTO mais próxima"
            title={localizando ? 'Obtendo localização mais precisa…' : 'Usar minha localização para sugerir a CTO mais próxima'}
          >
            <LuLocateFixed size={16} />
          </button>
        </div>
        {posicaoTecnico && precisaoTecnicoM != null && (
          <span className="conexao-combobox-precisao">
            Sua localização: precisão de ±{Math.round(precisaoTecnicoM)} m
          </span>
        )}
        {dpListaAberta && (
          <ListaBusca>
            {dpsFiltradas.length === 0 && <p className="lista-busca-aviso">Nenhuma CTO encontrada.</p>}
            <GrupoBusca
              titulo="CTOs"
              seta={false}
              icone={LuMapPin}
              cor={CORES.conexao}
              linhas={dpsFiltradas.map((dp) => ({
                ...linhaCto(dp, dp.distanciaM != null && formatarDistancia(dp.distanciaM)),
                aoTocar: () => {
                  ;(document.activeElement as HTMLElement | null)?.blur()
                  setDpPk(String(dp.pk))
                  setDpBusca(dp.name)
                  setRetirarCto(false)
                  setDpListaAberta(false)
                },
              }))}
            />
          </ListaBusca>
        )}
      </div>
      {retirarCto && !!cpe.dp_pk && (
        <small className="conexao-combobox-precisao">Ao salvar, a conexão ficará sem CTO ({cpe.dp_name ?? cpe.dp_pk}).</small>
      )}
      <div className="conexao-campo">
        <span>Porta da CTO</span>
        {/* Limpar no próprio campo, como o botão de localização da CTO. */}
        <div className="conexao-campo-valor">
          <input
            className="conexao-input"
            type="number"
            inputMode="numeric"
            pattern="[0-9]*"
            value={dpPorta}
            onChange={(e) => setDpPorta(e.target.value)}
            placeholder="Não informado"
          />
          {dpPorta.trim() !== '' && (
            <button
              type="button"
              className="conexao-campo-limpar"
              onClick={() => setDpPorta('')}
              aria-label="Limpar porta"
              title="Limpar porta"
            >
              <LuX size={20} strokeWidth={2.5} />
            </button>
          )}
        </div>
        {!!cpe.dp_port && (!dpPorta.trim() || Number(dpPorta.trim()) === 0) && (
          <small className="conexao-combobox-precisao">Ao salvar, a porta {cpe.dp_port} será limpa.</small>
        )}
      </div>
      <PortasCto
        dpPk={dpSelecionada?.pk ?? null}
        limite={dpSelecionada?.limite}
        porta={dpPorta}
        cpePk={cpe.pk}
        onEscolherPorta={setDpPorta}
      />
      {centroMapa ? (
        <Suspense fallback={<div className="mapa-cto-mapa mapa-cto-carregando" />}>
          <MapaCto
            centro={centroMapa}
            dps={dps}
            selecionadaPk={dpSelecionada?.pk ?? null}
            minhaLocalizacao={posicaoTecnico}
            precisaoM={precisaoTecnicoM}
            cliente={cliente}
            ligacoes={ligacoes}
            onSelecionar={(dp) => {
              setDpPk(String(dp.pk))
              setDpBusca(dp.name)
              setRetirarCto(false)
              setDpListaAberta(false)
            }}
            onSemLocalizacao={usarLocalizacaoAtual}
          />
        </Suspense>
      ) : (
        <p className="conexao-sessao-vazio">
          Sem mapa: a CTO não tem coordenada e sua localização ainda não chegou. Toque em{' '}
          <LuLocateFixed size={16} /> para usar sua localização.
        </p>
      )}
      <button aria-busy={salvando}
        className="botao botao-secundario botao-pequeno botao-largo"
        onClick={salvar}
        disabled={salvando}
      >
        <LuSave size={16} /> {salvando ? 'Salvando…' : 'Salvar CTO'}
      </button>
    </div>
  )
}
