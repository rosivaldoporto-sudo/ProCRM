interface PageResult {
  data: unknown
  error: unknown
  count?: number | null
}

const PAGE = 1000
const AT_ONCE = 4

/**
 * Lê uma consulta inteira, página por página. O Supabase corta cada
 * resposta (1.000 linhas por padrão) sem avisar. `max` limita o total; a consulta deve
 * trazer `count: 'exact'` e uma ordem estável.
 */
export async function fetchPages<T>(
  query: (from: number, to: number) => PromiseLike<PageResult>,
  max: number,
): Promise<{ rows: T[]; truncated: boolean }> {
  const read = async (from: number, to: number) => {
    const res = await query(from, to)
    if (res.error) throw res.error
    return { rows: (res.data ?? []) as T[], count: res.count ?? 0 }
  }
  const first = await read(0, Math.min(PAGE, max) - 1)
  const total = Math.min(first.count, max)
  // O servidor pode ter um corte menor que o nosso.
  const step = first.rows.length
  const pages: T[][] = [first.rows]
  if (step > 0) {
    const starts: number[] = []
    for (let from = step; from < total; from += step) starts.push(from)
    for (let i = 0; i < starts.length; i += AT_ONCE) {
      const batch = await Promise.all(
        starts
          .slice(i, i + AT_ONCE)
          .map((from) => read(from, Math.min(from + step, total) - 1)),
      )
      pages.push(...batch.map((b) => b.rows))
    }
  }
  return { rows: pages.flat(), truncated: first.count > max }
}
