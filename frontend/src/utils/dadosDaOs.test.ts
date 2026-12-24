import { describe, expect, it } from 'vitest'
import { anexosDoChamado, temFotoDoAtendimento } from './anexos'
import { escolherContrato, escolherEndereco } from './dadosDaOs'
import { FILTRO_VAZIO, filtrarOs, tecnicosDaLista } from './filtroOs'

const A = { address_pk: 1, address: 'Rua A', address_number: '10', address_neighborhood: 'Centro' }
const B = { address_pk: 2, address: 'Rua São José', address_number: '5', address_neighborhood: 'Sapé' }

describe('dados da OS no cadastro do cliente', () => {
  it('endereço: código, texto, texto da OS e presumido', () => {
    expect(escolherEndereco({ address_pk: 2 }, [A, B])).toEqual({ endereco: B, presumido: false })
    expect(escolherEndereco({ address_pk: 9, address: 'RUA SAO JOSE', address_number: '5', address_neighborhood: 'sape' }, [A, B]).endereco).toBe(B)
    expect(escolherEndereco({ address_pk: 9, address: 'Rua Z' }, [A, B])).toEqual({ endereco: null, presumido: false })
    expect(escolherEndereco({}, [A, B])).toEqual({ endereco: A, presumido: true })
    expect(escolherEndereco({}, [])).toEqual({ endereco: null, presumido: false })
  })

  it('contrato: nunca o de outra OS', () => {
    const c1 = { contract_pk: 1 }
    const c2 = { contract_pk: 2 }
    expect(escolherContrato({ contract_pk: 2 }, [c1, c2])).toBe(c2)
    expect(escolherContrato({ contract_pk: 9 }, [c1])).toBeNull()
    expect(escolherContrato({}, [c1])).toBe(c1)
    expect(escolherContrato({}, [c1, c2])).toBeNull()
  })
})

describe('anexos do chamado', () => {
  it('do cliente fica sem login e etapa da OS não é excluível', () => {
    const anexos = anexosDoChamado([
      { op_pk: 1, op_type: 0, op_file: 'a.jpg', user_username: 'Joao ' },
      { op_pk: 2, op_type: 0, op_file: 'b.jpg', user_username: 'joao', op_client: true },
      { op_pk: 3, op_type: 2, op_file: 'c.jpg', user_username: 'joao' },
    ])
    expect(anexos.map((a) => [a.login, a.excluivel])).toEqual([['joao', false], [null, true], ['joao', true]])
  })

  it('mais novos primeiro; foto antes do início não conta', () => {
    const anexos = anexosDoChamado([
      { op_pk: 1, op_file: 'a.jpg', op_date_create: '2026-12-20 10:00:00' },
      { op_pk: 2, op_desc: 'texto' },
      { op_pk: 3, op_file: 'b.pdf', op_date_create: '2026-12-23 10:00:00' },
    ])
    expect(anexos.map((a) => a.pk)).toEqual([3, 1])
    expect(temFotoDoAtendimento(anexos, '2026-12-23 09:00:00')).toBe(false)
    expect(temFotoDoAtendimento(anexos, '2026-12-20 09:59:00')).toBe(true)
  })
})

describe('técnico na lista de OS', () => {
  it('lista e filtra pelo responsável', () => {
    const ordens = [{ op_pk: 1, staff_username: 'pedro' }, { op_pk: 2, staff_username: 'ana' }, { op_pk: 3 }]
    expect(tecnicosDaLista(ordens)).toEqual(['ana', 'pedro'])
    expect(filtrarOs(ordens, { ...FILTRO_VAZIO, tecnico: 'ana' }).map((o) => o.op_pk)).toEqual([2])
  })
})
