import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { LuMinus, LuPlus, LuScanBarcode } from 'react-icons/lu'
import type { ItemMaterial } from '../../api/campo'
import type { ProdutoEstoque } from '../../api/estoque'
import { useSessao } from '../../auth/useSessao'
import { Cartao, Folha, Item } from '../../components/Campo'
import LeitorCodigoBarras from '../../components/LeitorCodigoBarras'
import { atualizarEstoque, copiaDoEstoque, lerQuantidade, textoSaldo } from '../../utils/estoque'
import { mudarQuantidade } from '../../utils/registroOs'

// Limite do servidor por item.
const MAXIMO = 10_000

/** Material usado na OS; entra no texto da finalização. */
export default function CartaoMaterial({ material, onMudar }: { material: ItemMaterial[]; onMudar: (material: ItemMaterial[]) => void }) {
  const [outro, setOutro] = useState<{ codigo?: string } | null>(null)
  const [lendo, setLendo] = useState(false)
  const dono = useSessao().tecnico?.username
  // Só o que há no depósito de quem está no app, em qualquer nível de acesso.
  const [estoque, setEstoque] = useState<ProdutoEstoque[] | null | undefined>(() => copiaDoEstoque(dono)?.itens)
  const [falhou, setFalhou] = useState(false)
  useEffect(() => {
    if (!dono) return
    void atualizarEstoque(dono, true).then((itens) => {
      setEstoque(itens)
      setFalhou(itens === undefined)
    })
  }, [dono])
  const usado = (nome: string) => material.find((m) => m.nome === nome)?.quantidade ?? 0
  const padrao: { nome: string; detalhe: string; unidade: string; produto?: number }[] = (estoque ?? [])
    .filter((p) => p.saldo > 0 || usado(p.nome) > 0)
    .map((p) => ({
      nome: p.nome,
      detalhe: [textoSaldo(p.saldo, usado(p.nome), p.unidade), material.find((m) => m.nome === p.nome)?.codigo].filter(Boolean).join('\n'),
      unidade: p.unidade,
      produto: p.product_pk,
    }))
  const linhas = [
    ...padrao,
    ...material
      .filter((m) => !padrao.some((p) => p.nome === m.nome))
      .map((m) => ({ nome: m.nome, detalhe: [m.unidade && `Em ${m.unidade}`, m.codigo].filter(Boolean).join('\n'), unidade: m.unidade, produto: undefined })),
  ]
  const vazio = falhou
    ? 'Estoque não carregado. Verificar a internet.'
    : estoque ? 'Nenhum material com saldo no seu estoque.' : 'Nenhum depósito no seu nome.'
  return (
    <Cartao titulo="Material usado">
      {linhas.length === 0 && (falhou || estoque !== undefined) && <p className="campo-nota">{vazio}</p>}
      <ul className="campo-lista">
        {linhas.map(({ nome, detalhe, unidade, produto }) => {
          const quantidade = usado(nome)
          const somar = (n: number) => onMudar(mudarQuantidade(material, nome, unidade, n, produto))
          return (
            <Item key={nome} titulo={nome} detalhe={detalhe}>
              <span className="campo-quantidade">
                <BotaoPasso rotulo={`Diminuir ${nome}`} parado={quantidade === 0} onPasso={() => somar(-1)}>
                  <LuMinus size={20} />
                </BotaoPasso>
                <CampoQuantidade nome={nome} unidade={unidade} quantidade={quantidade} onMudar={(n) => somar(n - quantidade)} />
                <BotaoPasso rotulo={`Aumentar ${nome}`} parado={quantidade >= MAXIMO} onPasso={() => somar(1)}>
                  <LuPlus size={20} />
                </BotaoPasso>
              </span>
            </Item>
          )
        })}
      </ul>
      <div className="campo-par">
        <button type="button" className="botao botao-secundario" onClick={() => setOutro({})}>
          <LuPlus size={18} /> Outro item
        </button>
        <button type="button" className="botao botao-secundario" onClick={() => setLendo(true)}>
          <LuScanBarcode size={18} /> Ler código
        </button>
      </div>
      <p className="campo-nota">{estoque ? 'Os itens entram no texto da finalização e saem do seu estoque.' : 'Os itens entram no texto da finalização.'}</p>
      {lendo && (
        <LeitorCodigoBarras
          onDetectado={(codigo) => {
            setLendo(false)
            setOutro({ codigo: codigo.trim().slice(0, 60) })
          }}
          onFechar={() => setLendo(false)}
        />
      )}
      {outro && (
        <FolhaItem
          codigo={outro.codigo}
          // Etiqueta lida costuma ser da ONU.
          nomeInicial={outro.codigo && !estoque ? 'ONU' : ''}
          produtos={estoque?.filter((p) => p.saldo > 0)}
          onFechar={() => setOutro(null)}
          onIncluir={(item) => {
            onMudar([...material.filter((m) => m.nome !== item.nome), item])
            setOutro(null)
          }}
        />
      )}
    </Cartao>
  )
}

