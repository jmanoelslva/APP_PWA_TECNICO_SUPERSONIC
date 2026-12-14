import { describe, expect, it } from 'vitest'
import { ordenarFaturas, resumoFaturas } from './faturas'

const f = (pk: number, due: string, extra = {}) => ({ invoice_pk: pk, invoice_date_due: due, invoice_amount_document: 50, ...extra })

describe('faturas', () => {
  it('ordena atrasadas, a vencer e pagas', () => {
    const lista = [
      f(1, '2027-02-10'),
      f(2, '2026-12-20'),
      f(3, '2026-11-10', { invoice_late: true }),
      f(4, '2026-10-10', { invoice_late: true }),
      f(5, '2026-08-10', { invoice_date_credit: '2026-08-09' }),
      f(6, '2026-09-10', { invoice_date_credit: '2026-09-09' }),
    ]
    expect(ordenarFaturas(lista).map((x) => x.invoice_pk)).toEqual([4, 3, 2, 1, 6, 5])
  })

  it('conta e soma o atraso', () => {
    const r = resumoFaturas([f(1, '2026-10-10', { invoice_late: true }), f(2, '2026-11-10', { invoice_late: true }), f(3, '2027-01-10')])
    expect(r.quantidade).toEqual({ todas: 3, atrasada: 2, aberta: 1, paga: 0 })
    expect(r.totalAtrasado).toBe(100)
  })
})
