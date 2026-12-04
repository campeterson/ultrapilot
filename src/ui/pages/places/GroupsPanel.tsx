import { useState } from 'react'
import { theme } from '../../theme'
import { usePlacesStore } from '../../../state/places-store'
import { coordinateError } from '../../../data/logic/plan-logic'
import { groupPoint } from '../../../data/logic/history/sites'
import type { SiteGroup } from '../../../data/models'
import { buttonStyle, chipStyle, inputStyle, labelStyle, sectionTitle } from '../plan/plan-styles'

/** Groups (towns) for Wind History: create, rename, weather point, delete.
 *  Sites join a group from their place form (type Launch site). */
export function GroupsPanel() {
  const { groups, launchSites, saveGroup, removeGroup } = usePlacesStore()
  const [editing, setEditing] = useState<SiteGroup | 'new' | null>(null)

  return (
    <div>
      <div style={sectionTitle}>Launch-site groups · {groups.length}</div>
      <div style={{ fontSize: theme.size.tiny, color: theme.colors.dim, lineHeight: 1.4, marginBottom: '6px' }}>
        A group is a place, usually a town, holding launch sites close together. Wind History fetches weather once per group
        (at the average of its sites, or a point you set) and asks “could I have flown from any site in it?”.
      </div>
      {groups.map(g => {
        const sites = launchSites.filter(s => s.groupId === g.id)
        const p = groupPoint(g, sites)
        return (
          <div key={g.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', borderTop: `1px solid ${theme.colors.darkBorder}`, padding: '4px 0' }}>
            <span style={{ width: 14, height: 14, borderRadius: '50%', background: g.color, flexShrink: 0 }} />
            <button onClick={() => setEditing(g)} style={{ flex: 1, minWidth: 0, minHeight: theme.tapTarget, background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer', padding: 0, fontFamily: theme.font.primary }}>
              <div style={{ color: theme.colors.cream, fontSize: theme.size.body }}>{g.name}</div>
              <div style={{ color: theme.colors.dim, fontSize: theme.size.tiny, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {sites.length ? sites.map(s => s.name).join(', ') : 'No sites yet — set a launch site’s group'}
                {p ? ` · wx ${p.lat.toFixed(3)}, ${p.lon.toFixed(3)}${g.lat == null ? ' (avg)' : ''}` : ''}
              </div>
            </button>
          </div>
        )
      })}
      <button onClick={() => setEditing('new')} style={{ ...buttonStyle(), width: '100%', marginTop: '8px' }}>+ New group</button>
      {editing && (
        <GroupForm group={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)}
          onSave={async g => { await saveGroup(g); setEditing(null) }}
          onDelete={editing !== 'new' ? async () => { await removeGroup(editing.id); setEditing(null) } : undefined} />
      )}
    </div>
  )
}

function GroupForm({ group, onClose, onSave, onDelete }: {
  group?: SiteGroup
  onClose: () => void
  onSave: (g: { id?: string; name: string; lat: number | null; lon: number | null }) => Promise<void>
  onDelete?: () => Promise<void>
}) {
  const [name, setName] = useState(group?.name ?? '')
  const [custom, setCustom] = useState(group?.lat != null)
  const [lat, setLat] = useState(group?.lat != null ? group.lat.toFixed(5) : '')
  const [lon, setLon] = useState(group?.lon != null ? group.lon.toFixed(5) : '')
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)

  async function save() {
    if (!name.trim()) { setError('Name is required'); return }
    let la: number | null = null, lo: number | null = null
    if (custom) {
      la = parseFloat(lat); lo = parseFloat(lon)
      const err = coordinateError(la, lo)
      if (err) { setError(err); return }
    }
    await onSave({ id: group?.id, name: name.trim(), lat: la, lon: lo })
  }

  return (
    <div onClick={onClose}
      style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: theme.screenBottom, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 400 }}>
      <div onClick={e => e.stopPropagation()}
        style={{ background: theme.colors.darkCard, border: `1px solid ${theme.colors.darkBorder}`, borderRadius: '16px', padding: '20px', width: 'min(340px, calc(100vw - 32px))', fontFamily: theme.font.primary, boxSizing: 'border-box', maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ fontSize: '15px', fontWeight: 700, color: theme.colors.cream, marginBottom: '14px' }}>{group ? 'Edit group' : 'New group'}</div>
        <label style={labelStyle}>Name (e.g. a town)</label>
        <input style={inputStyle} value={name} onChange={e => setName(e.target.value)} autoFocus placeholder="Logan" />
        <label style={{ ...labelStyle, marginTop: '10px' }}>Weather point</label>
        <div style={{ display: 'flex', gap: '6px' }}>
          <button style={chipStyle(!custom)} onClick={() => setCustom(false)}>Average of sites</button>
          <button style={chipStyle(custom)} onClick={() => setCustom(true)}>Set point</button>
        </div>
        {custom && (
          <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
            <div style={{ flex: 1 }}><label style={labelStyle}>Latitude</label><input style={inputStyle} value={lat} onChange={e => setLat(e.target.value)} inputMode="decimal" /></div>
            <div style={{ flex: 1 }}><label style={labelStyle}>Longitude</label><input style={inputStyle} value={lon} onChange={e => setLon(e.target.value)} inputMode="decimal" /></div>
          </div>
        )}
        <div style={{ fontSize: theme.size.tiny, color: theme.colors.dim, marginTop: '6px', lineHeight: 1.4 }}>
          HRRR cells are 3 km, so sites in one town share model wind closely. A site on a different valley floor or bench can use its own point (in its place form).
        </div>
        {error && <div style={{ color: theme.colors.red, fontSize: theme.size.small, marginTop: '8px' }}>{error}</div>}
        <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
          <button onClick={onClose} style={{ ...buttonStyle(), flex: 1 }}>Cancel</button>
          <button onClick={save} style={{ ...buttonStyle(true), flex: 1 }}>Save</button>
        </div>
        {onDelete && (confirm ? (
          <div style={{ marginTop: '10px', fontSize: theme.size.small, color: theme.colors.light }}>
            Delete this group? Its launch sites stay, ungrouped; stored history for its point is kept.
            <div style={{ display: 'flex', gap: '10px', marginTop: '8px' }}>
              <button onClick={() => setConfirm(false)} style={{ ...buttonStyle(), flex: 1 }}>Cancel</button>
              <button onClick={onDelete} style={{ ...buttonStyle(), flex: 1, color: theme.colors.red }}>Delete</button>
            </div>
          </div>
        ) : (
          <button onClick={() => setConfirm(true)} style={{ ...buttonStyle(), width: '100%', marginTop: '10px', color: theme.colors.dim }}>Delete group…</button>
        ))}
      </div>
    </div>
  )
}
