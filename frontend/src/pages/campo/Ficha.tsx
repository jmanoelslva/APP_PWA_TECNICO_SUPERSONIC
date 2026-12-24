import { useState } from 'react'
import type { IconType } from 'react-icons'
import { LuBox, LuCamera, LuChevronRight, LuGauge, LuGrid3X3, LuNavigation, LuPencil, LuPlus, LuUnplug, LuWrench } from 'react-icons/lu'
import { Link, useParams } from 'react-router-dom'
import { lerFicha, registrarServicoFicha, salvarNotaFicha, type EventoFicha } from '../../api/campo'
import { listarDps, type DpDto, type ItemProjetoDto } from '../../api/client'
import { usePermissao } from '../../auth/usePermissao'
import CabecalhoTela from '../../components/CabecalhoTela'
import { Cartao, ConteudoItem, Folha, FotosCampo, Ponto, textoDoErro } from '../../components/Campo'
import EstadoErro from '../../components/EstadoErro'
import PullToRefresh from '../../components/PullToRefresh'
import Skeleton from '../../components/Skeleton'
import { useToast } from '../../components/Toast/useToast'
import { useConsulta } from '../../hooks/useConsulta'
import { itensDoProjeto } from '../../hooks/useProjetoRede'
import { diaCurto, nomeCurto } from '../../utils/campoTexto'
import { corMaisProxima } from '../../utils/coresFibra'
import { CORES } from '../../utils/cores'
import { camadaDe, normalizarNome, pontoDoItem } from '../../utils/projetoRede'
import PortasCto from '../conexao/PortasCto'

const ICONES: Record<EventoFicha['tipo'], IconType> = { servico: LuWrench, foto: LuCamera, potencia: LuGauge, rompimento: LuUnplug }
const FOTOS = ['Fechada', 'Aberta'] as const

async function ler(tipo: string, chave: string) {
  let dp: DpDto | null = null
  let ceo: ItemProjetoDto | null = null
  if (tipo === 'cto') dp = (await listarDps()).results.find((d) => d.pk === Number(chave)) ?? null
  else ceo = (await itensDoProjeto()).find((i) => camadaDe(i) === 'emendas' && normalizarNome(i.nome) === normalizarNome(chave)) ?? null
  const nome = dp?.name ?? ceo?.nome ?? chave
  const alvo = tipo === 'cto' ? `cto:${chave}` : `ceo:${chave}`
  return { dp, ceo, nome, alvo, ficha: await lerFicha(alvo, nome) }
}

