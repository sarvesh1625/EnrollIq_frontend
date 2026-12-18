import { useState, useEffect } from 'react'
import api from '../api/axios'

// Admin: add / order / delete the stops of a route, and choose each student's stop.
export default function RouteStopsModal({ route, onClose, onToast }) {
  const [stops, setStops] = useState([])
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const empty = { stop_name: '', pickup_time: '', latitude: '', longitude: '' }
  const [form, setForm] = useState(empty)
  const [editId, setEditId] = useState(null)
  const set = f => e => setForm(p => ({ ...p, [f]: e.target.value }))

  const load = async () => {
    try {
      const [s, en] = await Promise.all([api.get(`/transport/routes/${route.id}/stops`), api.get('/transport/enrolled')])
      setStops(s.data || [])
      setStudents((en.data || []).filter(e => route.bus_id && Number(e.bus_id) === Number(route.bus_id)))
    } catch (e) { setError(e.response?.data?.message || 'Could not load stops') }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])

  const useMyLocation = () => {
    if (!navigator.geolocation) return setError('This browser cannot share a location')
    navigator.geolocation.getCurrentPosition(
      p => setForm(f => ({ ...f, latitude: p.coords.latitude.toFixed(6), longitude: p.coords.longitude.toFixed(6) })),
      () => setError('Location permission denied — type the latitude and longitude instead'))
  }

  const save = async e => {
    e.preventDefault(); setSaving(true); setError('')
    try {
      const body = { ...form }
      if (editId) await api.put(`/transport/stops/${editId}`, body)
      else await api.post(`/transport/routes/${route.id}/stops`, body)
      setForm(empty); setEditId(null); await load()
    } catch (err) { setError(err.response?.data?.message || 'Failed to save stop') }
    finally { setSaving(false) }
  }
  const remove = async s => {
    if (!window.confirm(`Delete stop "${s.stop_name}"? Students on it will have no stop.`)) return
    try { await api.delete(`/transport/stops/${s.id}`); await load() } catch (err) { setError(err.response?.data?.message || 'Failed to delete') }
  }
  const move = async (i, d) => {
    const ids = stops.map(s => s.id); const j = i + d
    if (j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    try { await api.put(`/transport/routes/${route.id}/stops-order`, { ids }); await load() } catch (err) { setError(err.response?.data?.message || 'Failed to reorder') }
  }
  const assign = async (studentId, stopId) => {
    try { await api.put(`/transport/students/${studentId}/stop`, { stop_id: stopId || null }); await load(); onToast && onToast('Stop saved') }
    catch (err) { setError(err.response?.data?.message || 'Failed to assign') }
  }
  const startEdit = s => { setEditId(s.id); setForm({ stop_name: s.stop_name, pickup_time: s.pickup_time || '', latitude: s.latitude ?? '', longitude: s.longitude ?? '' }) }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-2xl shadow-xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="p-5 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h2 className="font-serif text-lg font-bold text-ink">📍 Stops — {route.route_name}</h2>
            <p className="text-xs text-gray-400 mt-0.5">Bus {route.bus_number || 'not assigned'} · stops are used for the driver app, parent ETA and live map</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-ink text-xl leading-none">×</button>
        </div>
        <div className="p-5 flex flex-col gap-5">
          {error && <div className="bg-red-50 text-red-600 text-sm px-4 py-3 rounded-lg">{error}</div>}

          <form onSubmit={save} className="bg-cream rounded-xl p-4 flex flex-col gap-3">
            <p className="text-sm font-semibold text-ink">{editId ? 'Edit stop' : 'Add a stop'} <span className="text-xs font-normal text-gray-400">(in the order the bus reaches them)</span></p>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2"><label className="label">Stop name *</label><input className="input" value={form.stop_name} onChange={set('stop_name')} placeholder="e.g. Kondapur Junction" required /></div>
              <div><label className="label">Pickup time</label><input className="input" type="time" value={form.pickup_time} onChange={set('pickup_time')} /></div>
              <div className="flex items-end"><button type="button" onClick={useMyLocation} className="btn-ghost text-xs w-full justify-center">📍 Use my current location</button></div>
              <div><label className="label">Latitude</label><input className="input" value={form.latitude} onChange={set('latitude')} placeholder="17.4684" inputMode="decimal" /></div>
              <div><label className="label">Longitude</label><input className="input" value={form.longitude} onChange={set('longitude')} placeholder="78.3560" inputMode="decimal" /></div>
            </div>
            <p className="text-xs text-gray-400">Tip: open Google Maps, long-press the stop, and copy the two numbers. Without a location the driver's Navigate button and parent ETA cannot work for that stop.</p>
            <div className="flex gap-3">
              <button type="submit" disabled={saving} className="btn-primary flex-1 justify-center disabled:opacity-60">{saving ? 'Saving...' : editId ? 'Update stop' : '+ Add stop'}</button>
              {editId && <button type="button" onClick={() => { setEditId(null); setForm(empty) }} className="btn-ghost">Cancel</button>}
            </div>
          </form>

          <div>
            <p className="text-sm font-semibold text-ink mb-2">Stops ({stops.length})</p>
            {loading ? <p className="text-sm text-gray-400">Loading…</p> : stops.length === 0 ? <p className="text-sm text-gray-400">No stops yet. Add the first one above.</p> : (
              <div className="flex flex-col divide-y divide-gray-50 border border-gray-100 rounded-xl">
                {stops.map((s, i) => (
                  <div key={s.id} className="flex items-center gap-3 px-3 py-2.5">
                    <span className="w-6 h-6 rounded-full bg-ink text-white text-xs flex items-center justify-center flex-shrink-0">{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-ink truncate">{s.stop_name}</p>
                      <p className="text-xs text-gray-400">{s.pickup_time || 'no time'} · {s.latitude != null ? `${s.latitude.toFixed(4)}, ${s.longitude.toFixed(4)}` : '⚠ no map location'} · {s.students} student{s.students === 1 ? '' : 's'}</p>
                    </div>
                    <button onClick={() => move(i, -1)} disabled={i === 0} className="text-gray-400 hover:text-ink disabled:opacity-30 px-1">↑</button>
                    <button onClick={() => move(i, 1)} disabled={i === stops.length - 1} className="text-gray-400 hover:text-ink disabled:opacity-30 px-1">↓</button>
                    <button onClick={() => startEdit(s)} className="text-xs text-brand-600 hover:underline">Edit</button>
                    <button onClick={() => remove(s)} className="text-xs text-red-500 hover:underline">Delete</button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="text-sm font-semibold text-ink mb-1">Students on this bus ({students.length})</p>
            <p className="text-xs text-gray-400 mb-2">Choose the stop where each student boards. The driver app and the parent app use this.</p>
            {!route.bus_id ? <p className="text-sm text-gray-400">This route has no bus. Edit the route and choose a bus first.</p> : students.length === 0 ? <p className="text-sm text-gray-400">No students are enrolled on this bus yet (Enroll Students tab).</p> : (
              <div className="flex flex-col divide-y divide-gray-50 border border-gray-100 rounded-xl">
                {students.map(s => (
                  <div key={s.student_id} className="flex items-center gap-3 px-3 py-2">
                    <div className="flex-1 min-w-0"><p className="text-sm font-medium text-ink truncate">{s.student_name}</p><p className="text-xs text-gray-400">{s.class}</p></div>
                    <select className="input" style={{ maxWidth: 220 }} value={s.stop_id || ''} onChange={e => assign(s.student_id, e.target.value)}>
                      <option value="">No stop</option>
                      {stops.map(st => <option key={st.id} value={st.id}>{st.stop_name}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}