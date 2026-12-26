import { useEffect, useState, type CSSProperties } from 'react'
import type { IconType } from 'react-icons'
import { LuArrowRight, LuBan, LuBanknote, LuCamera, LuCircleX, LuClipboardCheck, LuClipboardList, LuDownload, LuFileSearch, LuFolderInput, LuFolderPlus, LuGauge, LuHandHelping, LuLink, LuLocateFixed, LuLogIn, LuMapPin, LuMapPinOff, LuMapPinPlus, LuNetwork, LuPackage, LuPencil, LuPhone, LuPlay, LuPlus, LuRotateCcw, LuRotateCw, LuRouter, LuShieldCheck, LuStickyNote, LuTrash2, LuUndo2, LuUnplug, LuUpload, LuWifi, LuWrench, LuX } from 'react-icons/lu'
import { ApiError, listarAuditoria, type CampoFiltroAuditoria, type EventoAuditoria, type ProblemaAuditoria } from '../api/client'
import { Link } from 'react-router-dom'
import EstadoErro from '../components/EstadoErro'
import LidoHa from '../components/LidoHa'
import FiltroSegmentado, { type OpcaoSegmentada } from '../components/FiltroSegmentado'
import CabecalhoTela from '../components/CabecalhoTela'
import { auditoriaParaCsv, baixarArquivo } from '../utils/auditoriaCsv'
import PullToRefresh from '../components/PullToRefresh'
import EstadoVazio from '../components/EstadoVazio'
import Skeleton from '../components/Skeleton'
import {
  agruparPorChamado,
  agruparPorDia,
  datasDoPeriodo,
  detalhes,
  formatarDuracao,
  hora,
  LONGE_DO_CLIENTE_M,
  mudancas,
  segundosEntre,
  textoDistancia,
  type Detalhe,
  type DiaAuditoria,
  type PeriodoAuditoria,
} from '../utils/auditoria'
import { PASSO_VER_MAIS, useVerMais } from '../hooks/useVerMais'
import { CORES } from '../utils/cores'
import './Auditoria.css'

/** Onde o técnico estava na ação de campo (GPS do celular, pode ter idade). */
const MOTIVO_SEM_LOCAL: Record<string, string> = {
  negada: 'localização negada no aparelho',
  'nao-permitida': 'localização não permitida',
  'gps-indisponivel': 'GPS desligado',
  'gps-sem-sinal': 'GPS sem sinal',
  'sem-leitura': 'sem leitura do GPS',
  'sem-suporte': 'navegador sem GPS',
}

