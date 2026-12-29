/** Duração curta: "40 s", "12 min", "3,5 h", "2 dias". */
export function formatMinutes(minutes: number): string {
  if (minutes < 1) return `${Math.max(1, Math.round(minutes * 60))} s`
  if (minutes < 60) return `${Math.round(minutes)} min`
  const hours = minutes / 60
  if (hours < 24) {
    return `${hours.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`
  }
  const days = Math.round(hours / 24)
  return `${days} ${days === 1 ? 'dia' : 'dias'}`
}
