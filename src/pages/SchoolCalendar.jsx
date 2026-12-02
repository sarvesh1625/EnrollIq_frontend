import { useState, useEffect, useCallback } from 'react'
import Layout from '../components/Layout'
import api from '../api/axios'

const TYPES = { event: 'Event', holiday: 'Holiday', exam: 'Exam', ptm: 'PTM' }
const COLOR = { event: 'bg-blue-50 text-blue-700', holiday: 'bg-green-50 text-green-700', exam: 'bg-red-50 text-red-600', ptm: 'bg-purple-50 text-purple-700' }
const blank = { title: '', description: '', event_type: 'event', start_date: '', end_date: '', class_name: '', notify: false }
const fmt = (d) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '')

export default function SchoolCalendar() {
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(null) // null | {id?, ...fields}
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const flash = (m) => { setMsg(m); setTimeout(() => setMsg(''), 3000) }

  const load = useCallback(async () => {
    try { const r = await api.get('/parent/admin/events'); setEvents(r.data.events) }
    catch (e) { flash(e?.response?.data?.message || 'Could not load events') } finally { setLoading(false) }
  }, [])
  useEffect(() => { load() }, [load])

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const save = async () => {
    if (!form.title.trim() || !form.start_date) return flash('Title and start date are required')
    setSaving(true)
    const body = { ...form, end_date: form.end_date || null, class_name: form.class_name.trim() || null }
    try {
      if (form.id) await api.put(`/parent/admin/events/${form.id}`, body)
      else await api.post('/parent/admin/events', body)
      setForm(null); flash(form.id ? 'Event updated' : form.notify ? 'Event added and parents notified' : 'Event added'); load()
    } catch (e) { flash(e?.response?.data?.message || 'Could not save') } finally { setSaving(false) }
  }
  const del = async (ev) => {
    if (!window.confirm(`Delete "${ev.title}"?`)) return
    try { await api.delete(`/parent/admin/events/${ev.id}`); flash('Deleted'); load() } catch (e) { flash(e?.response?.data?.message || 'Could not delete') }
  }

  const today = new Date().toISOString().slice(0, 10)
  const upcoming = events.filter((e) => (e.end_date || e.start_date) >= today).sort((a, b) => (a.start_date < b.start_date ? -1 : 1))
  const past = events.filter((e) => (e.end_date || e.start_date) < today)

  const Row = ({ e }) => (
    <div className="flex items-start gap-3 p-3 border-t first:border-t-0">
      <span className={`text-xs px-2 py-0.5 rounded-full mt-0.5 ${COLOR[e.event_type] || COLOR.event}`}>{TYPES[e.event_type] || 'Event'}</span>
      <div className="flex-1 min-w-0">
        <div className="font-medium text-gray-800">{e.title}</div>
        <div className="text-xs text-gray-500">{fmt(e.start_date)}{e.end_date && e.end_date !== e.start_date ? ` – ${fmt(e.end_date)}` : ''}{e.class_name ? ` · Class ${e.class_name}` : ' · All classes'}</div>
        {e.description && <div className="text-sm text-gray-600 mt-1">{e.description}</div>}
      </div>
      <button onClick={() => setForm({ ...blank, ...e, description: e.description || '', end_date: e.end_date || '', class_name: e.class_name || '' })} className="text-blue-600 text-sm">Edit</button>
      <button onClick={() => del(e)} className="text-red-500 text-sm">Delete</button>
    </div>
  )

  return (
    <Layout>
      <div className="p-4 md:p-6 max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-xl font-bold text-gray-800">School calendar</h1>
            <p className="text-sm text-gray-500">Events, holidays, exams and PTMs shown in the parent app.</p>
          </div>
          <button onClick={() => setForm({ ...blank })} className="bg-blue-600 text-white text-sm rounded-lg px-4 py-2">+ Add event</button>
        </div>
        {msg && <div className="mb-3 text-sm bg-gray-800 text-white rounded-lg px-3 py-2">{msg}</div>}
        {loading ? <div className="text-gray-400 p-6 text-center">Loading…</div> : (
          <>
            <h2 className="text-sm font-semibold text-gray-500 mb-2">Upcoming</h2>
            <div className="bg-white border rounded-xl mb-6">{upcoming.length ? upcoming.map((e) => <Row key={e.id} e={e} />) : <div className="p-6 text-center text-gray-400 text-sm">Nothing scheduled</div>}</div>
            {past.length > 0 && (<>
              <h2 className="text-sm font-semibold text-gray-500 mb-2">Past</h2>
              <div className="bg-white border rounded-xl opacity-75">{past.map((e) => <Row key={e.id} e={e} />)}</div>
            </>)}
          </>
        )}
      </div>

      {form && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50" onClick={() => setForm(null)}>
          <div className="bg-white rounded-xl p-5 w-full max-w-md max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-bold text-gray-800 mb-3">{form.id ? 'Edit event' : 'New event'}</h2>
            <div className="space-y-3 text-sm">
              <input value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="Title" maxLength={140} className="w-full border rounded-lg px-3 py-2" />
              <select value={form.event_type} onChange={(e) => set('event_type', e.target.value)} className="w-full border rounded-lg px-3 py-2">
                {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <div className="flex gap-2">
                <label className="flex-1 text-xs text-gray-500">Start<input type="date" value={form.start_date} onChange={(e) => set('start_date', e.target.value)} className="w-full border rounded-lg px-3 py-2 text-sm text-gray-800" /></label>
                <label className="flex-1 text-xs text-gray-500">End (optional)<input type="date" min={form.start_date} value={form.end_date} onChange={(e) => set('end_date', e.target.value)} className="w-full border rounded-lg px-3 py-2 text-sm text-gray-800" /></label>
              </div>
              <input value={form.class_name} onChange={(e) => set('class_name', e.target.value)} placeholder="Class (leave blank for all classes)" className="w-full border rounded-lg px-3 py-2" />
              <textarea value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="Details (optional)" rows={3} className="w-full border rounded-lg px-3 py-2" />
              {!form.id && <label className="flex items-center gap-2 text-gray-600"><input type="checkbox" checked={form.notify} onChange={(e) => set('notify', e.target.checked)} />Notify parents in the app</label>}
            </div>
            <div className="flex gap-2 mt-4">
              <button onClick={() => setForm(null)} className="flex-1 border rounded-lg py-2 text-sm">Cancel</button>
              <button disabled={saving} onClick={save} className="flex-1 bg-blue-600 text-white rounded-lg py-2 text-sm disabled:opacity-60">{saving ? 'Saving…' : 'Save'}</button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  )
}