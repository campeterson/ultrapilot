import { theme } from '../../theme'
import type { Verdict } from '../../../data/logic/history/verdict'
import { chipStyle } from '../plan/plan-styles'

export const VERDICT_LABEL: Record<Verdict, string> = { green: 'Flyable', yellow: 'Marginal', red: 'No-go', grey: 'No data' }

export function verdictColor(v: Verdict): string {
  return theme.colors.verdict[v]
}

export function VerdictDot({ v, size = 12, title }: { v: Verdict; size?: number; title?: string }) {
  return (
    <span title={title ?? VERDICT_LABEL[v]} aria-label={VERDICT_LABEL[v]}
      style={{ display: 'inline-block', width: size, height: size, borderRadius: '50%', flexShrink: 0, background: verdictColor(v),
        border: v === 'grey' ? `1px solid ${theme.colors.darkBorder}` : 'none' }} />
  )
}

/** A row of chips acting as a segmented control. */
export function Chips<T extends string | number>({ value, options, onChange }: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
      {options.map(o => (
        <button key={String(o.value)} onClick={() => onChange(o.value)} style={chipStyle(o.value === value)}>{o.label}</button>
      ))}
    </div>
  )
}

/** ‹ title › navigation row. */
export function Stepper({ title, onPrev, onNext, onTitle }: { title: string; onPrev: () => void; onNext: () => void; onTitle?: () => void }) {
  const arrow: React.CSSProperties = {
    minWidth: theme.tapTarget, minHeight: theme.tapTarget, borderRadius: '8px', border: `1px solid ${theme.colors.darkBorder}`,
    background: 'none', color: theme.colors.light, fontSize: '20px', cursor: 'pointer', fontFamily: theme.font.primary,
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
      <button onClick={onPrev} aria-label="Previous" style={arrow}>‹</button>
      <button onClick={onTitle} disabled={!onTitle}
        style={{ flex: 1, minHeight: theme.tapTarget, background: 'none', border: 'none', color: theme.colors.cream, fontWeight: 700,
          fontSize: theme.size.body, fontFamily: theme.font.primary, cursor: onTitle ? 'pointer' : 'default' }}>
        {title}
      </button>
      <button onClick={onNext} aria-label="Next" style={arrow}>›</button>
    </div>
  )
}

export const note: React.CSSProperties = { fontSize: theme.size.tiny, color: theme.colors.dim, lineHeight: 1.4 }
