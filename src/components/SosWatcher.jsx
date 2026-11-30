import { useEffect, useRef, useState } from 'react'
import api from '../api/axios'
import { beep } from '../utils/beep'

/**
 * Red banner shown on EVERY admin page while a driver SOS is open.
 * Silently does nothing for users who are not admin / principal / chairman (the API answers 403).
 * Put <SosWatcher /> once inside components/Layout.jsx.
 */
export default function SosWatcher() {
  const [s, setS] = useState(null)
  const lastId = useRef(null)
  const stopped = useRef(false)

  useEffect(() => {
    let timer
    const tick = async () => {
      if (stopped.current) return
      try {
        const { data } = await api.get('/driver/admin/summary')
        setS(data)
        if (data.latest_sos_id && data.latest_sos_id !== lastId.current) {
          if (lastId.current !== null) beep()          // not on the very first load
          lastId.current = data.latest_sos_id
        } else if (lastId.current === null) lastId.current = data.latest_sos_id || 0
      } catch (e) {
        if ([401, 403].includes(e?.response?.status)) stopped.current = true   // not an admin → stop polling
      }
      timer = setTimeout(tick, 12000)
    }
    tick()
    return () => clearTimeout(timer)
  }, [])

  if (!s || !s.open_sos) return null
  return (
    <a href="/safety-alerts" style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 9999, background: '#DC2626', color: '#fff', textAlign: 'center', padding: '10px 16px', fontWeight: 700, textDecoration: 'none', boxShadow: '0 2px 12px rgba(0,0,0,.3)' }}>
      🚨 {s.open_sos} open SOS alert{s.open_sos > 1 ? 's' : ''} from the school transport — click to respond
    </a>
  )
}