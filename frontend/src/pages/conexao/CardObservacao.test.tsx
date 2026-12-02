import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CpeDto } from '../../api/client'
import { ToastProvider } from '../../components/Toast/ToastContext'
import CardObservacao from './CardObservacao'

describe('CardObservacao', () => {
  it('não aceita quebra de linha: Enter ignorado e texto colado vira uma linha', () => {
    render(
      <ToastProvider>
        <CardObservacao cpe={{ pk: 1, obs: '' } as CpeDto} onAtualizado={() => {}} />
      </ToastProvider>,
    )
    const caixa = screen.getByPlaceholderText('Sem observação') as HTMLTextAreaElement
    fireEvent.change(caixa, { target: { value: 'poste 12\n  frente à praça\r\nportão azul' } })
    expect(caixa.value).toBe('poste 12 frente à praça portão azul')
    const enter = fireEvent.keyDown(caixa, { key: 'Enter' })
    expect(enter).toBe(false) // preventDefault
  })
})
