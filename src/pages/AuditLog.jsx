import { useState, useEffect, useCallback } from 'react'
import Layout from '../components/Layout'
import api from '../api/axios'

/* EnrollIQ — Audit log (who changed what, when). Admin / chairman / principal only. */

const VERB = { POST: 'Added', PUT: 'Changed', PATCH: 'Changed', DELETE: 'Deleted' }
const VERB_STYLE = {
  POST:   { bg: 'var(--c-blue-lt)',  c: 'var(--c-blue)' },
  PUT:    { bg: 'var(--c-amber-lt)', c: 'var(--c-amber)' },
  PATCH:  { bg: 'var(--c-amber-lt)', c: 'var(--c-amber)' },
  DELETE: { bg: 'var(--c-red-lt)',   c: 'var(--c-red)' },
}
const when = (d) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const whenFull = (d) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
const nice = (k) => String(k).replace(/_/g, ' ').replace(/^./, (m) => m.toUpperCase())
const show = (v) => (v !== null && typeof v === 'object' ? (Array.isArray(v) ? v.map(show).join(', ') : JSON.stringify(v)) : String(v))
const parse = (s) => { try { const o = JSON.parse(s || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {} } catch { return {} } }

export default function AuditLog() {
  const [data, setData]   = useState({ rows: [], total: 0, pages: 1, entities: [], entity_labels: {}, users: [] })
  const [f, setF]         = useState({ entity: '', user: '', method: '', from: '', to: '', q: '' })
  const [page, setPage]   = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [open, setOpen]   = useState(null)
  const [raw, setRaw]     = useState(false)
  const set = (k) => (e) => { setF((p) => ({ ...p, [k]: e.target.value })); setPage(1) }

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const params = { page }; Object.entries(f).forEach(([k, v]) => { if (v) params[k] = v })
      const r = await api.get('/audit', { params }); setData(r.data)
    } catch (e) { setError(e.response?.data?.message || 'Could not load the audit log') }
    finally { setLoading(false) }
  }, [f, page])
  useEffect(() => { const t = setTimeout(load, f.q ? 400 : 0); return () => clearTimeout(t) }, [load]) // eslint-disable-line

  const toggle = (id) => { setOpen(open === id ? null : id); setRaw(false) }
  const labels = data.entity_labels || {}

  return (
    <Layout>
      <div className="page">
        <div className="page-head">
          <div>
            <h1 className="font-serif text-2xl lg:text-3xl font-bold text-ink">Audit log</h1>
            <p className="text-gray-400 text-sm mt-1">Every change made in the system — who did it and when. {data.total ? `${data.total} entries` : ''}</p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
          <input className="input" style={{ flex: 1, minWidth: 180 }} placeholder="Search name, area or details…" value={f.q} onChange={set('q')} />
          <select className="input" style={{ width: 160 }} value={f.entity} onChange={set('entity')}>
            <option value="">All areas</option>{data.entities.map((e) => <option key={e} value={e}>{labels[e] || e}</option>)}
          </select>
          <select className="input" style={{ width: 160 }} value={f.user} onChange={set('user')}>
            <option value="">All people</option>{data.users.map((u) => <option key={u.user_id} value={u.user_id}>{u.user_name}</option>)}
          </select>
          <select className="input" style={{ width: 130 }} value={f.method} onChange={set('method')}>
            <option value="">All actions</option><option value="POST">Added</option><option value="PUT">Changed</option><option value="DELETE">Deleted</option>
          </select>
          <input className="input" type="date" style={{ width: 150 }} value={f.from} onChange={set('from')} title="From" />
          <input className="input" type="date" style={{ width: 150 }} value={f.to} onChange={set('to')} title="To" />
        </div>

        {error && <div className="card" style={{ color: 'var(--c-red)', fontSize: 13, marginBottom: 12 }}>{error}</div>}
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          {loading ? <div style={{ textAlign: 'center', padding: 48, color: 'var(--c-muted)' }}>Loading…</div>
          : data.rows.length === 0 ? (
            <div className="empty-state"><div className="empty-icon">🧾</div><p className="empty-title">No entries</p><p className="empty-sub">{Object.values(f).some(Boolean) ? 'Nothing matches these filters.' : 'Changes made from now on will appear here.'}</p></div>
          ) : data.rows.map((r, i) => {
            const st = VERB_STYLE[r.method] || VERB_STYLE.POST
            const isOpen = open === r.id
            const d = parse(r.details)
            const keys = Object.keys(d)
            return (
              <div key={r.id} onClick={() => toggle(r.id)} style={{ padding: '12px 20px', cursor: 'pointer', borderBottom: i < data.rows.length - 1 ? '1px solid #faf9f7' : 'none' }}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span className="badge" style={{ background: st.bg, color: st.c, minWidth: 74, textAlign: 'center' }}>{VERB[r.method] || r.method}</span>
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: 'var(--c-ink)' }}>{r.action || r.path}{r.entity_id ? <span style={{ fontWeight: 400, color: 'var(--c-muted)' }}>{`  #${r.entity_id}`}</span> : null}</p>
                    <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--c-muted)' }}>
                      {r.user_name || 'Unknown'} · {r.role}{r.summary ? ` — ${r.summary}` : ''}
                    </p>
                  </div>
                  <span style={{ fontSize: 12, color: 'var(--c-muted)' }}>{when(r.created_at)}</span>
                </div>

                {isOpen && (
                  <div onClick={(e) => e.stopPropagation()} style={{ margin: '10px 0 0', padding: '10px 12px', background: 'var(--c-surface-2)', borderRadius: 8, fontSize: 12.5, cursor: 'default' }}>
                    {keys.length === 0 ? <p style={{ margin: 0, color: 'var(--c-muted)' }}>No extra details were recorded for this change.</p> : raw ? (
                      <pre style={{ margin: 0, fontSize: 11.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 260, overflow: 'auto' }}>{JSON.stringify(d, null, 2)}</pre>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(110px, max-content) 1fr', gap: '4px 16px' }}>
                        {keys.map((k) => (<div key={k} style={{ display: 'contents' }}><span style={{ color: 'var(--c-muted)' }}>{nice(k)}</span><span style={{ color: 'var(--c-ink)', wordBreak: 'break-word' }}>{show(d[k])}</span></div>))}
                      </div>
                    )}
                    <p style={{ margin: '10px 0 0', fontSize: 11.5, color: 'var(--c-muted)', display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
                      <span>{whenFull(r.created_at)}</span>
                      <span>IP {r.ip || '—'}</span>
                      <span>Result {r.status >= 200 && r.status < 300 ? 'OK' : r.status}</span>
                      <span style={{ fontFamily: 'monospace' }}>{r.method} {r.path}</span>
                      {keys.length > 0 && <button type="button" onClick={() => setRaw(!raw)} style={{ background: 'none', border: 'none', color: 'var(--c-brand)', cursor: 'pointer', fontSize: 11.5, padding: 0 }}>{raw ? 'Show as list' : 'Show raw data'}</button>}
                    </p>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {data.pages > 1 && (
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', alignItems: 'center', marginTop: 16 }}>
            <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Newer</button>
            <span className="text-xs text-gray-400">Page {page} of {data.pages}</span>
            <button className="btn-ghost" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Older →</button>
          </div>
        )}
      </div>
    </Layout>
  )
}