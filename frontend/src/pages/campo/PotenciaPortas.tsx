import { useState } from 'react'
import { LuCheck, LuGauge, LuTriangleAlert } from 'react-icons/lu'
import { useParams } from 'react-router-dom'
import { gravarPotenciaPorta, lerPotenciaPortas } from '../../api/campo'
import { listarDps } from '../../api/client'
import { usePermissao } from '../../auth/usePermissao'
import CabecalhoTela from '../../components/CabecalhoTela'
import { Aviso, Cartao, textoDoErro } from '../../components/Campo'
import EstadoErro from '../../components/EstadoErro'
import PullToRefresh from '../../components/PullToRefresh'
import Skeleton from '../../components/Skeleton'
import { useToast } from '../../components/Toast/useToast'
import { useConsulta } from '../../hooks/useConsulta'
import { itensDoProjeto } from '../../hooks/useProjetoRede'
import { diaCurto, nomeCurto } from '../../utils/campoTexto'
import { caminhoDaCto } from '../../utils/caminhoOptico'
import { CORES } from '../../utils/cores'
import { formatarDbm } from '../../utils/formatacao'
import { esperadoNaPorta, lerDbm, portasRuins } from '../../utils/potenciaPorta'

const PORTAS_PADRAO = 16

/** Medida do power meter em cada porta da CTO, contra a esperada. */
export default function PotenciaPortas() {
  const dpPk = Number(useParams().pk)
  const { pode } = usePermissao()
  const { toast } = useToast()
  const { dados: dp, erro: erroDp, recarregar: relerDp } = useConsulta(
    `dp${dpPk}`,
    async () => {
      const achada = (await listarDps()).results.find((d) => d.pk === dpPk)
      if (!achada) throw new Error('CTO ausente')
      return achada
    },
    'CTO não encontrada.',
  )
  const { dados: medidas, erro, recarregar } = useConsulta(String(dpPk), () => lerPotenciaPortas(dpPk).then((r) => r.results), 'Não foi possível ler as medidas.')
  const { dados: calculo } = useConsulta(
    dp ? `caminho${dp.pk}` : '',
    async () => ({ esperado: dp ? esperadoNaPorta(await caminhoDaCto(dp, itensDoProjeto())) : null }),
    '',
  )
  const [porta, setPorta] = useState<number | null>(null)
  const [texto, setTexto] = useState('')
  const [salvando, setSalvando] = useState(false)

  const falha = erroDp ?? erro
  if (!dp || !medidas) {
    return (
      <div className="campo-tela tela-entrada">
        <CabecalhoTela icone={LuGauge} cor={CORES.endereco} titulo="Potência por porta" />
        {falha ? <EstadoErro mensagem={falha} onTentarDeNovo={() => void Promise.all([relerDp(), recarregar()])} /> : <Skeleton height={300} />}
      </div>
    )
  }

  const esperado = calculo?.esperado ?? null
  const ruins = portasRuins(medidas, esperado)
  const medidaDe = (n: number) => medidas.find((m) => m.porta === n)
  const escolhida = porta != null ? medidaDe(porta) : undefined
  const total = dp.limite || PORTAS_PADRAO

  async function salvar() {
    const dbm = lerDbm(texto)
    if (porta == null || dbm == null || !dp) return toast('Digite a potência em dBm, ex.: −18,7.', 'info')
    setSalvando(true)
    try {
      await gravarPotenciaPorta(dpPk, dp.name, porta, dbm)
      await recarregar()
      setPorta(null)
      setTexto('')
    } catch (ex) {
      toast(textoDoErro(ex, 'Não foi possível salvar a medida.'))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <PullToRefresh aoAtualizar={recarregar}>
      <div className="campo-tela tela-entrada">
        <CabecalhoTela icone={LuGauge} cor={CORES.endereco} titulo="Potência por porta" />
        <Cartao titulo={dp.name}>
          <dl className="campo-dados">
            <div>
              <dt>Esperado na porta</dt>
              <dd>{esperado != null ? `${formatarDbm(esperado)} dBm` : calculo ? 'Faltam dados do caminho' : 'Calculando…'}</dd>
            </div>
            <div><dt>Medidas</dt><dd>{medidas.length} de {total}</dd></div>
          </dl>
          <div className="campo-portas">
            {Array.from({ length: total }, (_, i) => i + 1).map((n) => {
              const medida = medidaDe(n)
              return (
                <button
                  key={n}
                  type="button"
                  className={ruins.some((r) => r.porta === n) ? 'ruim' : undefined}
                  aria-pressed={porta === n}
                  aria-label={`Porta ${n}, ${medida ? `${formatarDbm(medida.dbm)} dBm` : 'sem medida'}`}
                  onClick={() => {
                    setPorta(n)
                    setTexto('')
                  }}
                >
                  <strong>{n}</strong>
                  {medida ? formatarDbm(medida.dbm) : pode('ficha_editar') ? 'Medir' : '—'}
                </button>
              )
            })}
          </div>
        </Cartao>
        {porta != null && (
          <Cartao>
            {escolhida && (
              <p className="campo-nota">
                Última medida: {formatarDbm(escolhida.dbm)} dBm em {diaCurto(escolhida.em)}, {nomeCurto(escolhida.tecnico)}.
              </p>
            )}
            {pode('ficha_editar') ? (
              <form
                className="campo-com-botao"
                onSubmit={(e) => {
                  e.preventDefault()
                  void salvar()
                }}
              >
                <label>
                  <span className="campo-rotulo">Porta {porta} (dBm)</span>
                  <input key={porta} className="campo" inputMode="decimal" autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="−18,7" enterKeyHint="done" />
                </label>
                <button type="submit" className="botao botao-primario" disabled={salvando || !texto.trim()} aria-busy={salvando}>
                  <LuCheck size={18} /> Salvar
                </button>
              </form>
            ) : (
              !escolhida && <p className="campo-nota">Porta {porta} sem medida.</p>
            )}
          </Cartao>
        )}
        {ruins.map((r) => (
          <Aviso key={r.porta} tipo="erro" icone={LuTriangleAlert} titulo={`Porta ${r.porta}: ${r.db.toFixed(1).replace('.', ',')} dB abaixo ${r.de === 'esperado' ? 'do esperado' : 'das outras portas'}`}>
            Limpar o adaptador e medir de novo.
          </Aviso>
        ))}
        <p className="campo-nota">
          {esperado != null
            ? 'Esperado pela potência da PON, splitters e distância, com 3 conectores e 2 emendas.'
            : 'Sem o esperado, cada porta é comparada com as outras da CTO.'}
        </p>
      </div>
    </PullToRefresh>
  )
}
