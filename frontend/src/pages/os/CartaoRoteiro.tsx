import type { ReactNode } from 'react'
import type { IconType } from 'react-icons'
import { LuBox, LuCable, LuCamera, LuCheck, LuGauge, LuMapPin, LuPackageCheck, LuSatelliteDish, LuUndo2, LuUnplug, LuWifi } from 'react-icons/lu'
import { Cartao, IconePasso, Item } from '../../components/Campo'
import type { ItemRoteiro, Roteiro } from '../../utils/registroOs'

// Foto usa sempre a câmera.
const ICONES: Record<string, IconType> = {
  cto: LuBox,
  onu: LuCable,
  wifi: LuWifi,
  foto_velocidade: LuGauge,
  local: LuMapPin,
  alinhamento: LuSatelliteDish,
  antigo: LuPackageCheck,
  drop: LuUnplug,
}

/** Passos do serviço na ordem; foto abre a câmera e o que o app consulta tem atalho para corrigir. */
export default function CartaoRoteiro({
  roteiro,
  enviando,
  onFoto,
  onMarcar,
  acao,
}: {
  roteiro: Roteiro
  enviando: boolean
  onFoto: (chave: string) => void
  onMarcar: (chave: string, feito: boolean) => void
  // Atalho dos passos conferidos pelo app (CTO, ONU, localização).
  acao: (item: ItemRoteiro) => ReactNode
}) {
  const feitos = roteiro.itens.filter((i) => i.situacao === 'ok').length
  return (
    <Cartao titulo={roteiro.titulo} extra={`${feitos} de ${roteiro.itens.length}`}>
      <ul className="campo-lista">
        {roteiro.itens.map((item) => {
          const ok = item.situacao === 'ok'
          const rotulo = item.rotulo.charAt(0).toLowerCase() + item.rotulo.slice(1)
          return (
            <Item key={item.chave} icone={<IconePasso icone={ICONES[item.chave] ?? LuCamera} situacao={item.situacao} />} titulo={item.rotulo} detalhe={item.detalhe}>
              {item.como === 'foto' &&
                (ok ? (
                  <span className="campo-selo">Foto</span>
                ) : (
                  <button type="button" className="campo-mini" disabled={enviando} aria-label={`Tirar ${rotulo}`} onClick={() => onFoto(item.chave)}>
                    <LuCamera size={20} />
                  </button>
                ))}
              {item.como === 'manual' &&
                (ok ? (
                  <button type="button" className="campo-mini" aria-label={`Desfazer: ${rotulo}`} onClick={() => onMarcar(item.chave, false)}>
                    <LuUndo2 size={20} />
                  </button>
                ) : (
                  <button type="button" className="campo-mini" aria-label={`Marcar: ${rotulo}`} onClick={() => onMarcar(item.chave, true)}>
                    <LuCheck size={20} />
                  </button>
                ))}
              {item.como !== 'foto' && item.como !== 'manual' && !ok && item.situacao !== 'verificando' && acao(item)}
            </Item>
          )
        })}
      </ul>
    </Cartao>
  )
}
