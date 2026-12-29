import type { DayPoint, HeroMetric } from '@/lib/dashboard/types'

// A trama: as curvas de recebidas e enviadas com fios trançados entre
// elas, desenhada em canvas. Fora do React porque redesenha a cada quadro.

/** Distância entre a borda e o primeiro dia. */
export const TRAMA_PAD = 22
const STEP = 3
const DURATION = 620

interface Shape {
  /** Curvas prontas para desenhar, um ponto a cada STEP pixels. */
  upper: number[]
  lower: number[]
  /** Altura exata em cada dia, para o cursor. */
  upperAt: number[]
  lowerAt: number[]
}

export interface CursorPosition {
  x: number
  upper: number
  lower: number
}

/** Passa por todos os dias sem inventar picos (cúbica monotônica). */
export function smooth(xs: number[], ys: number[], step: number): number[] {
  const n = xs.length
  const d: number[] = []
  const m: number[] = []
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i])
  m[0] = d[0]
  m[n - 1] = d[n - 2]
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2
  for (let i = 0; i < n - 1; i++) {
    if (!d[i]) {
      m[i] = m[i + 1] = 0
      continue
    }
    const a = m[i] / d[i]
    const b = m[i + 1] / d[i]
    const s = a * a + b * b
    if (s > 9) {
      const t = 3 / Math.sqrt(s)
      m[i] = t * a * d[i]
      m[i + 1] = t * b * d[i]
    }
  }
  const out: number[] = []
  let i = 0
  for (let x = xs[0]; x <= xs[n - 1] + 0.01; x += step) {
    while (i < n - 2 && x > xs[i + 1]) i++
    const h = xs[i + 1] - xs[i]
    const t = Math.min(1, (x - xs[i]) / h)
    const t2 = t * t
    const t3 = t2 * t
    out.push(
      (2 * t3 - 3 * t2 + 1) * ys[i] +
        (t3 - 2 * t2 + t) * h * m[i] +
        (-2 * t3 + 3 * t2) * ys[i + 1] +
        (t3 - t2) * h * m[i + 1],
    )
  }
  return out
}

