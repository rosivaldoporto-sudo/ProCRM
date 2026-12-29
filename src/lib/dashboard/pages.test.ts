import { describe, expect, it, vi } from 'vitest'

import { fetchPages } from './pages'

/** Imita o servidor, que corta cada resposta em `cap` linhas. */
const server = (total: number, cap = 1000) =>
  vi.fn(async (from: number, to: number) => ({
    data: Array.from(
      { length: Math.max(0, Math.min(to + 1, total, from + cap) - from) },
      (_, i) => from + i,
    ),
    error: null,
    count: total,
  }))

describe('fetchPages', () => {
  it('lê além do limite de 1.000 linhas, sem repetir nem pular', async () => {
    const { rows, truncated } = await fetchPages<number>(server(2500), 20_000)
    expect(rows).toEqual(Array.from({ length: 2500 }, (_, i) => i))
    expect(truncated).toBe(false)
  })

  it('respeita um corte menor do servidor', async () => {
    const { rows } = await fetchPages<number>(server(1200, 500), 20_000)
    expect(rows).toHaveLength(1200)
  })

  it('para no máximo e avisa', async () => {
    const { rows, truncated } = await fetchPages<number>(server(9000), 2500)
    expect(rows).toHaveLength(2500)
    expect(truncated).toBe(true)
  })

  it('faz uma consulta só quando não há nada', async () => {
    const query = server(0)
    expect(await fetchPages(query, 100)).toEqual({ rows: [], truncated: false })
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('repassa o erro', async () => {
    const error = new Error('falhou')
    await expect(fetchPages(async () => ({ data: null, error }), 10)).rejects.toBe(error)
  })
})
