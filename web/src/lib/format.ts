const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" })
const longFormat = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Jakarta" })
const isoFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" })

export const day = (value: string) => dayFormat.format(new Date(value))
export const longDay = (value: string) => longFormat.format(new Date(value))

/** A date as 2027-01-12 in Surabaya, some days from now. */
export const isoDay = (ahead = 0) => isoFormat.format(Date.now() + ahead * 86_400_000)

export const percent = (part: number, whole = 1) => (whole ? Math.round((part / whole) * 100) : 0)

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

/** Reads 12, 0:12 or 1:02:03 as seconds. Empty text means no time. */
export function readClock(text: string) {
  const parts = text.trim().replace(",", ".").split(":")
  if (!text.trim()) return null
  const seconds = parts.reduce((sum, part) => sum * 60 + Number(part), 0)
  return parts.length <= 3 && Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined
}

export const writeClock = (seconds: number | null) => {
  if (seconds === null) return ""
  const rest = Math.round((seconds % 60) * 10) / 10
  return `${Math.floor(seconds / 60)}:${rest < 10 ? "0" : ""}${rest}`
}

export function length(seconds: number | null) {
  if (!seconds) return ""
  return seconds < 60 ? `${Math.round(seconds)} sec` : `${Math.round(seconds / 60)} min`
}

export function ago(value: string) {
  const seconds = (Date.now() - new Date(value).getTime()) / 1000
  if (seconds < 45) return "now"
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} min ago`
  if (seconds < 86_400) return `${Math.round(seconds / 3600)} h ago`
  const days = Math.round(seconds / 86_400)
  return days === 1 ? "yesterday" : `${days} days ago`
}

export const inDays = (n: number) => (n <= 0 ? "now" : n === 1 ? "tomorrow" : `in ${n} days`)

export function groupBy<T, K>(items: T[], keyOf: (item: T) => K) {
  const groups = new Map<K, T[]>()
  for (const item of items) {
    const name = keyOf(item)
    const list = groups.get(name)
    if (list) list.push(item)
    else groups.set(name, [item])
  }
  return [...groups]
}