function LocalDoTecnico({ local, motivo, distancia }: { local: EventoAuditoria['local']; motivo?: string; distancia?: number }) {
  if (!local) {
    const texto = motivo ? MOTIVO_SEM_LOCAL[motivo] : undefined
    return <span className="auditoria-local-sem">Sem localização{texto ? ` (${texto})` : ''}</span>
  }
  const idade = local.idade_s < 60 ? `${local.idade_s} s` : `${Math.round(local.idade_s / 60)} min`
  return (
    <a
      className="auditoria-local"
      href={`https://www.google.com/maps/search/?api=1&query=${local.lat},${local.lng}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      <LuMapPin size={14} /> Local ± {local.precisao_m} m · leitura de {idade} antes
      {distancia != null && (
        <span className={distancia > LONGE_DO_CLIENTE_M ? 'auditoria-longe' : undefined}> · {textoDistancia(distancia)}</span>
      )}
    </a>
  )
}

/** "App 1.45.0 · Android 14 · Chrome 131"; "(navegador)" quando não é o app instalado. */
function textoAparelho(ev: EventoAuditoria): string | null {
  const app = ev.app ? `App ${ev.app}${ev.app_modo === 'navegador' ? ' (navegador)' : ''}` : null
  const partes = [app, ev.aparelho].filter(Boolean)
  return partes.length ? partes.join(' · ') : null
}

type Filtrar = (campo: CampoFiltroAuditoria, valor: string) => void

function ListaDetalhes({ itens, aoFiltrar }: { itens: Detalhe[]; aoFiltrar: Filtrar }) {
  if (itens.length === 0) return null
  return (
    <dl className="auditoria-detalhes">
      {itens.map((d) => (
        <div key={d.rotulo}>
          <dt>{d.rotulo}</dt>
          <dd className={d.alerta ? 'auditoria-alerta' : undefined}>
            {d.link ? (
              <Link className="auditoria-filtrar" to={d.link} viewTransition aria-label={`Abrir ${d.rotulo.toLowerCase()} ${d.valor}`}>
                {d.valor}
              </Link>
            ) : d.filtro ? (
              <button
                type="button"
                className="auditoria-filtrar"
                onClick={() => aoFiltrar(d.filtro!.campo, d.filtro!.valor)}
                aria-label={`Ver só ${d.rotulo.toLowerCase()} ${d.valor}`}
              >
                {d.valor}
              </button>
            ) : (
              d.valor
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function CartaoEvento({ ev, aoFiltrar }: { ev: EventoAuditoria; aoFiltrar: Filtrar }) {
  const acao = POR_ACAO[ev.acao]
  const Icone = acao?.icone ?? LuFileSearch
  const alvo = ev.alvo ?? {}
  const listaMudancas = mudancas(alvo, ev.acao)
  const aparelho = textoAparelho(ev)
  return (
    <li
      className={`auditoria-item${GRAVES.has(ev.acao) ? ' auditoria-item-grave' : ''}`}
      style={{ '--acao-cor': acao?.cor ?? CORES.ferramentas } as CSSProperties}
    >
      <div className="auditoria-topo">
        <span className="auditoria-icone" aria-hidden="true">
          <Icone size={20} />
        </span>
        <div className="auditoria-titulo">
          <strong>{acao?.rotulo ?? ev.acao}</strong>
          <span>
            {ev.tecnico} · {hora(ev.quando)}
          </span>
          <span>IP {ev.ip}</span>
          {aparelho && <span>{aparelho}</span>}
          {ev.local !== undefined && <LocalDoTecnico local={ev.local} motivo={ev.local_motivo} distancia={ev.distancia_cliente_m} />}
        </div>
      </div>

      {listaMudancas.length > 0 && (
        <div className="auditoria-mudancas">
          {listaMudancas.map((m) => (
            <div key={m.rotulo} className="auditoria-mudanca">
              <span className="auditoria-rotulo">{m.rotulo}</span>
              {m.antes !== undefined && (
                <>
                  <s className="auditoria-antes">{m.antes}</s>
                  <LuArrowRight size={16} aria-label="para" />
                </>
              )}
              <strong className="auditoria-depois">{m.depois}</strong>
              {m.nota && <span className="auditoria-nota">({m.nota})</span>}
            </div>
          ))}
        </div>
      )}

      <ListaDetalhes itens={detalhes(alvo, ev.acao)} aoFiltrar={aoFiltrar} />
    </li>
  )
}

// No cartão do chamado, estes já estão no cabeçalho.
const NO_CABECALHO = new Set(['Chamado', 'Serviço'])

/** Etapas de um chamado num cartão só, com deslocamento e duração. */
function CartaoChamado({ ticket, eventos, aoFiltrar }: { ticket: string; eventos: EventoAuditoria[]; aoFiltrar: Filtrar }) {
  const ultimo = eventos[eventos.length - 1]
  const comCliente = [...eventos].reverse().find((e) => e.alvo?.cliente) ?? ultimo
  const servico = eventos.map((e) => e.alvo?.servico).find(Boolean)
  const itens = detalhes({ ...comCliente.alvo, ...ultimo.alvo }, ultimo.acao).filter((d) => !NO_CABECALHO.has(d.rotulo))
  // Registros sem os tempos gravados: calcula pelas próprias etapas.
  const resposta = eventos.find((e) => e.acao === 'os.responder')
  const inicio = [...eventos].reverse().find((e) => e.acao === 'os.iniciar')
  const fim = [...eventos].reverse().find((e) => e.acao === 'os.finalizar')
  const rotulos = new Set(itens.map((d) => d.rotulo))
  if (!rotulos.has('Deslocamento') && resposta && inicio && resposta.quando <= inicio.quando) {
    itens.push({ rotulo: 'Deslocamento', valor: formatarDuracao(segundosEntre(resposta.quando, inicio.quando)) })
  }
  if (!rotulos.has('Duração do serviço') && inicio && fim && inicio.quando <= fim.quando) {
    itens.push({ rotulo: 'Duração do serviço', valor: formatarDuracao(segundosEntre(inicio.quando, fim.quando)) })
  }
  return (
    <li className="auditoria-item" style={{ '--acao-cor': fim ? CORES.sucesso : CORES.suporte } as CSSProperties}>
      <div className="auditoria-topo">
        <span className="auditoria-icone" aria-hidden="true">
          <LuClipboardList size={20} />
        </span>
        <div className="auditoria-titulo">
          <strong>
            <button type="button" className="auditoria-filtrar" onClick={() => aoFiltrar('ticket_pk', ticket)}>
              Chamado #{ticket}
            </button>
          </strong>
          {servico ? <span>{String(servico)}</span> : null}
          <span>{plural(eventos.length)}</span>
        </div>
      </div>
      <ol className="auditoria-etapas">
        {eventos.map((ev, i) => {
          const acao = POR_ACAO[ev.acao]
          const Icone = acao?.icone ?? LuFileSearch
          return (
            <li key={`${ev.quando}-${i}`} style={{ '--acao-cor': acao?.cor ?? CORES.suporte } as CSSProperties}>
              <span className="auditoria-etapa-icone" aria-hidden="true">
                <Icone size={16} />
              </span>
              <div className="auditoria-titulo">
                <strong>{acao?.rotulo ?? ev.acao}</strong>
                <span>
                  {ev.tecnico} · {hora(ev.quando)}
                </span>
                <span>
                  IP {ev.ip}
                  {textoAparelho(ev) ? ` · ${textoAparelho(ev)}` : ''}
                </span>
                {ev.local !== undefined && <LocalDoTecnico local={ev.local} motivo={ev.local_motivo} distancia={ev.distancia_cliente_m} />}
              </div>
            </li>
          )
        })}
      </ol>
      <ListaDetalhes itens={itens} aoFiltrar={aoFiltrar} />
    </li>
  )
}

/** Quem fez o quê, de qual IP. Só para AUDITORIA_USUARIOS. */

const ACOES: { valor: string; rotulo: string; icone: IconType; cor: string }[] = [
  { valor: 'onu.remover', rotulo: 'Removeu ONU', icone: LuTrash2, cor: CORES.erro },
  { valor: 'onu.reiniciar', rotulo: 'Reiniciou ONU', icone: LuRotateCcw, cor: CORES.alerta },
  { valor: 'onu.renomear', rotulo: 'Renomeou ONU', icone: LuPencil, cor: CORES.primaria },
  { valor: 'onu.provisionar', rotulo: 'Registrou ONU na OLT', icone: LuPlus, cor: CORES.sucesso },
  { valor: 'onu.template', rotulo: 'Alterou template da ONU', icone: LuRouter, cor: CORES.onu },
  { valor: 'onu.associar_cliente', rotulo: 'Associou ONU a cliente', icone: LuLink, cor: CORES.cliente },
  { valor: 'cpe.editar_wifi', rotulo: 'Alterou Wi-Fi', icone: LuWifi, cor: CORES.conexao },
  { valor: 'cpe.editar_acesso_roteador', rotulo: 'Alterou acesso ao roteador', icone: LuRouter, cor: CORES.ferramentas },
  { valor: 'cpe.localizacao', rotulo: 'Alterou localização do equipamento', icone: LuLocateFixed, cor: CORES.endereco },
  { valor: 'cpe.editar_cto', rotulo: 'Alterou CTO da conexão', icone: LuNetwork, cor: CORES.conexao },
  { valor: 'cpe.editar_observacao', rotulo: 'Alterou observação da conexão', icone: LuStickyNote, cor: CORES.conexao },
  { valor: 'cto.criar', rotulo: 'Cadastrou CTO', icone: LuMapPinPlus, cor: CORES.conexao },
  { valor: 'cto.editar', rotulo: 'Editou CTO', icone: LuNetwork, cor: CORES.conexao },
  { valor: 'cto.excluir', rotulo: 'Excluiu CTO', icone: LuTrash2, cor: CORES.erro },
  { valor: 'endereco.criar', rotulo: 'Criou endereço', icone: LuMapPinPlus, cor: CORES.endereco },
  { valor: 'endereco.editar', rotulo: 'Editou endereço', icone: LuMapPin, cor: CORES.endereco },
  { valor: 'endereco.excluir', rotulo: 'Excluiu endereço', icone: LuMapPinOff, cor: CORES.erro },
  { valor: 'telefone.criar', rotulo: 'Adicionou telefone', icone: LuPhone, cor: CORES.cliente },
  { valor: 'telefone.editar', rotulo: 'Editou telefone', icone: LuPhone, cor: CORES.cliente },
  { valor: 'os.responder', rotulo: 'Respondeu OS', icone: LuClipboardCheck, cor: CORES.suporte },
  { valor: 'os.iniciar', rotulo: 'Iniciou OS', icone: LuPlay, cor: CORES.suporte },
  { valor: 'os.finalizar', rotulo: 'Finalizou OS', icone: LuClipboardCheck, cor: CORES.sucesso },
  { valor: 'os.desfazer_resposta', rotulo: 'Desfez resposta da OS', icone: LuUndo2, cor: CORES.alerta },
  { valor: 'os.desfazer_inicio', rotulo: 'Desfez início da OS', icone: LuUndo2, cor: CORES.alerta },
  { valor: 'os.desfazer_finalizacao', rotulo: 'Desfez finalização da OS', icone: LuUndo2, cor: CORES.alerta },
  { valor: 'os.cancelar', rotulo: 'Cancelou OS', icone: LuCircleX, cor: CORES.erro },
  { valor: 'os.reabrir', rotulo: 'Reabriu OS', icone: LuRotateCw, cor: CORES.suporte },
  { valor: 'chamado.excluir_anexo', rotulo: 'Excluiu anexo do chamado', icone: LuTrash2, cor: CORES.erro },
  { valor: 'chamado.excluir_mensagem', rotulo: 'Excluiu mensagem do chamado', icone: LuTrash2, cor: CORES.erro },
  { valor: 'financeiro.liberacao', rotulo: 'Liberou fatura (confiança)', icone: LuBanknote, cor: CORES.financeiro },
  { valor: 'auth.login', rotulo: 'Entrou no app', icone: LuLogIn, cor: CORES.textoSecundario },
  { valor: 'permissao.alterar', rotulo: 'Alterou permissão', icone: LuShieldCheck, cor: CORES.ferramentas },
  { valor: 'permissao.incluir', rotulo: 'Incluiu técnico em Permissões', icone: LuShieldCheck, cor: CORES.ferramentas },
  { valor: 'backup.baixar', rotulo: 'Baixou backup', icone: LuDownload, cor: CORES.ferramentas },
  { valor: 'backup.agora', rotulo: 'Pediu backup', icone: LuUpload, cor: CORES.ferramentas },
  { valor: 'backup.ajustes', rotulo: 'Alterou backup diário', icone: LuShieldCheck, cor: CORES.ferramentas },
  { valor: 'backup.conectar', rotulo: 'Conectou destino do backup', icone: LuShieldCheck, cor: CORES.ferramentas },
  { valor: 'backup.desconectar', rotulo: 'Desconectou destino do backup', icone: LuTrash2, cor: CORES.erro },
  { valor: 'backup.senha', rotulo: 'Alterou senha de backup', icone: LuShieldCheck, cor: CORES.ferramentas },
  { valor: 'backup.importar', rotulo: 'Importou backup', icone: LuUpload, cor: CORES.erro },
  { valor: 'firmware.baixar', rotulo: 'Baixou firmware', icone: LuDownload, cor: CORES.ferramentas },
  { valor: 'firmware.enviar', rotulo: 'Enviou firmware', icone: LuUpload, cor: CORES.ferramentas },
  { valor: 'firmware.pasta', rotulo: 'Criou pasta de firmware', icone: LuFolderPlus, cor: CORES.ferramentas },
  { valor: 'firmware.pasta_renomear', rotulo: 'Renomeou pasta de firmware', icone: LuPencil, cor: CORES.ferramentas },
  { valor: 'firmware.pasta_mover', rotulo: 'Moveu pasta de firmware', icone: LuFolderInput, cor: CORES.ferramentas },
  { valor: 'firmware.mover', rotulo: 'Moveu firmware', icone: LuFolderInput, cor: CORES.ferramentas },
  { valor: 'firmware.observacao', rotulo: 'Alterou observação do firmware', icone: LuStickyNote, cor: CORES.ferramentas },
  { valor: 'firmware.pasta_excluir', rotulo: 'Excluiu pasta de firmware', icone: LuTrash2, cor: CORES.erro },
  { valor: 'firmware.renomear', rotulo: 'Renomeou firmware', icone: LuPencil, cor: CORES.ferramentas },
  { valor: 'firmware.excluir', rotulo: 'Excluiu firmware', icone: LuTrash2, cor: CORES.erro },
  { valor: 'mapa.projeto', rotulo: 'Atualizou o projeto da rede', icone: LuUpload, cor: CORES.ferramentas },
  { valor: 'mapa.projeto_baixar', rotulo: 'Baixou o projeto da rede', icone: LuDownload, cor: CORES.ferramentas },
  { valor: 'mapa.projeto_ctos', rotulo: 'Atualizou CTOs do projeto', icone: LuNetwork, cor: CORES.ferramentas },
  { valor: 'mapa.projeto_desfazer', rotulo: 'Desfez alteração do projeto', icone: LuUndo2, cor: CORES.alerta },
  { valor: 'mapa.ceo_criar', rotulo: 'Cadastrou CEO', icone: LuMapPinPlus, cor: CORES.conexao },
  { valor: 'mapa.ceo_editar', rotulo: 'Editou CEO', icone: LuPencil, cor: CORES.conexao },
  { valor: 'mapa.ceo_excluir', rotulo: 'Excluiu CEO', icone: LuTrash2, cor: CORES.erro },
  { valor: 'mapa.cabo_editar', rotulo: 'Editou cabo de fibra', icone: LuPencil, cor: CORES.conexao },
  { valor: 'campo.conferencia', rotulo: 'Conferiu o cadastro', icone: LuClipboardCheck, cor: CORES.cliente },
  { valor: 'campo.apoio', rotulo: 'Pediu apoio', icone: LuHandHelping, cor: CORES.suporte },
  { valor: 'campo.foto', rotulo: 'Enviou foto da rede', icone: LuCamera, cor: CORES.conexao },
  { valor: 'campo.foto_excluir', rotulo: 'Excluiu foto da rede', icone: LuTrash2, cor: CORES.erro },
  { valor: 'campo.rompimento_registrar', rotulo: 'Registrou rompimento', icone: LuUnplug, cor: CORES.offline },
  { valor: 'campo.rompimento_editar', rotulo: 'Atualizou rompimento', icone: LuPencil, cor: CORES.offline },
  { valor: 'campo.rompimento_concluir', rotulo: 'Concluiu reparo do cabo', icone: LuClipboardCheck, cor: CORES.sucesso },
  { valor: 'campo.rompimento_excluir', rotulo: 'Excluiu rompimento', icone: LuTrash2, cor: CORES.erro },
  { valor: 'campo.ficha', rotulo: 'Alterou observação da caixa', icone: LuStickyNote, cor: CORES.conexao },
  { valor: 'campo.servico', rotulo: 'Registrou serviço na caixa', icone: LuWrench, cor: CORES.conexao },
  { valor: 'campo.potencia_porta', rotulo: 'Gravou potência da porta', icone: LuGauge, cor: CORES.conexao },
  { valor: 'campo.preventiva_agendar', rotulo: 'Agendou preventiva', icone: LuShieldCheck, cor: CORES.ferramentas },
  { valor: 'campo.preventiva_concluir', rotulo: 'Concluiu preventiva', icone: LuShieldCheck, cor: CORES.sucesso },
  { valor: 'campo.preventiva_cancelar', rotulo: 'Cancelou preventiva', icone: LuShieldCheck, cor: CORES.erro },
  { valor: 'estoque.pedir', rotulo: 'Pediu material', icone: LuPackage, cor: CORES.ferramentas },
  { valor: 'estoque.cancelar_pedido', rotulo: 'Cancelou pedido de material', icone: LuPackage, cor: CORES.erro },
  { valor: 'estoque.abastecer', rotulo: 'Abasteceu técnico', icone: LuPackage, cor: CORES.sucesso },
  { valor: 'estoque.recusar', rotulo: 'Recusou pedido de material', icone: LuPackage, cor: CORES.erro },
  { valor: 'estoque.lancar', rotulo: 'Lançou baixas do estoque', icone: LuPackage, cor: CORES.sucesso },
  { valor: 'estoque.vincular', rotulo: 'Mudou depósito do técnico', icone: LuPackage, cor: CORES.ferramentas },
  { valor: 'falha', rotulo: 'Ação recusada', icone: LuBan, cor: CORES.erro },
]
const POR_ACAO = Object.fromEntries(ACOES.map((a) => [a.valor, a]))
// Ações que apagam algo: borda vermelha no cartão.
const GRAVES = new Set(['backup.importar', 'onu.remover', 'endereco.excluir', 'os.cancelar', 'cto.excluir', 'chamado.excluir_anexo', 'chamado.excluir_mensagem', 'mapa.ceo_excluir', 'firmware.excluir', 'firmware.pasta_excluir', 'campo.foto_excluir', 'campo.rompimento_excluir', 'falha'])

// O backend filtra pelo prefixo da ação ("onu." pega todas da ONU).
const GRUPOS_ACAO: { grupo: string; opcoes: { valor: string; rotulo: string }[] }[] = [
  {
    grupo: 'ONU',
    opcoes: [
      { valor: 'onu.', rotulo: 'Tudo da ONU' },
      { valor: 'onu.remover', rotulo: 'Remoções' },
      { valor: 'onu.reiniciar', rotulo: 'Reinícios' },
      { valor: 'onu.renomear', rotulo: 'Renomeações' },
      { valor: 'onu.provisionar', rotulo: 'Registros na OLT' },
      { valor: 'onu.template', rotulo: 'Templates' },
      { valor: 'onu.associar_cliente', rotulo: 'Associações a cliente' },
    ],
  },
  {
    grupo: 'Conexão',
    opcoes: [
      { valor: 'cpe.', rotulo: 'Tudo da conexão' },
      { valor: 'cpe.editar_wifi', rotulo: 'Wi-Fi' },
      { valor: 'cpe.editar_acesso_roteador', rotulo: 'Acesso ao roteador' },
      { valor: 'cpe.localizacao', rotulo: 'Localização' },
      { valor: 'cpe.editar_cto', rotulo: 'CTO e porta' },
      { valor: 'cpe.editar_observacao', rotulo: 'Observação' },
    ],
  },
  {
    grupo: 'CTO',
    opcoes: [
      { valor: 'cto.', rotulo: 'Tudo da CTO' },
      { valor: 'cto.criar', rotulo: 'Cadastros' },
      { valor: 'cto.editar', rotulo: 'Edições (posição, cor, capacidade)' },
      { valor: 'cto.excluir', rotulo: 'Exclusões' },
    ],
  },
  {
    grupo: 'Cliente',
    opcoes: [
      { valor: 'endereco.', rotulo: 'Endereços' },
      { valor: 'telefone.', rotulo: 'Telefones' },
      { valor: 'financeiro.', rotulo: 'Liberações financeiras' },
    ],
  },
  {
    grupo: 'OS',
    opcoes: [
      { valor: 'os.', rotulo: 'Tudo da OS' },
      { valor: 'os.responder', rotulo: 'Respostas' },
      { valor: 'os.iniciar', rotulo: 'Inícios' },
      { valor: 'os.finalizar', rotulo: 'Finalizações' },
      { valor: 'os.desfazer', rotulo: 'Etapas desfeitas' },
      { valor: 'os.cancelar', rotulo: 'Cancelamentos' },
      { valor: 'os.reabrir', rotulo: 'Reaberturas' },
      { valor: 'chamado.', rotulo: 'Exclusões no chamado' },
    ],
  },
  {
    grupo: 'Acesso',
    opcoes: [
      { valor: 'auth.login', rotulo: 'Entradas no app' },
      { valor: 'permissao.', rotulo: 'Permissões' },
      { valor: 'firmware.', rotulo: 'Firmwares' },
      { valor: 'backup.', rotulo: 'Backup' },
    ],
  },
  {
    grupo: 'Campo',
    opcoes: [
      { valor: 'campo.', rotulo: 'Tudo do campo' },
      { valor: 'campo.rompimento_', rotulo: 'Rompimentos' },
      { valor: 'campo.foto', rotulo: 'Fotos da rede' },
      { valor: 'campo.potencia_porta', rotulo: 'Potência por porta' },
      { valor: 'campo.preventiva_', rotulo: 'Preventivas' },
      { valor: 'campo.apoio', rotulo: 'Pedidos de apoio' },
      { valor: 'campo.conferencia', rotulo: 'Conferências de cadastro' },
    ],
  },
  {
    grupo: 'Projeto da rede',
    opcoes: [
      { valor: 'mapa.', rotulo: 'Tudo do projeto' },
      { valor: 'mapa.ceo_', rotulo: 'Caixas de emenda' },
      { valor: 'mapa.cabo_editar', rotulo: 'Cabos de fibra' },
      { valor: 'mapa.projeto_ctos', rotulo: 'CTOs pelo Controllr' },
      { valor: 'mapa.projeto_baixar', rotulo: 'KMZ baixado' },
    ],
  },
  {
    grupo: 'Erros',
    opcoes: [{ valor: 'falha', rotulo: 'Ações recusadas' }],
  },
]

const PROBLEMAS: { valor: ProblemaAuditoria; rotulo: string }[] = [
  { valor: 'sem_local', rotulo: 'Sem localização' },
  { valor: 'longe', rotulo: `Longe do cliente (mais de ${LONGE_DO_CLIENTE_M} m)` },
  { valor: 'sinal_ruim', rotulo: 'Finalizada com sinal crítico' },
  { valor: 'offline', rotulo: 'Finalizada com conexão offline' },
]

const ROTULO_CAMPO: Record<CampoFiltroAuditoria, (valor: string) => string> = {
  ticket_pk: (v) => `Chamado #${v}`,
  client_pk: (v) => `Cliente nº ${v}`,
  cliente: (v) => v,
  serial: (v) => `Serial ${v}`,
  pppoe: (v) => `PPPoE ${v}`,
  cto: (v) => `CTO ${v}`,
}

const PERIODOS: OpcaoSegmentada<PeriodoAuditoria>[] = [
  { chave: 'tudo', rotulo: 'Tudo' },
  { chave: 'hoje', rotulo: 'Hoje' },
  { chave: '7', rotulo: '7 dias' },
  { chave: '30', rotulo: '30 dias' },
  { chave: 'periodo', rotulo: 'Período' },
]

const FILTRO_VAZIO = {
  tecnico: '',
  acao: '',
  de: '',
  ate: '',
  busca: '',
  campo: '' as CampoFiltroAuditoria | '',
  valor: '',
  problema: '' as ProblemaAuditoria | '',
}

const PASSO = 100
const CHAVE_AGRUPAR = 'supersonic-auditoria-agrupar'

function plural(n: number): string {
  return n === 1 ? '1 ação' : `${n} ações`
}

export default function Auditoria() {
  const [tecnico, setTecnico] = useState('')
  const [busca, setBusca] = useState('')
  const [periodo, setPeriodo] = useState<PeriodoAuditoria>('tudo')
  const [escolhido, setEscolhido] = useState({ de: '', ate: '' })
  const [filtro, setFiltro] = useState(FILTRO_VAZIO)
  const [limite, setLimite] = useState(PASSO)
  const [dias, setDias] = useState<DiaAuditoria[] | null>(null)
  const [mais, setMais] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [recarga, setRecarga] = useState(0)
  const [atualizadoEm, setAtualizadoEm] = useState<number | null>(null)
  const [agrupar, setAgrupar] = useState(() => localStorage.getItem(CHAVE_AGRUPAR) === '1')

  useEffect(() => {
    let cancelado = false
    setCarregando(true)
    listarAuditoria({
      tecnico: filtro.tecnico || undefined,
      acao: filtro.acao || undefined,
      de: filtro.de || undefined,
      ate: filtro.ate || undefined,
      busca: filtro.busca || undefined,
      campo: filtro.campo || undefined,
      valor: filtro.campo ? filtro.valor : undefined,
      problema: filtro.problema || undefined,
      limite,
    })
      .then((r) => {
        if (cancelado) return
        setDias(agruparPorDia(r.eventos))
        setMais(r.mais)
        setErro(null)
        setAtualizadoEm(Date.now())
      })
      .catch((e) => !cancelado && setErro(e instanceof ApiError ? e.message : 'Não foi possível carregar a auditoria.'))
      .finally(() => !cancelado && setCarregando(false))
    return () => {
      cancelado = true
    }
  }, [filtro, limite, recarga])

  // Filtra na hora; técnico com debounce.
  function mudarFiltro(parcial: Partial<typeof FILTRO_VAZIO>) {
    setLimite(PASSO)
    setFiltro((f) => ({ ...f, ...parcial }))
  }

  useEffect(() => {
    const valor = tecnico.trim()
    if (valor === filtro.tecnico) return
    const temporizador = setTimeout(() => mudarFiltro({ tecnico: valor }), 400)
    return () => clearTimeout(temporizador)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tecnico])

  useEffect(() => {
    const valor = busca.trim()
    if (valor === filtro.busca) return
    const temporizador = setTimeout(() => mudarFiltro({ busca: valor }), 400)
    return () => clearTimeout(temporizador)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca])

  function filtrarPor(campo: CampoFiltroAuditoria, valor: string) {
    mudarFiltro({ campo, valor })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function mudarAgrupar() {
    setAgrupar((atual) => {
      localStorage.setItem(CHAVE_AGRUPAR, atual ? '0' : '1')
      return !atual
    })
  }

  function exportarCsv() {
    const eventos = dias?.flatMap((d) => d.eventos) ?? []
    const csv = auditoriaParaCsv(eventos, (a) => POR_ACAO[a]?.rotulo ?? a)
    baixarArquivo(`auditoria-${new Date().toISOString().slice(0, 10)}.csv`, csv)
  }

  function escolherPeriodo(novo: PeriodoAuditoria, datas = escolhido) {
    setPeriodo(novo)
    mudarFiltro(datasDoPeriodo(novo, datas))
  }

  function escolherData(campo: 'de' | 'ate', valor: string) {
    const datas = { ...escolhido, [campo]: valor }
    setEscolhido(datas)
    escolherPeriodo('periodo', datas)
  }

  function limparFiltros() {
    setTecnico('')
    setBusca('')
    setPeriodo('tudo')
    setEscolhido({ de: '', ate: '' })
    setLimite(PASSO)
    setFiltro(FILTRO_VAZIO)
  }

  const [mostrar, verMais] = useVerMais('auditoria', JSON.stringify(filtro))
  // Cartões por dia; o CSV continua com tudo o que foi carregado.
  const cartoes = (dias ?? []).map((grupo) => ({
    grupo,
    itens: agrupar ? agruparPorChamado(grupo.eventos) : grupo.eventos.map((evento) => ({ tipo: 'evento' as const, evento })),
  }))
  const totalCartoes = cartoes.reduce((soma, c) => soma + c.itens.length, 0)

  const comFiltro = !!(filtro.tecnico || filtro.acao || filtro.de || filtro.ate || filtro.busca || filtro.campo || filtro.problema)
  const totalEventos = dias?.reduce((soma, dia) => soma + dia.eventos.length, 0) ?? 0

  return (
    <PullToRefresh aoAtualizar={async () => setRecarga((atual) => atual + 1)}>
      <div className="auditoria-tela tela-entrada">
        <CabecalhoTela
          icone={LuFileSearch}
          cor={CORES.ferramentas}
          titulo="Auditoria"
        />

        <div className="auditoria-filtros">
          <FiltroSegmentado opcoes={PERIODOS} ativa={periodo} onEscolher={(p) => escolherPeriodo(p)} cor={CORES.ferramentas} rotulo="Período" />
          {periodo === 'periodo' && (
            <div className="auditoria-datas">
              <label>
                De
                <input className="campo" type="date" value={escolhido.de} onChange={(e) => escolherData('de', e.target.value)} />
              </label>
              <label>
                Até
                <input className="campo" type="date" value={escolhido.ate} onChange={(e) => escolherData('ate', e.target.value)} />
              </label>
            </div>
          )}
          <div className="auditoria-campos">
            <select
              className="campo"
              value={filtro.acao}
              onChange={(e) => mudarFiltro({ acao: e.target.value })}
              aria-label="Tipo de ação"
            >
              <option value="">Todas as ações</option>
              {GRUPOS_ACAO.map((g) => (
                <optgroup key={g.grupo} label={g.grupo}>
                  {g.opcoes.map((o) => (
                    <option key={o.valor} value={o.valor}>
                      {o.rotulo}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <input
              className="campo"
              value={tecnico}
              onChange={(e) => setTecnico(e.target.value)}
              placeholder="Técnico"
              aria-label="Técnico"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
            <input
              className="campo auditoria-busca"
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Cliente, PPPoE, serial ou nº da OS"
              aria-label="Cliente, PPPoE, serial ou número da OS"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
            />
            <select
              className="campo"
              value={filtro.problema}
              onChange={(e) => mudarFiltro({ problema: e.target.value as ProblemaAuditoria | '' })}
              aria-label="Problema"
            >
              <option value="">Todos</option>
              {PROBLEMAS.map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.rotulo}
                </option>
              ))}
            </select>
            <button type="button" className="auditoria-agrupar" role="switch" aria-checked={agrupar} onClick={mudarAgrupar}>
              Agrupar por chamado
              <span className="interruptor" data-ligado={agrupar} aria-hidden="true" />
            </button>
          </div>
          {filtro.campo && (
            <div className="auditoria-chip">
              <span>{ROTULO_CAMPO[filtro.campo](filtro.valor)}</span>
              <button type="button" onClick={() => mudarFiltro({ campo: '', valor: '' })} aria-label="Tirar este filtro">
                <LuX size={16} />
              </button>
            </div>
          )}
          <div className="auditoria-resumo">
            <span>
              {dias ? plural(totalEventos) : ''}
              {dias && !erro && atualizadoEm != null && (
                <>
                  {' · '}
                  <LidoHa momento={atualizadoEm} prefixo="Atualizado" />
                </>
              )}
            </span>
            <span className="auditoria-resumo-acoes">
              {comFiltro && (
                <button type="button" className="auditoria-limpar" onClick={limparFiltros}>
                  Limpar filtros
                </button>
              )}
              {totalEventos > 0 && (
                <button type="button" className="auditoria-limpar" onClick={exportarCsv}>
                  <LuDownload size={16} /> CSV
                </button>
              )}
            </span>
          </div>
        </div>

        {erro && <EstadoErro mensagem={erro} onTentarDeNovo={() => setRecarga((n) => n + 1)} />}
        {!erro && carregando && !dias && (
          <div className="auditoria-item">
            <Skeleton width="60%" height={14} />
            <Skeleton width="40%" height={12} />
          </div>
        )}
        {!erro && dias?.length === 0 && <EstadoVazio icone={LuFileSearch} titulo="Nenhuma ação encontrada" />}

        {!erro &&
          cartoes.map(({ grupo, itens }, d) => {
            const antes = cartoes.slice(0, d).reduce((soma, c) => soma + c.itens.length, 0)
            if (antes >= mostrar) return null
            return (
            <section key={grupo.dia} className="auditoria-dia">
              <h2 className="auditoria-dia-titulo">
                <span>{grupo.titulo}</span>
                <span>{plural(grupo.eventos.length)}</span>
              </h2>
              <ul className="auditoria-lista">
                {itens.slice(0, mostrar - antes).map(
                  (item, i) =>
                    item.tipo === 'chamado' ? (
                      <CartaoChamado key={`c-${item.ticket}-${i}`} ticket={item.ticket} eventos={item.eventos} aoFiltrar={filtrarPor} />
                    ) : (
                      <CartaoEvento key={`${item.evento.quando}-${i}`} ev={item.evento} aoFiltrar={filtrarPor} />
                    ),
                )}
              </ul>
            </section>
            )
          })}

        {!erro && (mais || totalCartoes > mostrar) && (
          <button
            className="botao botao-secundario botao-bloco"
            onClick={() => {
              verMais()
              if (mais && totalCartoes <= mostrar + PASSO_VER_MAIS) setLimite((l) => l + PASSO)
            }}
            disabled={carregando}
          >
            {carregando ? 'Carregando…' : 'Ver mais'}
          </button>
        )}
      </div>
    </PullToRefresh>
  )
}
