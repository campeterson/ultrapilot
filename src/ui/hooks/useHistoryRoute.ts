import { useEffect } from 'react'
import { useHistoryStore } from '../../state/history-store'
import { historyHash, isHistoryHash, parseHistoryHash } from '../../data/logic/history/route'

const thisYear = () => new Date().getFullYear()
const clearHash = () => history.replaceState(null, '', window.location.pathname + window.location.search)

/**
 * Keeps the URL in step with Wind History: #/history/… opens the section on
 * the named screen (on load, or when the hash changes — e.g. Back), and while
 * the section is open each screen change is a history entry. Leaving the
 * section clears the hash.
 */
export function useHistoryRoute(open: boolean, openSection: () => void) {
  // Hash → section + screen
  useEffect(() => {
    const apply = () => {
      const r = parseHistoryHash(window.location.hash, thisYear())
      if (!r) return
      useHistoryStore.getState().setRoute(r)
      openSection()
    }
    apply()
    window.addEventListener('hashchange', apply)
    return () => window.removeEventListener('hashchange', apply)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Screen → hash, while open
  const route = useHistoryStore(s => s.route)
  useEffect(() => {
    if (!open) {
      if (isHistoryHash(window.location.hash)) clearHash()
      return
    }
    const want = historyHash(route)
    if (window.location.hash !== want) history.pushState(null, '', want)
  }, [open, route])
}
