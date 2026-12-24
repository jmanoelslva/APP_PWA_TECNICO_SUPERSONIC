import { useState } from 'react'
import { LuPlus, LuScanBarcode } from 'react-icons/lu'
import { equipamentosDaOs, type ItemMaterial } from '../../api/campo'
import { Cartao, LinhaMarcavel } from '../../components/Campo'
import LeitorCodigoBarras from '../../components/LeitorCodigoBarras'
import { useToast } from '../../components/Toast/useToast'
import { useConsulta } from '../../hooks/useConsulta'
import { equipamentosDoContrato, mesmoItem, peloCodigo } from '../../utils/recolhidos'
import { FolhaItem } from './CartaoMaterial'

/** Equipamentos recolhidos na retirada: os do contrato e os incluídos pelo técnico. Entram no texto da finalização. */
export default function CartaoRecolhidos({
  ticketPk,
  osPk,
  recolhidos,
  onMudar,
}: {
  ticketPk: number
  osPk: number
  recolhidos: ItemMaterial[]
  onMudar: (recolhidos: ItemMaterial[]) => void
}) {
  const { toast } = useToast()
  const [outro, setOutro] = useState<{ codigo?: string } | null>(null)
  const [lendo, setLendo] = useState(false)
  const { dados, erro } = useConsulta(`${osPk}`, () => equipamentosDaOs(ticketPk, osPk).then((r) => r.results), 'Não foi possível consultar os equipamentos do contrato.')
  const doContrato = equipamentosDoContrato(dados ?? [])
  const linhas = [
    ...doContrato,
    ...recolhidos.filter((r) => !doContrato.some((d) => mesmoItem(d.item, r))).map((item) => ({ item, detalhe: [dados && 'Fora do contrato', item.codigo].filter(Boolean).join(' · ') })),
  ]
  const incluir = (item: ItemMaterial) => onMudar([...recolhidos.filter((r) => !mesmoItem(r, item)), item])

  function aoLer(lido: string) {
    setLendo(false)
    const achado = peloCodigo(doContrato, lido)
    if (!achado) return setOutro({ codigo: lido.trim().slice(0, 60) })
    incluir(achado.item)
    toast(`${achado.item.nome}: recolhido.`, 'sucesso')
  }

  return (
    <Cartao titulo="Equipamentos recolhidos" extra={linhas.length ? `${recolhidos.length} de ${linhas.length}` : undefined}>
      {linhas.length > 0 ? (
        <ul className="campo-lista">
          {linhas.map(({ item, detalhe }) => {
            const marcado = recolhidos.some((r) => mesmoItem(r, item))
            return (
              <LinhaMarcavel
                key={`${item.nome}|${item.codigo ?? ''}`}
                marcado={marcado}
                titulo={item.quantidade > 1 ? `${item.quantidade} ${item.nome}` : item.nome}
                detalhe={detalhe}
                onAlternar={() => (marcado ? onMudar(recolhidos.filter((r) => !mesmoItem(r, item))) : incluir(item))}
              />
            )
          })}
        </ul>
      ) : (
        <p className="campo-texto">{erro ?? (dados ? 'Nenhum equipamento no contrato. Incluir pela etiqueta ou em Outro.' : 'Consultando o contrato…')}</p>
      )}
      <div className="campo-par">
        <button type="button" className="botao botao-secundario" onClick={() => setOutro({})}>
          <LuPlus size={18} /> Outro
        </button>
        <button type="button" className="botao botao-secundario" onClick={() => setLendo(true)}>
          <LuScanBarcode size={18} /> Ler código
        </button>
      </div>
      <p className="campo-nota">Entram no texto da finalização. Devolver ao escritório.</p>
      {lendo && <LeitorCodigoBarras onDetectado={aoLer} onFechar={() => setLendo(false)} />}
      {outro && (
        <FolhaItem
          titulo="Outro equipamento"
          codigo={outro.codigo}
          onFechar={() => setOutro(null)}
          onIncluir={(item) => {
            incluir(item)
            setOutro(null)
          }}
        />
      )}
    </Cartao>
  )
}
