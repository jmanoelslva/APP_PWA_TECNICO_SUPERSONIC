import { lazy, Suspense, useEffect, useState } from 'react'
import { FaWhatsapp } from 'react-icons/fa'
import { LuCheck, LuNavigation, LuTrash2, LuUnplug, LuUsers } from 'react-icons/lu'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { alterarRompimento, concluirRompimento, excluirRompimento, lerRompimento } from '../../api/campo'
import { useSessao } from '../../auth/useSessao'
import CabecalhoTela from '../../components/CabecalhoTela'
import { Cartao, Folha, FotosCampo, Item, Marca, Opcoes, textoDoErro } from '../../components/Campo'
import EstadoErro from '../../components/EstadoErro'
import type { LinhaMapa } from '../../components/MapaPontos'
import PullToRefresh from '../../components/PullToRefresh'
import Skeleton from '../../components/Skeleton'
import { useToast } from '../../components/Toast/useToast'
import { useConsulta } from '../../hooks/useConsulta'
import { useProjetoRede } from '../../hooks/useProjetoRede'
import { diaCurto, horaCurta, nomeCurto } from '../../utils/campoTexto'
import { CORES } from '../../utils/cores'
import { mensagemRompimento, soltarMarca } from '../../utils/marcaRompimento'
import '../DetalheOrdemServico.css'

const MapaPontos = lazy(() => import('../../components/MapaPontos'))

const CAUSAS = ['Caminhão', 'Poda', 'Poste', 'Vandalismo', 'Animal', 'Outra'] as const
const FOTOS = ['Rompimento', 'Emenda', 'Cabo no poste'] as const

