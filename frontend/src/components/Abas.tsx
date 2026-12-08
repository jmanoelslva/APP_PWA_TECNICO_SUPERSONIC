import { useState } from 'react'
import './Abas.css'

export interface Aba<T extends string> {
  chave: T
  rotulo: string
}

type Registro = string | number | null | undefined

// Com registro (OS, cliente, conexão, ONU), guarda "registro|aba": outro registro abre na primeira aba.
function temRegistro(registro: Registro): registro is string | number {
  return registro != null && registro !== ''
}

/** Aba salva para esta tela (sessionStorage), ou a primeira se não houver, for inválida ou de outro registro. */
export function lerAbaSalva<T extends string>(chaveArmazenamento: string, abas: Aba<T>[], registro?: Registro): T {
  try {
    const salva = sessionStorage.getItem(chaveArmazenamento) ?? ''
    let chave = salva
    if (temRegistro(registro)) {
      const i = salva.lastIndexOf('|')
      if (i < 0 || salva.slice(0, i) !== String(registro)) return abas[0].chave
      chave = salva.slice(i + 1)
    }
    const valida = abas.find((item) => item.chave === chave)
    return valida ? valida.chave : abas[0].chave
  } catch {
    return abas[0].chave
  }
}

/** Aba lembrada enquanto o app está aberto; com `registro`, só para o mesmo registro. */
export function useAbaLembrada<T extends string>(
  chaveArmazenamento: string,
  abas: Aba<T>[],
  registro?: Registro,
): [T, (nova: T) => void] {
  function gravar(nova: T) {
    try {
      sessionStorage.setItem(chaveArmazenamento, temRegistro(registro) ? `${registro}|${nova}` : nova)
    } catch {
      // sem armazenamento: vale só nesta tela
    }
  }
  // "?aba=" abre direto nessa aba e passa a ser a lembrada.
  const [aba, setAba] = useState<T>(() => {
    const pedida = new URLSearchParams(window.location.search).get('aba')
    const valida = abas.find((item) => item.chave === pedida)
    if (!valida) return lerAbaSalva(chaveArmazenamento, abas, registro)
    gravar(valida.chave)
    return valida.chave
  })
  function escolher(nova: T) {
    setAba(nova)
    gravar(nova)
  }
  return [aba, escolher]
}

/** Trilho de abas fixo no topo, aba ativa no laranja da marca. */
export default function Abas<T extends string>({
  abas,
  ativa,
  onEscolher,
  rotulo,
}: {
  abas: Aba<T>[]
  ativa: T
  onEscolher: (aba: T) => void
  /** Nome do grupo para leitor de tela (ex.: "Partes da OS"). */
  rotulo: string
}) {
  return (
    <div className="abas" role="tablist" aria-label={rotulo}>
      {abas.map((item) => (
        <button
          key={item.chave}
          type="button"
          role="tab"
          aria-selected={ativa === item.chave}
          className={`aba${ativa === item.chave ? ' ativa' : ''}`}
          onClick={() => onEscolher(item.chave)}
        >
          {item.rotulo}
        </button>
      ))}
    </div>
  )
}
