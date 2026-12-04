// #/history/… hash routes for Wind History. Pure.
//   #/history            year (this year)
//   #/history/2026       year
//   #/history/2026-11    month
//   #/history/2026-11-03 day
//   #/history/settings

/** Which History screen is showing. */
export type HistoryRoute =
  | { level: 'year'; year: number }
  | { level: 'month'; month: string }
  | { level: 'day'; date: string }
  | { level: 'settings' }

export const HISTORY_HASH = '#/history'

export function isHistoryHash(hash: string): boolean {
  return hash === HISTORY_HASH || hash.startsWith(`${HISTORY_HASH}/`)
}

export function parseHistoryHash(hash: string, thisYear: number): HistoryRoute | null {
  if (!isHistoryHash(hash)) return null
  const rest = hash.slice(HISTORY_HASH.length + 1)
  if (rest === 'settings') return { level: 'settings' }
  if (/^\d{4}-\d{2}-\d{2}$/.test(rest)) return { level: 'day', date: rest }
  if (/^\d{4}-\d{2}$/.test(rest)) return { level: 'month', month: rest }
  if (/^\d{4}$/.test(rest)) return { level: 'year', year: Number(rest) }
  return { level: 'year', year: thisYear }
}

export function historyHash(r: HistoryRoute): string {
  switch (r.level) {
    case 'year': return `${HISTORY_HASH}/${r.year}`
    case 'month': return `${HISTORY_HASH}/${r.month}`
    case 'day': return `${HISTORY_HASH}/${r.date}`
    case 'settings': return `${HISTORY_HASH}/settings`
  }
}
