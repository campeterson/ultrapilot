import { useRef, useState } from 'react'
import { theme } from '../../theme'
import { useHistoryStore } from '../../../state/history-store'
import type { HistoryDump } from '../../../data/db'
import { buttonStyle } from '../plan/plan-styles'
import { note } from './history-ui'

/** Export / Import / Delete all for Wind History (Fetch-history sites,
 *  limits, windows, actuals, forecasts, months). */
export function HistoryDataControls() {
  const { exportData, readImport, applyImport, clearAll, message } = useHistoryStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ summary: string; dump: HistoryDump } | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try { setPending(await readImport(f)); setStatus(null) } catch (err) { setStatus(`Import failed: ${(err as Error).message}`) }
  }

  const row: React.CSSProperties = { display: 'flex', gap: '6px', marginTop: '8px' }
  return (
    <div>
      <input ref={fileRef} type="file" accept=".json,application/json" onChange={handleFile} style={{ display: 'none' }} />
      <div style={row}>
        <button onClick={() => exportData()} style={{ ...buttonStyle(), flex: 1 }}>Export JSON</button>
        <button onClick={() => fileRef.current?.click()} style={{ ...buttonStyle(), flex: 1 }}>Import JSON</button>
      </div>
      {pending && (
        <div style={{ marginTop: '8px', fontSize: theme.size.small }}>
          Replace all Wind History data with {pending.summary}? Launch sites in the file are added to Places (or get Fetch history on if already here); other sites get it turned off.
          <div style={row}>
            <button onClick={() => setPending(null)} style={{ ...buttonStyle(), flex: 1 }}>Cancel</button>
            <button onClick={async () => { await applyImport(pending.dump); setPending(null); setStatus('Imported.') }} style={{ ...buttonStyle(true), flex: 1 }}>Replace</button>
          </div>
        </div>
      )}
      {confirmClear ? (
        <div style={{ marginTop: '8px', fontSize: theme.size.small }}>
          Delete every limit, window, actual and saved forecast? Launch sites keep Fetch history on.
          <div style={row}>
            <button onClick={() => setConfirmClear(false)} style={{ ...buttonStyle(), flex: 1 }}>Cancel</button>
            <button onClick={async () => { await clearAll(); setConfirmClear(false); setStatus('Deleted.') }} style={{ ...buttonStyle(), flex: 1, color: theme.colors.red }}>Delete all</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setConfirmClear(true)} style={{ ...buttonStyle(), width: '100%', marginTop: '8px', color: theme.colors.dim }}>Delete all history data…</button>
      )}
      {(status || message) && <div style={{ ...note, marginTop: '6px', color: theme.colors.light }}>{status ?? message}</div>}
    </div>
  )
}
