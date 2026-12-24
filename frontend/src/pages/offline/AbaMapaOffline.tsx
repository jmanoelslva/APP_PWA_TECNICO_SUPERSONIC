import { lazy, Suspense, useMemo, useState } from 'react'
import type { CpeDto, DpDto, MotivoOfflineDto } from '../../api/client'
import Skeleton from '../../components/Skeleton'
import { useToast } from '../../components/Toast/useToast'
import { montarMapaOffline } from '../../utils/mapaOffline'
import { useLocalizacaoAoVivo } from '../conexao/localizacao'
import FolhaOffline from './FolhaOffline'
import type { Escolha } from './MapaOffline'
import './MapaOffline.css'

// Leaflet só é baixado quando a aba abre.
const MapaOffline = lazy(() => import('./MapaOffline'))

/** Aba Mapa da tela Clientes offline: os mesmos filtros da lista. */
export default function AbaMapaOffline({
  cpes,
  dpsPorPk,
  motivos,
}: {
  cpes: CpeDto[]
  dpsPorPk: Map<number, DpDto>
  motivos: Map<string, MotivoOfflineDto>
}) {
  const { toast } = useToast()
  const aoVivo = useLocalizacaoAoVivo()
  const [escolha, setEscolha] = useState<Escolha | null>(null)
  const { ctos, clientes, foraDoMapa } = useMemo(() => montarMapaOffline(cpes, dpsPorPk), [cpes, dpsPorPk])
  const minhaLocalizacao = aoVivo ? { lat: aoVivo.lat, lng: aoVivo.lng } : null

  const cto = escolha?.tipo === 'cto' ? (ctos.find((c) => c.dp.pk === escolha.dpPk) ?? null) : null
  const cliente = escolha?.tipo === 'cliente' ? (clientes.find((c) => c.cpe.pk === escolha.cpePk) ?? null) : null
  const chaveFolha = escolha ? (escolha.tipo === 'cto' ? `cto-${escolha.dpPk}` : `cli-${escolha.cpePk}`) : ''

  return (
    <>
      <Suspense fallback={<Skeleton height="50vh" />}>
        <MapaOffline
          ctos={ctos}
          clientes={clientes}
          minhaLocalizacao={minhaLocalizacao}
          precisaoM={aoVivo?.precisaoM ?? null}
          onEscolher={setEscolha}
          onSemLocalizacao={() => toast('Aguardando a localização do GPS. Verifique se a permissão está liberada.', 'info')}
        />
      </Suspense>
      {foraDoMapa > 0 && (
        <p className="mapa-offline-fora">
          {foraDoMapa} {foraDoMapa === 1 ? 'cliente fora do mapa' : 'clientes fora do mapa'}: sem localização no endereço e sem CTO com
          coordenada.
        </p>
      )}
      {(cto || cliente) && (
        <FolhaOffline
          key={chaveFolha}
          cto={cto}
          cliente={cliente}
          minhaLocalizacao={minhaLocalizacao}
          motivos={motivos}
          onFechar={() => setEscolha(null)}
        />
      )}
    </>
  )
}
