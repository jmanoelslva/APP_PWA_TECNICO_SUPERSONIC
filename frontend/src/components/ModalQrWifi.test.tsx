import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ModalQrWifi from './ModalQrWifi'

describe('ModalQrWifi', () => {
  it('gera o QR com nome e senha acentuados', () => {
    const { container } = render(<ModalQrWifi aberto rede="Café São João" senha="maçã123" onFechar={() => {}} />)
    expect(container.querySelector('svg')).not.toBeNull()
  })
})