/** Um toque dá um passo; pressionado, repete até soltar e acelera depois dos 10 primeiros. */
function BotaoPasso({ rotulo, parado, onPasso, children }: { rotulo: string; parado: boolean; onPasso: () => void; children: ReactNode }) {
  const passo = useRef(onPasso)
  const relogio = useRef<ReturnType<typeof setTimeout>>(undefined)
  const repetiu = useRef(false)
  useEffect(() => {
    passo.current = onPasso
  })
  const parar = useCallback(() => clearTimeout(relogio.current), [])
  useEffect(() => {
    if (parado) parar()
  }, [parado, parar])
  useEffect(() => {
    // Na janela: botão desabilitado ao zerar não recebe o soltar.
    const eventos = ['pointerup', 'pointercancel', 'blur'] as const
    eventos.forEach((e) => window.addEventListener(e, parar))
    return () => {
      parar()
      eventos.forEach((e) => window.removeEventListener(e, parar))
    }
  }, [parar])

  function pressionar() {
    parar()
    repetiu.current = false
    let vezes = 0
    const repetir = () => {
      repetiu.current = true
      vezes += 1
      relogio.current = setTimeout(repetir, vezes < 10 ? 150 : 50)
      passo.current()
    }
    relogio.current = setTimeout(repetir, 450)
  }

  return (
    <button
      type="button"
      className="campo-mini campo-passo-botao"
      disabled={parado}
      aria-label={rotulo}
      onPointerDown={(e) => e.button === 0 && pressionar()}
      onPointerLeave={parar}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        // O clique que encerra a repetição não soma mais um; pelo teclado (detail 0) sempre vale.
        if (!repetiu.current || e.detail === 0) onPasso()
        repetiu.current = false
      }}
    >
      {children}
    </button>
  )
}

/** Quantidade digitada. Apagar só vale ao sair do campo: zerado, o item pode sumir da lista. */
function CampoQuantidade({ nome, unidade, quantidade, onMudar }: { nome: string; unidade: string; quantidade: number; onMudar: (n: number) => void }) {
  const [texto, setTexto] = useState<string | null>(null)
  return (
    <input
      className="campo campo-numero"
      inputMode="decimal"
      autoComplete="off"
      maxLength={7}
      aria-label={`Quantidade de ${nome}${unidade ? `, em ${unidade}` : ''}`}
      value={texto ?? String(quantidade).replace('.', ',')}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        setTexto(e.target.value)
        const n = lerQuantidade(e.target.value)
        if (n > 0 && n <= MAXIMO) onMudar(n)
      }}
      onBlur={() => {
        if (texto !== null && lerQuantidade(texto) === 0) onMudar(0)
        setTexto(null)
      }}
    />
  )
}

export function FolhaItem({
  titulo = 'Outro item',
  codigo,
  nomeInicial = '',
  produtos,
  onFechar,
  onIncluir,
}: {
  titulo?: string
  codigo?: string
  nomeInicial?: string
  // Do estoque do técnico, com saldo.
  produtos?: ProdutoEstoque[]
  onFechar: () => void
  onIncluir: (item: ItemMaterial) => void
}) {
  const [nome, setNome] = useState(nomeInicial)
  const [quantidade, setQuantidade] = useState('1')
  const [escolhido, setEscolhido] = useState('')
  // Digitado com o nome de um material do estoque: é ele, e sai do saldo.
  const produto = produtos?.find((p) =>
    escolhido === 'outro' ? p.nome.toLowerCase() === nome.trim().toLowerCase() : String(p.product_pk) === escolhido,
  )
  const digitar = !produtos?.length || escolhido === 'outro'
  const item = produto?.nome ?? (digitar ? nome.trim() : '')
  const numero = lerQuantidade(quantidade)
  const valido = item.length > 1 && numero > 0 && numero <= MAXIMO
  return (
    <Folha titulo={titulo} travada={!!item} onFechar={onFechar}>
      {codigo && <p className="campo-texto">Código lido: {codigo}</p>}
      {!!produtos?.length && (
        <label>
          <span className="campo-rotulo">Material</span>
          <select className="campo" value={escolhido} onChange={(e) => setEscolhido(e.target.value)}>
            <option value="">Escolher</option>
            {produtos.map((p) => (
              <option key={p.product_pk} value={p.product_pk}>{p.nome} ({textoSaldo(p.saldo, 0, p.unidade).toLowerCase()})</option>
            ))}
            <option value="outro">Outro, fora do estoque</option>
          </select>
        </label>
      )}
      {digitar && (
        <label>
          <span className="campo-rotulo">Item</span>
          <input className="campo" value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} placeholder="ex.: Roteador, fonte 12 V" />
        </label>
      )}
      <label>
        <span className="campo-rotulo">Quantidade{produto?.unidade && ` (${produto.unidade})`}</span>
        <input className="campo" inputMode="decimal" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
      </label>
      <div className="campo-par">
        <button type="button" className="botao botao-secundario" onClick={onFechar}>Cancelar</button>
        <button
          type="button"
          className="botao botao-primario"
          disabled={!valido}
          onClick={() => onIncluir({ nome: item, quantidade: numero, unidade: produto?.unidade ?? '', ...(codigo ? { codigo } : {}), ...(produto ? { product_pk: produto.product_pk } : {}) })}
        >
          Incluir
        </button>
      </div>
    </Folha>
  )
}
