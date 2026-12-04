// Wind History export / import: every History store plus the launch-site
// places with Fetch history on, as one JSON file. Pure.
import type { HistoryDump } from '../../db'

export const HISTORY_FILE_TYPE = 'ultrapilot-wind-history'
export const HISTORY_FILE_VERSION = 2

export interface HistoryFile extends HistoryDump {
  type: typeof HISTORY_FILE_TYPE
  version: number
  exportedAt: string
}

export function buildHistoryFile(dump: HistoryDump): HistoryFile {
  return { type: HISTORY_FILE_TYPE, version: HISTORY_FILE_VERSION, exportedAt: new Date().toISOString(), ...dump }
}

const KEYS = ['sites', 'limits', 'windows', 'actuals', 'forecasts', 'months'] as const

export function parseHistoryFile(text: string): HistoryDump {
  let raw: unknown
  try { raw = JSON.parse(text) } catch { throw new Error('Not a JSON file') }
  const obj = raw as Record<string, unknown>
  if (!obj || obj.type !== HISTORY_FILE_TYPE) throw new Error('Not an UltraPilot Wind History file')
  if (obj.version === 1) throw new Error('This file is from the earlier grouped version of Wind History and can’t be imported — backfill again instead')
  if (typeof obj.version !== 'number' || obj.version > HISTORY_FILE_VERSION) throw new Error(`Unsupported version: ${String(obj.version)}`)
  for (const k of KEYS) if (!Array.isArray(obj[k])) throw new Error(`Missing ${k}`)
  return Object.fromEntries(KEYS.map(k => [k, obj[k]])) as unknown as HistoryDump
}

export function historyFileSummary(d: HistoryDump): string {
  return `${d.sites.length} sites, ${d.actuals.length} days of actuals, ${d.forecasts.length} saved forecasts`
}
