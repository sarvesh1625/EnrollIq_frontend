import { useState, useEffect } from 'react'
import api from '../api/axios'

const PERIODS = [
  ['today', 'Today'],
  ['week',  'Last 7 days'],
  ['month', 'This month'],
  ['year',  'This year'],
]
const SPLIT = [
  ['hot',  'Hot',  'var(--c-red)',   'var(--c-red-lt)'],
  ['warm', 'Warm', 'var(--c-amber)', 'var(--c-amber-lt)'],
  ['cold', 'Cold', 'var(--c-blue)',  'var(--c-blue-lt)'],
]

// New leads for today, the last 7 days, this month and this year (India time), split Hot / Warm / Cold.
export default function LeadPeriodCards() {
  const [periods, setPeriods] = useState(null)

  useEffect(() => {
    api.get('/leads/stats').then(r => setPeriods(r.data?.periods || null)).catch(() => {})
  }, [])

  if (!periods) return null
  return (
    <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(190px, 1fr))', gap:14, marginBottom:20 }}>
      {PERIODS.map(([key, label]) => {
        const p = periods[key] || { total:0, hot:0, warm:0, cold:0 }
        return (
          <div key={key} className="stat-card">
            <p className="label">{label}</p>
            <p className="font-serif text-3xl font-bold mt-1 text-ink" style={{ margin:'4px 0 10px' }}>
              {p.total} <span style={{ fontSize:12, fontWeight:500, color:'var(--c-muted)', fontFamily:'inherit' }}>{p.total === 1 ? 'lead' : 'leads'}</span>
            </p>
            <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
              {SPLIT.map(([k, name, c, bg]) => (
                <span key={k} style={{ fontSize:11, fontWeight:600, padding:'3px 8px', borderRadius:999, background:bg, color:c }}>
                  {p[k]} {name}
                </span>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}