/** Registro do rompimento: local, causa, fotos e andamento até o reparo. */
export default function Rompimento() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { toast } = useToast()
  const { tecnico } = useSessao()
  const { itens } = useProjetoRede()
  const { dados, erro, recarregar } = useConsulta(id, () => lerRompimento(id), 'Não foi possível abrir o rompimento.')
  const [ocupado, setOcupado] = useState(false)
  const [excluindo, setExcluindo] = useState(false)

  async function agir(acao: () => Promise<unknown>, padrao: string): Promise<boolean> {
    setOcupado(true)
    try {
      await acao()
      return true
    } catch (ex) {
      toast(textoDoErro(ex, padrao))
      return false
    } finally {
      await recarregar()
      setOcupado(false)
    }
  }

  const r = dados?.rompimento
  const idConcluido = r?.concluido_em ? r.id : null
  useEffect(() => {
    if (idConcluido !== null) soltarMarca(idConcluido)
  }, [idConcluido])
  if (!r) {
    return (
      <div className="campo-tela tela-entrada">
        <CabecalhoTela icone={LuUnplug} cor={CORES.offline} titulo="Rompimento" />
        {erro ? <EstadoErro mensagem={erro} onTentarDeNovo={() => void recarregar()} /> : <Skeleton height={200} />}
      </div>
    )
  }

  const fotos = dados.fotos
  const faltam = FOTOS.filter((f) => !fotos.some((foto) => foto.tipo === f))
  const falta = !r.causa ? 'Falta a causa' : faltam.length ? `Falta a foto: ${faltam.join(', ').toLowerCase()}` : 'Pronto para concluir'
  const concluido = !!r.concluido_em
  const admin = tecnico?.admin === true
  const cabo = itens.find((i) => i.tipo === 'linha' && i.nome === r.cabo)
  const linhas: LinhaMapa[] = [
    ...(cabo ? [{ coords: cabo.coords, cor: cabo.cor || '#ffcc00', espessura: 4 }] : []),
    ...r.faixa.map((coords) => ({ coords, cor: '#ff1744', espessura: 8 })),
  ]
  const envio = mensagemRompimento({
    ponto: { lat: r.lat, lng: r.lng }, faixa: r.faixa, cabo: r.cabo, texto: r.texto, textoFaixa: r.texto_faixa, perto: r.perto ?? '', pertoM: r.perto_m ?? 0,
  })
  const quando = (data: string) => `${diaCurto(data)} às ${horaCurta(data)}`

  return (
    <PullToRefresh aoAtualizar={recarregar}>
      <div className="campo-tela tela-entrada">
        <CabecalhoTela icone={LuUnplug} cor={CORES.offline} titulo="Rompimento" />
        <Suspense fallback={<Skeleton height={200} />}>
          <MapaPontos linhas={linhas} pontos={[{ lat: r.lat, lng: r.lng }]} descricao={`Rompimento em ${r.cabo}`} />
        </Suspense>

        <Cartao titulo="Local">
          <dl className="campo-dados">
            <div><dt>Cabo</dt><dd>{r.cabo}</dd></div>
            <div><dt>Ponto</dt><dd>{r.texto}</dd></div>
            <div><dt>Faixa provável</dt><dd>{r.texto_faixa.replace(/^Faixa provável: /, '')}</dd></div>
            <div><dt>Técnico</dt><dd>{nomeCurto(r.tecnico)}</dd></div>
          </dl>
          <div className="campo-par">
            <a className="botao botao-secundario acao-ir" href={`https://www.google.com/maps/dir/?api=1&destination=${r.lat}%2C${r.lng}`} target="_blank" rel="noreferrer">
              <LuNavigation size={18} /> Rota
            </a>
            <a className="botao botao-secundario acao-contato" href={`https://wa.me/?text=${encodeURIComponent(envio)}`} target="_blank" rel="noreferrer">
              <FaWhatsapp size={18} /> Enviar
            </a>
          </div>
          <Link to={`/rompimentos/${r.id}/afetados`} className="botao botao-secundario botao-largo" style={{ marginTop: 8 }} viewTransition>
            <LuUsers size={18} /> Clientes afetados
          </Link>
        </Cartao>

        <Cartao titulo="Causa">
          <Opcoes
            rotulo="Causa do rompimento"
            semRotulo
            opcoes={CAUSAS}
            valor={r.causa}
            desabilitado={concluido || ocupado}
            onEscolher={(causa) => void agir(() => alterarRompimento(r.id, { causa }), 'Não foi possível gravar a causa.')}
          />
        </Cartao>

        <Cartao titulo="Fotos">
          <FotosCampo alvo={`rompimento:${r.id}`} fotos={fotos} casas={FOTOS} editar={!concluido} onMudou={() => void recarregar()} />
        </Cartao>

        <Cartao titulo="Andamento">
          <ul className="campo-lista">
            <Item icone={<Marca situacao />} titulo="Ponto localizado" detalhe={quando(r.criado_em)} />
            <Item icone={<Marca situacao={!!r.equipe_em} />} titulo="Equipe no local" detalhe={r.equipe_em ? quando(r.equipe_em) : 'Ainda não'}>
              {!concluido && (
                <button
                  type="button"
                  className="botao botao-secundario botao-pequeno"
                  disabled={ocupado}
                  onClick={() => void agir(() => alterarRompimento(r.id, { equipe_no_local: !r.equipe_em }), 'Não foi possível gravar.')}
                >
                  {r.equipe_em ? 'Desfazer' : 'Marcar'}
                </button>
              )}
            </Item>
            <Item
              icone={<Marca situacao={concluido} />}
              titulo="Reparo concluído"
              detalhe={r.concluido_em ? `${quando(r.concluido_em)} · ${nomeCurto(r.concluido_por)}` : falta}
            />
          </ul>
        </Cartao>

        {(admin || (!concluido && [tecnico?.nome, tecnico?.username].includes(r.tecnico))) && (
          <button type="button" className="botao botao-perigo botao-largo" onClick={() => setExcluindo(true)}>
            <LuTrash2 size={18} /> Excluir registro
          </button>
        )}

        {!concluido && (
          <div className="detalhe-ordem-barra-acao">
            <button
              type="button"
              className="botao botao-primario botao-bloco detalhe-ordem-barra-botao"
              disabled={ocupado}
              aria-busy={ocupado}
              onClick={async () => {
                if (!r.causa || faltam.length) return toast(`${falta}.`, 'info')
                if (await agir(() => concluirRompimento(r.id), 'Não foi possível concluir.')) toast('Reparo concluído.', 'sucesso')
              }}
            >
              <LuCheck size={20} /> Concluir reparo
            </button>
          </div>
        )}

        {excluindo && (
          <Folha titulo="Excluir registro?" onFechar={() => setExcluindo(false)}>
            <p className="campo-texto">O rompimento e as fotos dele são apagados. Esta ação não pode ser desfeita.</p>
            <div className="campo-par">
              <button type="button" className="botao botao-secundario" onClick={() => setExcluindo(false)}>Cancelar</button>
              <button
                type="button"
                className="botao botao-perigo"
                disabled={ocupado}
                onClick={async () => {
                  setOcupado(true)
                  try {
                    await excluirRompimento(r.id)
                    soltarMarca(r.id)
                    navigate('/rompimentos', { replace: true })
                  } catch (ex) {
                    toast(textoDoErro(ex, 'Não foi possível excluir.'))
                    setExcluindo(false)
                    setOcupado(false)
                  }
                }}
              >
                Excluir
              </button>
            </div>
          </Folha>
        )}
      </div>
    </PullToRefresh>
  )
}