export function createTrama(canvas: HTMLCanvasElement) {
  let days: DayPoint[] = []
  let metric: HeroMetric = 'all'
  let active: number | null = null
  let width = 0
  let height = 0
  let phase = 0
  let frame = 0
  let current: Shape | null = null
  let target: Shape | null = null

  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

  function colors() {
    const css = getComputedStyle(canvas)
    const read = (name: string) => css.getPropertyValue(name).trim()
    return {
      incoming: read('--success'),
      outgoing: read('--warning'),
      contacts: read('--info'),
    }
  }

  const xAt = (i: number) =>
    TRAMA_PAD + (i * (width - 2 * TRAMA_PAD)) / Math.max(1, days.length - 1)

  function measure() {
    const k = Math.min(2, window.devicePixelRatio || 1)
    width = canvas.clientWidth
    height = canvas.clientHeight
    canvas.width = Math.round(width * k)
    canvas.height = Math.round(height * k)
    canvas.getContext('2d')?.setTransform(k, 0, 0, k, 0, 0)
  }

  function shape(): Shape {
    const a = days.map((d) => (metric === 'all' ? d.incoming : d[metric]))
    const b = days.map((d) => (metric === 'all' ? d.outgoing : 0))
    const top = Math.max(...a, ...b, 1)
    const y = (v: number) => 14 + (1 - v / top) * (height - 28)
    const xs = days.map((_, i) => xAt(i))
    const upperAt = a.map(y)
    const lowerAt = b.map(y)
    return {
      upper: smooth(xs, upperAt, STEP),
      lower: smooth(xs, lowerAt, STEP),
      upperAt,
      lowerAt,
    }
  }

  function paint() {
    const x = canvas.getContext('2d')
    if (!x || !current || !width) return
    const F = current
    const C = colors()
    const n = F.upper.length
    const both = metric === 'all'
    x.clearRect(0, 0, width, height)

    const at = (i: number) => (F.upper[i] <= F.lower[i] ? C.incoming : C.outgoing)
    let ink: string | CanvasGradient = both ? C.incoming : C[metric as keyof typeof C]
    if (both) {
      // A cor do trançado é a de quem está por cima em cada trecho.
      const g = x.createLinearGradient(TRAMA_PAD, 0, width - TRAMA_PAD, 0)
      let last = ''
      for (let i = 0; i < n; i++) {
        const c = at(i)
        if (c === last) continue
        const p = Math.min(1, i / Math.max(1, n - 1))
        if (last) g.addColorStop(p, last)
        g.addColorStop(p, c)
        last = c
      }
      ink = g
    }

    const strands = both ? 15 : 19
    const turns = Math.max(2, width / 190)
    const weave = (alpha: number, line: number, color: string | CanvasGradient) => {
      x.strokeStyle = color
      x.globalAlpha = alpha
      x.lineWidth = line
      x.beginPath()
      for (const s of [1, -1]) {
        for (let k = 0; k < strands; k++) {
          const f0 = (Math.PI * 2 * k) / strands
          for (let i = 0; i < n; i++) {
            const mid = (F.upper[i] + F.lower[i]) / 2
            const half = (F.lower[i] - F.upper[i]) / 2
            const a = f0 + s * ((i / n) * turns * Math.PI * 2 + phase)
            const y = mid - half * (0.86 * Math.sin(a) + 0.14 * Math.sin(3 * a + s))
            if (i) x.lineTo(TRAMA_PAD + i * STEP, y)
            else x.moveTo(TRAMA_PAD, y)
          }
        }
      }
      x.stroke()
    }
    weave(active === null ? 0.5 : 0.3, 0.7, ink)

    if (active !== null) {
      // O dia escolhido acende, sem borda.
      const cx = xAt(active)
      const reach = Math.max(36, (width / Math.max(1, days.length)) * 1.3)
      const j = Math.max(0, Math.min(n - 1, Math.round((cx - TRAMA_PAD) / STEP)))
      const c = both ? at(j) : (ink as string)
      const light = x.createLinearGradient(cx - reach, 0, cx + reach, 0)
      light.addColorStop(0, `${c}00`)
      light.addColorStop(0.5, c)
      light.addColorStop(1, `${c}00`)
      x.save()
      x.beginPath()
      x.rect(cx - reach, 0, reach * 2, height)
      x.clip()
      weave(0.85, 0.9, light)
      x.restore()
    }

    const line = (ys: number[], color: string) => {
      x.strokeStyle = color
      x.globalAlpha = 1
      x.lineWidth = 2
      x.lineJoin = 'round'
      x.beginPath()
      ys.forEach((y, i) =>
        i ? x.lineTo(TRAMA_PAD + i * STEP, y) : x.moveTo(TRAMA_PAD, y),
      )
      x.stroke()
    }
    if (both) line(F.lower, C.outgoing)
    line(F.upper, both ? C.incoming : (ink as string))
  }

  function animate(from: Shape) {
    cancelAnimationFrame(frame)
    const to = target!
    if (calm() || from.upper.length !== to.upper.length) {
      current = to
      paint()
      return
    }
    const t0 = performance.now()
    const phase0 = phase
    const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i] - v) * k)
    const step = (t: number) => {
      const p = Math.max(0, Math.min(1, (t - t0) / DURATION))
      const k = 1 - Math.pow(1 - p, 4)
      phase = phase0 + k * 1.4
      current = {
        ...to,
        upper: mix(from.upper, to.upper, k),
        lower: mix(from.lower, to.lower, k),
      }
      paint()
      if (p < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
  }

  return {
    /** Troca os dados ou a medida, com a curva deslizando até o novo lugar. */
    show(nextDays: DayPoint[], nextMetric: HeroMetric) {
      days = nextDays
      metric = nextMetric
      measure()
      if (!width || days.length < 2) return
      target = shape()
      const flat = target.upper.map((y, i) => (y + target!.lower[i]) / 2)
      animate(current ?? { ...target, upper: flat, lower: flat })
    },
    /** Redesenha no tamanho ou no tema atuais, sem animação. */
    refresh() {
      if (days.length < 2) return
      cancelAnimationFrame(frame)
      measure()
      if (!width) return
      target = current = shape()
      paint()
    },
    highlight(i: number | null) {
      active = i
      if (current) paint()
    },
    /** Torce os fios enquanto o dedo ou o mouse anda. */
    twist(dx: number) {
      if (calm()) return
      phase += dx / 60
      if (current) paint()
    },
    indexAt(x: number) {
      const n = days.length
      const i = Math.round(((x - TRAMA_PAD) / (width - 2 * TRAMA_PAD)) * (n - 1))
      return Math.max(0, Math.min(n - 1, i))
    },
    position(i: number): CursorPosition | null {
      if (!target || i >= days.length) return null
      return { x: xAt(i), upper: target.upperAt[i], lower: target.lowerAt[i] }
    },
    destroy() {
      cancelAnimationFrame(frame)
    },
  }
}

export type Trama = ReturnType<typeof createTrama>
