import { useState, useEffect } from 'react'
import api from '../api/axios'

const fmt = v => (v ? new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—')
const expiry = v => {
  if (!v) return ['bg-gray-100 text-gray-500', 'No expiry']
  const d = Math.floor((new Date(v) - new Date(new Date().toDateString())) / 86400000)
  return d < 0 ? ['bg-red-50 text-red-500', 'Expired'] : d <= 30 ? ['bg-amber-50 text-amber-700', `Expires in ${d} d`] : ['bg-green-50 text-green-700', 'Valid']
}

// Admin: upload / view / delete a bus's documents (stored on Cloudinary).
export default function BusDocumentsModal({ bus, onClose }) {
  const [docs, setDocs] = useState([])
  const [types, setTypes] = useState([])
  const [form, setForm] = useState({ doc_type: '', doc_name: '', expiry_date: '' })
  const [file, setFile] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = f => e => setForm(p => ({ ...p, [f]: e.target.value }))

  const load = async () => {
    try { const { data } = await api.get(`/transport/buses/${bus.id}/documents`); setDocs(data.documents || []); setTypes(data.types || []) }
    catch (e) { setError(e.response?.data?.message || 'Could not load documents') }
  }
  useEffect(() => { load() }, [])

  const upload = async e => {
    e.preventDefault(); setError('')
    if (!form.doc_type) return setError('Choose a document type')
    if (!file) return setError('Choose a file (PDF or image, max 5 MB)')
    setSaving(true)
    try {
      const fd = new FormData()
      fd.append('file', file); fd.append('doc_type', form.doc_type); fd.append('doc_name', form.doc_name); fd.append('expiry_date', form.expiry_date)
      await api.post(`/transport/buses/${bus.id}/documents`, fd, { headers: { 'Content-Type': 'multipart/form-data' } })
      setForm({ doc_type: '', doc_name: '', expiry_date: '' }); setFile(null); e.target.reset(); await load()
    } catch (err) { setError(err.response?.data?.message || 'Upload failed') }
    finally { setSaving(false) }
  }
  const remove = async d => {
    if (!window.confirm(`Delete "${d.doc_name || d.doc_type}"?`)) return
    try { await api.delete(`/transport/documents/${d.id}`); await load() } catch (err) { setError(err.response?.data?.message || 'Failed to delete') }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="p-5 border-b border-gray-100 flex items-center justify-between">
          <div><h2 className="font-serif text-lg font-bold text-ink">📄 Documents — {bus.bus_number}</h2><p className="text-xs text-gray-400 mt-0.5">The driver and attendant can see these in the Enroll Route app</p></div>
          <button onClick={onClose} className="text-gray-400 hover:text-ink text-xl leading-none">×</button>
        </div>
        <div className="p-5 flex flex-col gap-5">
          {error && <div className="bg-red-50 text-red-600 text-sm px-4 py-3 rounded-lg">{error}</div>}
          <form onSubmit={upload} className="bg-cream rounded-xl p-4 flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Document type *</label>
                <select className="input" value={form.doc_type} onChange={set('doc_type')}><option value="">Select</option>{types.map(t => <option key={t}>{t}</option>)}</select></div>
              <div><label className="label">Expiry date</label><input className="input" type="date" value={form.expiry_date} onChange={set('expiry_date')} /></div>
              <div className="col-span-2"><label className="label">Name (optional)</label><input className="input" value={form.doc_name} onChange={set('doc_name')} placeholder="e.g. Insurance 2026–27" /></div>
              <div className="col-span-2"><label className="label">File * (PDF, JPG, PNG — max 5 MB)</label><input className="input" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] || null)} /></div>
            </div>
            <button type="submit" disabled={saving} className="btn-primary justify-center disabled:opacity-60">{saving ? 'Uploading…' : '⬆ Upload document'}</button>
          </form>
          {docs.length === 0 ? <p className="text-sm text-gray-400 text-center">No documents uploaded yet.</p> : (
            <div className="flex flex-col divide-y divide-gray-50 border border-gray-100 rounded-xl">
              {docs.map(d => { const [cls, label] = expiry(d.expiry_date); return (
                <div key={d.id} className="flex items-center gap-3 px-3 py-2.5">
                  <span className="text-xl">📄</span>
                  <div className="flex-1 min-w-0"><p className="text-sm font-medium text-ink truncate">{d.doc_name || d.doc_type}</p><p className="text-xs text-gray-400">{d.doc_type} · Valid till {fmt(d.expiry_date)}</p></div>
                  <span className={'text-xs font-medium px-2 py-0.5 rounded-full ' + cls}>{label}</span>
                  {d.file_url && <a href={d.file_url} target="_blank" rel="noreferrer" className="text-xs text-brand-600 hover:underline">View</a>}
                  <button onClick={() => remove(d)} className="text-xs text-red-500 hover:underline">Delete</button>
                </div>) })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}