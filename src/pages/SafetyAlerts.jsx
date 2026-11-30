import { useState, useEffect, useRef, useCallback } from 'react'
import Layout from '../components/Layout'
import api from '../api/axios'
import { beep } from '../utils/beep'

const A = {
  list:     () => api.get('/driver/admin/incidents'),
  changes:  () => api.get('/driver/admin/route-changes'),
  summary:  () => api.get('/driver/admin/summary'),
  setState: (id, status) => api.post(`/driver/admin/incidents/${id}/status`, { status }),
  decide:   (id, status) => api.post(`/driver/admin/route-changes/${id}/decide`, { status }),
}
const STATE = { Open: 'bg-red-50 text-red-600', Acknowledged: 'bg-amber-50 text-amber-700', Resolved: 'bg-green-50 text-green-700', Pending: 'bg-amber-50 text-amber-700', Approved: 'bg-green-50 text-green-700', Rejected: 'bg-gray-100 text-gray-500' }

const ago = (iso) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}
const mapUrl = (r) => (r.latitude && r.longitude ? `https://www.google.com/maps?q=${r.latitude},${r.longitude}` : r.location_text ? `https://www.google.com/maps/search/${encodeURIComponent(r.location_text)}` : null)

export default function SafetyAlerts() {
  const [tab, setTab] = useState('incidents')
  const [kind, setKind] = useState('all')
  const [status, setStatus] = useState('Open')
  const [items, setItems] = useState([])
  const [changes, setChanges] = useState([])
  const [sum, setSum] = useState({ open_sos: 0, open_breakdowns: 0, pending_changes: 0 })
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [toast, setToast] = useState('')
  const [busy, setBusy] = useState(null)
  const seen = useRef(null)

  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 2500) }
  const load = useCallback(async () => {
    try {
      const [a, b, c] = await Promise.all([A.list(), A.changes(), A.summary()])
      setItems(a.data); setChanges(b.data); setSum(c.data); setErr('')
      const top = a.data.find((x) => x.kind === 'sos' && x.status === 'Open')
      if (top && seen.current !== null && top.id !== seen.current) beep()
      seen.current = a.data.filter((x) => x.kind === 'sos').reduce((m, x) => Math.max(m, x.id), 0)
    } catch (e) { setErr(e?.response?.data?.message || 'Could not load. Check your connection.') } finally { setLoading(false) }
  }, [])
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t) }, [load])

  const act = async (fn, id, st, msg) => {
    setBusy(id)
    try { await fn(id, st); flash(msg); await load() } catch (e) { flash(e?.response?.data?.message || 'Failed') } finally { setBusy(null) }
  }

  const list = items.filter((x) => (kind === 'all' || x.kind === kind) && (status === 'all' || x.status === status))
  const pending = changes.filter((c) => c.status === 'Pending')
  const decided = changes.filter((c) => c.status !== 'Pending')

  return (
    <Layout>
      <div className="p-4 md:p-6 max-w-5xl mx-auto">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Transport Safety Alerts</h1>
            <p className="text-sm text-gray-500">SOS, breakdowns and route-change requests from your drivers. Updates every 10 seconds.</p>
          </div>
          <button onClick={load} className="px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white hover:bg-gray-50">Refresh</button>
        </div>

        <div className="grid grid-cols-3 gap-3 mb-5">
          <div className={`rounded-xl p-4 ${sum.open_sos ? 'bg-red-600 text-white' : 'bg-white border border-gray-100'}`}><div className="text-xs opacity-80">Open SOS</div><div className="text-3xl font-extrabold">{sum.open_sos}</div></div>
          <div className="rounded-xl p-4 bg-white border border-gray-100"><div className="text-xs text-gray-500">Open breakdowns</div><div className="text-3xl font-extrabold text-amber-600">{sum.open_breakdowns}</div></div>
          <div className="rounded-xl p-4 bg-white border border-gray-100"><div className="text-xs text-gray-500">Route changes waiting</div><div className="text-3xl font-extrabold text-blue-600">{sum.pending_changes}</div></div>
        </div>

        <div className="flex gap-2 mb-4">
          {[['incidents', 'SOS & Breakdowns'], ['changes', `Route Changes${sum.pending_changes ? ` (${sum.pending_changes})` : ''}`]].map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 rounded-lg text-sm font-semibold ${tab === k ? 'bg-blue-600 text-white' : 'bg-white border border-gray-200 text-gray-600'}`}>{l}</button>
          ))}
        </div>

        {err && <div className="mb-3 p-3 rounded-lg bg-red-50 text-red-600 text-sm">{err}</div>}
        {loading && <div className="p-10 text-center text-gray-400">Loading…</div>}

        {tab === 'incidents' && !loading && (
          <>
            <div className="flex flex-wrap gap-2 mb-3">
              {[['all', 'All'], ['sos', 'SOS'], ['breakdown', 'Breakdown']].map(([k, l]) => <button key={k} onClick={() => setKind(k)} className={`px-3 py-1.5 rounded-full text-xs font-semibold ${kind === k ? 'bg-gray-900 text-white' : 'bg-white border border-gray-200 text-gray-600'}`}>{l}</button>)}
              <span className="w-px bg-gray-200 mx-1" />
              {['Open', 'Acknowledged', 'Resolved', 'all'].map((k) => <button key={k} onClick={() => setStatus(k)} className={`px-3 py-1.5 rounded-full text-xs font-semibold ${status === k ? 'bg-gray-900 text-white' : 'bg-white border border-gray-200 text-gray-600'}`}>{k === 'all' ? 'Any status' : k}</button>)}
            </div>
            {list.length === 0 && <div className="p-10 text-center text-gray-400 bg-white rounded-xl border border-gray-100">{status === 'Open' ? '✅ No open alerts. All buses are fine.' : 'Nothing here.'}</div>}
            <div className="space-y-3">
              {list.map((r) => {
                const sos = r.kind === 'sos', map = mapUrl(r)
                return (
                  <div key={r.id} className={`rounded-xl bg-white p-4 border ${sos && r.status === 'Open' ? 'border-red-400 ring-2 ring-red-100' : 'border-gray-100'}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${sos ? 'bg-red-600 text-white' : 'bg-amber-100 text-amber-700'}`}>{sos ? '🚨 SOS' : '🔧 Breakdown'}</span>
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${STATE[r.status]}`}>{r.status}</span>
                          <span className="text-xs text-gray-400">{ago(r.created_at)}</span>
                        </div>
                        <div className="mt-2 font-bold text-gray-900">{sos ? 'Emergency alert' : r.issue_type} · Bus {r.bus_number || '—'}</div>
                        <div className="text-sm text-gray-600">Driver: <b>{r.driver_name}</b>{r.driver_phone && <> · <a className="text-blue-600 font-semibold" href={`tel:${r.driver_phone}`}>📞 {r.driver_phone}</a></>}</div>
                        {r.location_text && <div className="text-sm text-gray-600">📍 {r.location_text}</div>}
                        {r.description && !sos && <div className="text-sm text-gray-700 mt-1">“{r.description}”</div>}
                        {map && <a href={map} target="_blank" rel="noreferrer" className="inline-block mt-2 text-sm font-semibold text-blue-600">Open location in Maps →</a>}
                      </div>
                      {r.photo_url && <a href={r.photo_url} target="_blank" rel="noreferrer"><img src={r.photo_url} alt="breakdown" className="w-24 h-24 object-cover rounded-lg border" /></a>}
                    </div>
                    {r.status !== 'Resolved' && (
                      <div className="flex gap-2 mt-3">
                        {r.status === 'Open' && <button disabled={busy === r.id} onClick={() => act(A.setState, r.id, 'Acknowledged', 'Marked as acknowledged')} className="px-3 py-2 rounded-lg text-sm font-semibold bg-amber-500 text-white disabled:opacity-50">Acknowledge</button>}
                        <button disabled={busy === r.id} onClick={() => act(A.setState, r.id, 'Resolved', 'Marked as resolved')} className="px-3 py-2 rounded-lg text-sm font-semibold bg-green-600 text-white disabled:opacity-50">Mark Resolved</button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </>
        )}

        {tab === 'changes' && !loading && (
          <>
            <h3 className="font-bold text-gray-900 mb-2">Waiting for a decision</h3>
            {pending.length === 0 && <div className="p-8 text-center text-gray-400 bg-white rounded-xl border border-gray-100 mb-4">No pending requests.</div>}
            <div className="space-y-3 mb-6">
              {pending.map((c) => (
                <div key={c.id} className="rounded-xl bg-white p-4 border border-blue-100">
                  <div className="flex items-center gap-2 flex-wrap"><span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-600">{c.change_type}</span><span className="text-xs text-gray-400">{ago(c.created_at)}</span></div>
                  <div className="mt-2 font-bold text-gray-900">Bus {c.bus_number || '—'} · {c.driver_name}</div>
                  <div className="text-sm text-gray-600">{c.current_stop && <>From: <b>{c.current_stop}</b> </>}{c.requested_stop && <>→ <b>{c.requested_stop}</b></>}{c.est_delay_min ? ` · delay ~${c.est_delay_min} min` : ''}</div>
                  <div className="text-sm text-gray-700 mt-1">Reason: {c.reason}</div>
                  <div className="flex gap-2 mt-3">
                    <button disabled={busy === c.id} onClick={() => act(A.decide, c.id, 'Approved', 'Request approved')} className="px-3 py-2 rounded-lg text-sm font-semibold bg-green-600 text-white disabled:opacity-50">Approve</button>
                    <button disabled={busy === c.id} onClick={() => act(A.decide, c.id, 'Rejected', 'Request rejected')} className="px-3 py-2 rounded-lg text-sm font-semibold bg-white border border-red-300 text-red-600 disabled:opacity-50">Reject</button>
                  </div>
                </div>
              ))}
            </div>
            {decided.length > 0 && <h3 className="font-bold text-gray-900 mb-2">Earlier decisions</h3>}
            <div className="space-y-2">
              {decided.map((c) => (
                <div key={c.id} className="rounded-lg bg-white p-3 border border-gray-100 flex items-center justify-between gap-3">
                  <div className="text-sm"><b>{c.change_type}</b> · Bus {c.bus_number || '—'} · {c.driver_name}<div className="text-xs text-gray-400">{c.requested_stop || c.reason}</div></div>
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${STATE[c.status]}`}>{c.status}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      {toast && <div className="toast">{toast}</div>}
    </Layout>
  )
}