/** Fotos, observações e histórico da CTO ou da CEO. */
export default function Ficha() {
  const { tipo = '', chave = '' } = useParams()
  const { pode } = usePermissao()
  const editar = pode('ficha_editar')
  const { dados, erro, recarregar } = useConsulta(`${tipo}:${chave}`, () => ler(tipo, chave), 'Não foi possível abrir a ficha.')
  const [portas, setPortas] = useState(false)
  const [folha, setFolha] = useState<'nota' | 'servico' | null>(null)

  if (!dados) {
    return (
      <div className="campo-tela tela-entrada">
        <CabecalhoTela icone={LuBox} cor={CORES.endereco} titulo={tipo === 'ceo' ? chave : 'Ficha da CTO'} />
        {erro ? <EstadoErro mensagem={erro} onTentarDeNovo={() => void recarregar()} /> : <Skeleton height={200} />}
      </div>
    )
  }

  const { dp, ceo, nome, alvo, ficha } = dados
  const fibra = corMaisProxima(dp?.cor)
  const ponto = dp?.lat != null && dp.lng != null ? { lat: dp.lat, lng: dp.lng } : ceo ? pontoDoItem(ceo) : null
  const ocupacao = dp && [dp.limite != null && dp.ativos != null && `${dp.ativos} de ${dp.limite} portas usadas`, fibra && `fibra ${fibra.nome.toLowerCase()}`].filter(Boolean).join(', ')

  function evento(e: EventoFicha, i: number) {
    const Icone = ICONES[e.tipo]
    const para = e.tipo === 'rompimento' && e.id && pode('tela_rede') ? `/rompimentos/${e.id}` : e.tipo === 'potencia' && dp ? `/ficha/cto/${dp.pk}/potencia` : null
    const conteudo = <ConteudoItem icone={<Icone size={20} aria-hidden="true" />} titulo={e.texto} detalhe={`${diaCurto(e.em)} · ${nomeCurto(e.tecnico)}`} />
    return (
      <li key={`${e.tipo}-${e.em}-${i}`} className="campo-item">
        {para ? (
          <Link to={para} className="campo-item-abrir" viewTransition>
            {conteudo}
            <LuChevronRight size={20} aria-hidden="true" />
          </Link>
        ) : (
          conteudo
        )}
      </li>
    )
  }

  return (
    <PullToRefresh aoAtualizar={recarregar}>
      <div className="campo-tela tela-entrada">
        <CabecalhoTela icone={LuBox} cor={CORES.endereco} titulo={nome} />
        <Cartao>
          {ocupacao && (
            <div className="campo-item" style={{ minHeight: 0, paddingTop: 0, marginBottom: 8, fontSize: 14 }}>
              <Ponto cor={fibra?.hex ?? '#808080'} /> {ocupacao}
            </div>
          )}
          {tipo === 'cto' && !dp && <p className="campo-texto">CTO não encontrada no Controllr.</p>}
          {tipo === 'ceo' && !ceo && <p className="campo-texto">Caixa não encontrada no projeto da rede.</p>}
          <div className="campo-par">
            {ponto && (
              <a className="botao botao-secundario acao-ir" href={`https://www.google.com/maps/dir/?api=1&destination=${ponto.lat}%2C${ponto.lng}`} target="_blank" rel="noreferrer">
                <LuNavigation size={18} /> Rota
              </a>
            )}
            {dp && (
              <button type="button" className="botao botao-secundario" aria-expanded={portas} onClick={() => setPortas(!portas)}>
                <LuGrid3X3 size={18} /> {portas ? 'Ocultar portas' : 'Ver portas'}
              </button>
            )}
          </div>
          {dp && (
            <Link to={`/ficha/cto/${dp.pk}/potencia`} className="botao botao-secundario botao-largo" style={{ marginTop: 8 }} viewTransition>
              <LuGauge size={18} /> Potência por porta
            </Link>
          )}
          {portas && dp && <PortasCto dpPk={dp.pk} limite={dp.limite} porta="" cpePk={undefined} onEscolherPorta={() => {}} />}
        </Cartao>
        {ceo?.descricao && (
          <Cartao titulo="No projeto da rede">
            <p className="campo-texto" style={{ whiteSpace: 'pre-line', margin: 0 }}>{ceo.descricao}</p>
          </Cartao>
        )}
        <Cartao titulo="Fotos">
          <FotosCampo alvo={alvo} nome={nome} fotos={ficha.fotos} casas={FOTOS} livre={{ rotulo: 'Nova foto', tipo: 'Foto' }} editar={editar} onMudou={() => void recarregar()} />
        </Cartao>
        <Cartao titulo="Observações">
          <p className="campo-texto" style={{ whiteSpace: 'pre-line' }}>{ficha.nota?.texto || 'Nenhuma observação.'}</p>
          {editar && (
            <button type="button" className="botao botao-secundario botao-largo" onClick={() => setFolha('nota')}>
              <LuPencil size={18} /> Editar
            </button>
          )}
        </Cartao>
        <Cartao titulo="Histórico">
          {ficha.historico.length > 0 ? <ul className="campo-lista">{ficha.historico.map(evento)}</ul> : <p className="campo-texto">Nenhum registro.</p>}
          {editar && (
            <button type="button" className="botao botao-secundario botao-largo" onClick={() => setFolha('servico')}>
              <LuPlus size={18} /> Registrar serviço
            </button>
          )}
        </Cartao>
        {folha && (
          <FolhaTexto
            servico={folha === 'servico'}
            inicial={folha === 'nota' ? (ficha.nota?.texto ?? '') : ''}
            onFechar={() => setFolha(null)}
            onSalvar={async (texto) => {
              await (folha === 'nota' ? salvarNotaFicha(alvo, nome, texto) : registrarServicoFicha(alvo, nome, texto))
              setFolha(null)
              await recarregar()
            }}
          />
        )}
      </div>
    </PullToRefresh>
  )
}

function FolhaTexto({ servico, inicial, onFechar, onSalvar }: { servico: boolean; inicial: string; onFechar: () => void; onSalvar: (texto: string) => Promise<void> }) {
  const { toast } = useToast()
  const [texto, setTexto] = useState(inicial)
  const [salvando, setSalvando] = useState(false)
  const titulo = servico ? 'Registrar serviço' : 'Observações'
  return (
    <Folha titulo={titulo} travada={texto !== inicial} onFechar={onFechar}>
      <textarea
        className="campo campo-area"
        aria-label={titulo}
        rows={4}
        maxLength={servico ? 200 : 1000}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder={servico ? 'ex.: Adaptador da porta 3 trocado' : 'ex.: Poste com transformador: subir com a escada pelo lado da casa.'}
      />
      <div className="campo-par">
        <button type="button" className="botao botao-secundario" onClick={onFechar}>Cancelar</button>
        <button
          type="button"
          className="botao botao-primario"
          disabled={salvando || texto.trim() === inicial.trim() || (servico && texto.trim().length < 3)}
          aria-busy={salvando}
          onClick={async () => {
            setSalvando(true)
            try {
              await onSalvar(texto.trim())
            } catch (ex) {
              toast(textoDoErro(ex, 'Não foi possível salvar.'))
              setSalvando(false)
            }
          }}
        >
          Salvar
        </button>
      </div>
    </Folha>
  )
}
