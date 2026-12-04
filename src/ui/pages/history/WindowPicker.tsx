import { useHistoryStore } from '../../../state/history-store'
import { useHistoryContext } from '../../hooks/useHistoryContext'
import { Chips } from './history-ui'
import { effectivePick } from '../../../data/logic/history/view'

/** Which window Year / Month colour by; "Any" shows the best. */
export function WindowPicker({ allowAny }: { allowAny?: boolean }) {
  const { windowPick, setSetting } = useHistoryStore()
  const ctx = useHistoryContext()
  // One window: nothing to pick
  if (ctx.windows.length < 2) return null
  const value = effectivePick(ctx, windowPick)
  return (
    <div style={{ marginBottom: '10px' }}>
      <Chips value={value}
        options={[...ctx.windows.map(w => ({ value: w.id, label: w.name })), ...(allowAny ? [{ value: 'any', label: 'Any window' }] : [])]}
        onChange={v => setSetting('windowPick', v)} />
    </div>
  )
}
