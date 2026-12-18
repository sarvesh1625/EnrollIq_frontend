import { useState, useEffect, useContext, createContext } from 'react'
import { useNavigate } from 'react-router-dom'
import Layout from '../components/Layout'
import api from '../api/axios'

const GRADES   = ['Pre-LKG','Nursery','LKG','UKG','Pre-KG','Grade 1','Grade 2','Grade 3','Grade 4','Grade 5','Grade 6','Grade 7','Grade 8','Grade 9','Grade 10']
const SECTIONS = ['A','B','C','D']
// Documents to collect. The list comes from the server (built-in + the school's own extra ones); this is the fallback.
const DEFAULT_DOCS = [
  { key:'birth_certificate',    label:'Birth certificate',               req:true  },
  { key:'student_aadhaar',      label:'Student Aadhaar card',            req:true  },
  { key:'parent_id',            label:'Parent / guardian ID proof',      req:true  },
  { key:'photos',               label:'Passport-size photos',            req:true  },
  { key:'address_proof',        label:'Address proof',                   req:true  },
  { key:'transfer_certificate', label:'Transfer certificate (if from another school)', req:false },
  { key:'marks_card',           label:'Previous class marks card',       req:false },
  { key:'immunization',         label:'Immunization / health record',    req:false },
  { key:'category_cert',        label:'Caste / category certificate',    req:false },
]
const DocCtx = createContext({ types: DEFAULT_DOCS, add: async () => {}, remove: async () => {}, toggleReq: async () => {} })
const reqKeysOf = types => types.filter(d => d.req).map(d => d.key)
// ticked documents of an admission (older rows only had "docs_complete")
function docsOf(a, types) {
  try { const v = JSON.parse(a?.docs_checklist || 'null'); if (Array.isArray(v)) return v } catch {}
  return a?.docs_complete ? reqKeysOf(types) : []
}
const reqDone = (list, types) => reqKeysOf(types).filter(k => list.includes(k)).length

function DocsChecklist({ value, onChange }) {
  const { types, add, remove, toggleReq } = useContext(DocCtx)
  const [newLabel, setNewLabel] = useState('')
  const [newReq, setNewReq] = useState(false)
  const [adding, setAdding] = useState(false)
  const [err, setErr] = useState('')
  const toggle = k => onChange(value.includes(k) ? value.filter(x => x !== k) : [...value, k])
  const total = reqKeysOf(types).length, done = reqDone(value, types)
  const addOne = async () => {
    if (!newLabel.trim()) return
    setErr(''); setAdding(true)
    try { await add(newLabel.trim(), newReq); setNewLabel(''); setNewReq(false) } catch (e) { setErr(e.response?.data?.message || 'Could not add') }
    finally { setAdding(false) }
  }
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <span className={'text-xs font-semibold ' + (done === total ? 'text-green-700' : 'text-amber-700')}>
          {done === total ? '✓ All required documents received' : `${done} of ${total} required documents received`}
        </span>
        <button type="button" onClick={() => onChange(value.length === types.length ? [] : types.map(d => d.key))} className="text-xs text-brand-600 hover:underline">
          {value.length === types.length ? 'Clear all' : 'Tick all'}
        </button>
      </div>
      <div className="flex flex-col gap-1.5 border border-gray-100 rounded-xl p-3">
        {types.map(d => (
          <div key={d.key} className="flex items-center gap-2 text-sm text-gray-700">
            <label className="flex items-center gap-2 cursor-pointer flex-1">
              <input type="checkbox" checked={value.includes(d.key)} onChange={() => toggle(d.key)} className="w-4 h-4 accent-ink" />
              <span>{d.label}</span>
              {!d.req && <span className="text-xs text-gray-400">(optional)</span>}
              {d.custom && <span className="text-xs text-brand-600">(extra)</span>}
            </label>
            {d.custom && (
              <>
                <button type="button" onClick={() => toggleReq(d)} className="text-xs text-gray-400 hover:text-ink hover:underline">{d.req ? 'make optional' : 'make required'}</button>
                <button type="button" onClick={() => { if (window.confirm(`Remove "${d.label}" from the checklist?`)) remove(d) }} className="text-gray-300 hover:text-red-500 text-base leading-none" title="Remove">×</button>
              </>
            )}
          </div>
        ))}
        <div className="border-t border-gray-100 mt-2 pt-3">
          <p className="text-xs text-gray-400 mb-2">School needs another document? Add it here — it appears for every application.</p>
          <div className="flex gap-2">
            <input className="input flex-1" value={newLabel} onChange={e => setNewLabel(e.target.value)} placeholder="e.g. Income certificate" maxLength={100}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addOne() } }} />
            <button type="button" onClick={addOne} disabled={adding || !newLabel.trim()} className="btn-ghost text-sm disabled:opacity-50">{adding ? '...' : '+ Add'}</button>
          </div>
          <label className="flex items-center gap-2 text-xs text-gray-500 mt-2 cursor-pointer">
            <input type="checkbox" checked={newReq} onChange={e => setNewReq(e.target.checked)} className="w-3.5 h-3.5 accent-ink" /> Required document
          </label>
          {err && <p className="text-xs text-red-500 mt-1">{err}</p>}
        </div>
      </div>
    </div>
  )
}

// "Why is my enrolled student not in the Students list?" — reads the database through the server and offers a fix
function CheckModal({ onClose, onFixed }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const load = async () => { try { setData((await api.get('/admissions/diagnose')).data) } catch (e) { setError(e.response?.data?.message || 'Could not run the check') } }
  useEffect(() => { load() }, [])
  const fix = async () => {
    setBusy(true); setError('')
    try { const r = await api.post('/admissions/repair-students'); setData(r.data); onFixed && onFixed(r.data) }
    catch (e) { setError(e.response?.data?.message || 'Fix failed') } finally { setBusy(false) }
  }
  const needFix = (data?.items || []).some(i => i.fixable)
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="p-5 border-b border-gray-100 flex justify-between items-center">
          <div>
            <h2 className="font-serif text-xl font-bold text-ink">Enrolled students check</h2>
            <p className="text-xs text-gray-400 mt-0.5">Active academic year: {data ? (data.active_year || 'not set') : '…'}</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-ink text-2xl leading-none">×</button>
        </div>
        <div className="p-5 flex flex-col gap-3">
          {error && <div className="bg-red-50 text-red-600 text-sm px-4 py-3 rounded-xl">{error}</div>}
          {!data && !error && <p className="text-sm text-gray-400 text-center py-6">Checking…</p>}
          {data && data.items.length === 0 && <p className="text-sm text-gray-400 text-center py-6">No enrolled applications to check yet.</p>}
          {data && data.items.map(i => (
            <div key={i.admission_id} className={'rounded-xl border p-3 ' + (i.visible && !i.fixable ? 'border-green-100 bg-green-50' : 'border-amber-200 bg-amber-50')}>
              <p className="text-sm font-semibold text-ink">{i.visible && !i.fixable ? '✓' : '⚠'} {i.name} <span className="text-xs font-normal text-gray-500">{i.class ? `· ${i.class}${i.section ? '-' + i.section : ''}` : ''} {i.roll_number ? `· ${i.roll_number}` : ''}</span></p>
              <p className="text-xs text-gray-600 mt-1">{i.text}</p>
            </div>
          ))}
          {needFix && <button onClick={fix} disabled={busy} className="btn-primary justify-center disabled:opacity-60">{busy ? 'Fixing…' : 'Fix now'}</button>}
          <button onClick={onClose} className="btn-ghost">Close</button>
        </div>
      </div>
    </div>
  )
}

// Edit only the documents of an existing application (also works after the student is enrolled)
function DocsModal({ admission, onClose, onSaved }) {
  const { types } = useContext(DocCtx)
  const [docs, setDocs] = useState(docsOf(admission, types))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const save = async () => {
    setSaving(true); setError('')
    try { await api.put(`/admissions/${admission.id}`, { docs_checklist: docs }); onSaved() }
    catch (err) { setError(err.response?.data?.message || 'Failed to save') }
    finally { setSaving(false) }
  }
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="p-5 border-b border-gray-100 flex justify-between items-center">
          <div>
            <h2 className="font-serif text-xl font-bold text-ink">Documents</h2>
            <p className="text-xs text-gray-400 mt-0.5">{admission.student_name} · {admission.grade_applied}</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-ink text-2xl leading-none">×</button>
        </div>
        <div className="p-5 flex flex-col gap-4">
          {error && <div className="bg-red-50 text-red-600 text-sm px-4 py-3 rounded-xl">{error}</div>}
          <DocsChecklist value={docs} onChange={setDocs} />
          <div className="flex gap-3">
            <button onClick={save} disabled={saving} className="btn-primary flex-1 justify-center disabled:opacity-60">{saving ? 'Saving...' : 'Save documents'}</button>
            <button onClick={onClose} className="btn-ghost">Cancel</button>
          </div>
        </div>
      </div>
    </div>
  )
}

const STATUSES = ['New','Under Review','Interview Scheduled','Admitted','Rejected']

const STATUS_STYLE = {
  'New':                 { bg:'#f3f4f6', text:'#6b7280' },
  'Under Review':        { bg:'#eff6ff', text:'#2563eb' },
  'Interview Scheduled': { bg:'#fffbeb', text:'#b45309' },
  'Admitted':            { bg:'#f0fdf4', text:'#15803d' },
  'Rejected':            { bg:'#fef2f2', text:'#dc2626' },
}

function fmtDate(iso) {
  return new Date(iso).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})
}

// ── Convert to Student Modal ──────────────────────────────────────────────────
function ConvertModal({ admission, onClose, onConverted }) {
  const [form,    setForm]    = useState({
    class:        admission.grade_applied || '',
    section:      'A',
    roll_number:  '',
    dob:          admission.date_of_birth?.slice(0,10) || '',
    parent_email: '',
  })
  const { types } = useContext(DocCtx)
  const [docs, setDocs] = useState(docsOf(admission, types))
  const [loading,  setLoading]  = useState(false)
  const [error,    setError]    = useState('')
  const [success,  setSuccess]  = useState(null)
  const set = f => e => setForm(p => ({ ...p, [f]: e.target.value }))

  const handleConvert = async () => {
    // confirm before creating the student record, to avoid accidental double-enrollment
    const missing = types.filter(d => d.req && !docs.includes(d.key)).map(d => d.label)
    const ok = window.confirm(
      `Enroll ${admission.student_name} as a student?\n\nThis creates a permanent student record. Do this only once per admission.` +
      (missing.length ? `\n\nDocuments still pending:\n- ${missing.join('\n- ')}` : '')
    )
    if (!ok) return
    setLoading(true); setError('')
    try {
      const res = await api.post(`/admissions/${admission.id}/convert-to-student`, { ...form, docs_checklist: docs })
      setSuccess(res.data)
    } catch (err) {
      setError(err.response?.data?.message || 'Conversion failed')
    } finally { setLoading(false) }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl"
        onClick={e => e.stopPropagation()}>

        {success ? (
          <div className="p-8 text-center">
            <div className="text-5xl mb-4">🎉</div>
            <h3 className="font-serif text-2xl font-bold text-ink mb-2">Student Created!</h3>
            <p className="text-gray-500 text-sm mb-6">
              <strong>{admission.student_name}</strong> is now enrolled as a student.
            </p>
            <div className="bg-green-50 rounded-xl p-4 text-left mb-6">
              <div className="flex justify-between py-1.5 border-b border-green-100">
                <span className="text-xs text-gray-500">Name</span>
                <span className="text-xs font-semibold text-ink">{success.student?.name}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-green-100">
                <span className="text-xs text-gray-500">Roll number</span>
                <span className="text-xs font-bold text-green-700 font-mono">{success.student?.roll_number}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-green-100">
                <span className="text-xs text-gray-500">Class</span>
                <span className="text-xs font-semibold text-ink">{success.student?.class} — {success.student?.section}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-xs text-gray-500">Admission status</span>
                <span className="text-xs font-semibold text-green-700">✓ Admitted</span>
              </div>
            </div>
            <div className="flex gap-3">
              <button onClick={() => onConverted()} className="btn-primary flex-1 justify-center">
                View in Students →
              </button>
              <button onClick={onClose} className="btn-ghost">Close</button>
            </div>
          </div>
        ) : (
          <>
            <div className="p-5 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h2 className="font-serif text-xl font-bold text-ink">Convert to Student</h2>
                <p className="text-xs text-gray-400 mt-0.5">Create a student record for {admission.student_name}</p>
              </div>
              <button onClick={onClose} className="text-gray-400 hover:text-ink text-2xl leading-none">×</button>
            </div>

            <div className="p-5">
              {/* Admission summary */}
              <div className="bg-paper rounded-xl p-4 mb-5">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 rounded-full bg-brand-50 flex items-center justify-center text-lg font-bold text-brand-600 font-serif">
                    {admission.student_name[0]}
                  </div>
                  <div>
                    <p className="font-semibold text-ink">{admission.student_name}</p>
                    <p className="text-xs text-gray-400">{admission.parent_name} · {admission.parent_phone}</p>
                  </div>
                </div>
                <p className="text-xs text-gray-500">Applied for: <span className="font-medium text-ink">{admission.grade_applied}</span></p>
              </div>

              {error && <div className="bg-red-50 text-red-600 text-sm px-4 py-3 rounded-xl mb-4">{error}</div>}

              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-3 g-2">
                  <div>
                    <label className="label">Assign class *</label>
                    <select className="input" value={form.class} onChange={set('class')}>
                      <option value="">Select grade</option>
                      {GRADES.map(g => <option key={g}>{g}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="label">Section</label>
                    <select className="input" value={form.section} onChange={set('section')}>
                      {SECTIONS.map(s => <option key={s}>{s}</option>)}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="label">Roll number (auto-generated if blank)</label>
                  <input className="input" value={form.roll_number} onChange={set('roll_number')}
                    placeholder="Leave blank to auto-generate" />
                </div>
                <div>
                  <label className="label">Date of birth</label>
                  <input className="input" type="date" value={form.dob} onChange={set('dob')} />
                </div>
                <div>
                  <label className="label">Parent email (optional)</label>
                  <input className="input" type="email" value={form.parent_email}
                    onChange={set('parent_email')} placeholder="parent@email.com" />
                </div>

                <div>
                  <p className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-2">Documents checklist</p>
                  <DocsChecklist value={docs} onChange={setDocs} />
                </div>

                <div className="bg-blue-50 rounded-xl p-3 text-xs text-blue-700">
                  📋 One step: saves the documents ticked above, creates the student record, sets the admission to "Admitted" and auto-generates a roll number if not provided.
                </div>

                <div className="flex gap-3 pt-1">
                  <button onClick={handleConvert} disabled={loading || !form.class}
                    className="btn-primary flex-1 justify-center disabled:opacity-60">
                    {loading ? 'Creating student...' : reqDone(docs, types) < reqKeysOf(types).length ? '✓ Register as Student (documents pending)' : '✓ Register as Student'}
                  </button>
                  <button onClick={onClose} className="btn-ghost">Cancel</button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ── Add / Edit Modal ──────────────────────────────────────────────────────────
function AdmissionModal({ initial, onClose, onSaved }) {
  const [form, setForm] = useState({
    student_name:  initial?.student_name  || '',
    date_of_birth: initial?.date_of_birth?.slice(0,10) || '',
    grade_applied: initial?.grade_applied || '',
    parent_name:   initial?.parent_name   || '',
    parent_phone:  initial?.parent_phone  || '',
    parent_email:  initial?.parent_email  || '',
    address:       initial?.address       || '',
    notes:         initial?.notes         || '',
    status:        initial?.status        || 'New',
  })
  const { types } = useContext(DocCtx)
  const [docs, setDocs] = useState(docsOf(initial, types))
  const [saving, setSaving] = useState(false)
  const [error,  setError]  = useState('')
  const set = f => e => setForm(p => ({ ...p, [f]: e.target.value }))

  const handleSubmit = async e => {
    e.preventDefault(); setSaving(true); setError('')
    try {
      const body = { ...form, docs_checklist: docs }
      if (initial?.id) await api.put(`/admissions/${initial.id}`, body)
      else             await api.post('/admissions', body)
      onSaved()
    } catch (err) { setError(err.response?.data?.message || 'Failed to save') }
    finally { setSaving(false) }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl"
        onClick={e => e.stopPropagation()}>
        <div className="p-5 border-b border-gray-100 flex justify-between items-center">
          <h2 className="font-serif text-xl font-bold text-ink">
            {initial ? 'Edit Application' : 'New Application'}
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-ink text-2xl leading-none">×</button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4">
          {error && <div className="bg-red-50 text-red-600 text-sm px-4 py-3 rounded-xl">{error}</div>}

          <div>
            <p className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-3">Student Details</p>
            <div className="grid grid-cols-2 gap-3 g-2">
              <div className="col-span-2">
                <label className="label">Student name *</label>
                <input className="input" value={form.student_name} onChange={set('student_name')} required placeholder="Full name" />
              </div>
              <div>
                <label className="label">Grade applying for *</label>
                <select className="input" value={form.grade_applied} onChange={set('grade_applied')} required>
                  <option value="">Select grade</option>
                  {GRADES.map(g => <option key={g}>{g}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Date of birth</label>
                <input className="input" type="date" value={form.date_of_birth} onChange={set('date_of_birth')} />
              </div>
            </div>
          </div>

          <div>
            <p className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-3">Parent Details</p>
            <div className="grid grid-cols-2 gap-3 g-2">
              <div>
                <label className="label">Parent name *</label>
                <input className="input" value={form.parent_name} onChange={set('parent_name')} required placeholder="Guardian name" />
              </div>
              <div>
                <label className="label">Phone *</label>
                <input className="input" value={form.parent_phone} onChange={set('parent_phone')} required placeholder="10-digit" maxLength={10} />
              </div>
              <div>
                <label className="label">Email</label>
                <input className="input" type="email" value={form.parent_email} onChange={set('parent_email')} placeholder="parent@email.com" />
              </div>
            </div>
          </div>

          <div>
            <p className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-3">Application Status</p>
            <div className="grid grid-cols-2 gap-3 g-2">
              <div>
                <label className="label">Status</label>
                <select className="input" value={form.status} onChange={set('status')}>
                  {STATUSES.map(s => <option key={s}>{s}</option>)}
                </select>
              </div>
            </div>
          </div>

          <div>
            <p className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-3">Documents checklist</p>
            <DocsChecklist value={docs} onChange={setDocs} />
          </div>

          <div>
            <label className="label">Notes</label>
            <textarea className="input resize-none" rows={2} value={form.notes} onChange={set('notes')}
              placeholder="Any notes about this application..." />
          </div>

          <div className="flex gap-3 pt-1">
            <button type="submit" disabled={saving} className="btn-primary flex-1 justify-center disabled:opacity-60">
              {saving ? 'Saving...' : initial ? 'Update Application' : 'Create Application'}
            </button>
            <button type="button" onClick={onClose} className="btn-ghost">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── Main Admissions Page ──────────────────────────────────────────────────────
export default function Admissions() {
  const navigate = useNavigate()
  const [admissions, setAdmissions] = useState([])
  const [stats,      setStats]      = useState({ total_applications:0, pending_review:0, admitted_this_year:0, this_month:0, conversion_rate:0 })
  const [loading,    setLoading]    = useState(true)
  const [search,     setSearch]     = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [showAdd,    setShowAdd]    = useState(false)
  const [editItem,   setEditItem]   = useState(null)
  const [convertItem,setConvertItem]= useState(null)
  const [docsItem,  setDocsItem]  = useState(null)
  const [showCheck, setShowCheck] = useState(false)
  const [docTypes,  setDocTypes]  = useState(DEFAULT_DOCS)
  const [toast,      setToast]      = useState('')

  const showToast = msg => { setToast(msg); setTimeout(() => setToast(''), 3000) }

  const load = async () => {
    setLoading(true)
    try {
      const [sRes, lRes] = await Promise.allSettled([
        api.get('/admissions/stats'),
        api.get('/admissions', { params:{ status: statusFilter !== 'All' ? statusFilter : undefined, limit: 500 } }),
      ])
      if (sRes.status === 'fulfilled') setStats(sRes.value.data)
      if (lRes.status === 'fulfilled') setAdmissions(lRes.value.data.admissions || lRes.value.data || [])
    } catch {} finally { setLoading(false) }
  }

  useEffect(() => { load() }, [statusFilter])

  const loadTypes = async () => {
    try { const r = await api.get('/admissions/doc-types'); if (Array.isArray(r.data.types) && r.data.types.length) setDocTypes(r.data.types) } catch {}
  }
  useEffect(() => { loadTypes() }, [])
  const docApi = {
    types: docTypes,
    add:       async (label, required) => { await api.post('/admissions/doc-types', { label, required }); await loadTypes() },
    remove:    async d => { await api.delete(`/admissions/doc-types/${d.id}`); await loadTypes() },
    toggleReq: async d => { await api.put(`/admissions/doc-types/${d.id}`, { required: !d.req }); await loadTypes() },
  }

  const filtered = admissions.filter(a => {
    const q = search.toLowerCase()
    return !q || a.student_name?.toLowerCase().includes(q) || a.parent_name?.toLowerCase().includes(q) || a.parent_phone?.includes(q)
  })

  const handleStatusChange = async (id, status) => {
    try {
      await api.put(`/admissions/${id}`, { status })
      showToast(`Status updated to ${status}`)
      load()
    } catch { showToast('❌ Failed to update status') }
  }

  return (
    <DocCtx.Provider value={docApi}>
    <Layout>
      <div className="page">
        {toast && (
          <div className="fixed top-5 right-5 z-50 bg-ink text-white text-sm px-5 py-3 rounded-xl shadow-xl">{toast}</div>
        )}

        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="font-serif text-2xl lg:text-3xl font-bold text-ink">Admissions</h1>
            <p className="text-gray-400 text-sm mt-1">Manage applications · Convert to student when admitted</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setShowCheck(true)} className="btn-ghost text-sm" title="Find out why an enrolled student is not in the Students list">🩺 Check enrolled students</button>
            <button onClick={() => setShowAdd(true)} className="btn-primary">+ New Application</button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-5 gap-4 mb-8 g-3">
          {[
            { label:'Total applications', value: stats.total_applications, color:'text-ink'       },
            { label:'Pending review',     value: stats.pending_review,     color:'text-blue-600'  },
            { label:'Admitted this year', value: stats.admitted_this_year, color:'text-green-600' },
            { label:'This month',         value: stats.this_month,         color:'text-ink'       },
            { label:'Conversion rate',    value: `${stats.conversion_rate||0}%`, color:'text-brand-600' },
          ].map(s => (
            <div key={s.label} className="stat-card">
              <p className="label">{s.label}</p>
              <p className={`font-serif text-3xl font-bold mt-1 ${s.color}`}>{s.value}</p>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-3 mb-5" style={{ alignItems:"center" }}>
          <input type="text" className="input max-w-xs"
            placeholder="Search by name or phone..."
            value={search} onChange={e => setSearch(e.target.value)} />
          <div className="flex gap-1 bg-white border border-gray-200 rounded-lg p-1" style={{ overflowX:"auto", maxWidth:"100%" }}>
            {['All', ...STATUSES].map(s => (
              <button key={s} onClick={() => setStatusFilter(s)}
                className={'text-xs px-3 py-1.5 rounded-md transition-colors ' +
                  (statusFilter===s ? 'bg-ink text-white font-medium' : 'text-gray-500 hover:bg-cream')}
                style={{ whiteSpace:"nowrap" }}>
                {s}
              </button>
            ))}
          </div>
          <span className="text-xs text-gray-400 self-center ml-auto">{filtered.length} applications</span>
        </div>

        {/* Table */}
        <div className="card" style={{padding:0,overflowX:"auto"}}>
          <table className="w-full text-sm">
            <thead className="border-b border-gray-100 bg-paper">
              <tr>
                {['Student','Grade','Parent','Phone','Docs','Applied on','Status','Action'].map(h => (
                  <th key={h} className="text-left text-xs text-gray-400 font-medium px-5 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {loading ? (
                <tr><td colSpan={8} className="text-center py-12 text-gray-400 text-sm">Loading...</td></tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-12">
                    <p className="text-gray-400 text-sm mb-3">No applications found</p>
                    <button onClick={() => setShowAdd(true)} className="btn-primary text-sm">
                      + New Application
                    </button>
                  </td>
                </tr>
              ) : filtered.map(a => {
                const ss = STATUS_STYLE[a.status] || STATUS_STYLE['New']
                const isAdmitted   = a.status === 'Admitted'
                const isConverted  = a.student_id != null
                return (
                  <tr key={a.id} className="hover:bg-paper">
                    {/* Student */}
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-brand-50 flex items-center justify-center text-sm font-bold text-brand-600 flex-shrink-0">
                          {a.student_name?.[0]}
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-ink">{a.student_name}</p>
                          {isConverted && (
                            <span className="text-xs text-green-600">✓ Enrolled</span>
                          )}
                        </div>
                      </div>
                    </td>
                    {/* Grade */}
                    <td className="px-5 py-3 text-xs text-gray-600">{a.grade_applied}</td>
                    {/* Parent */}
                    <td className="px-5 py-3 text-xs text-gray-500">{a.parent_name}</td>
                    {/* Phone */}
                    <td className="px-5 py-3">
                      <a href={`tel:${a.parent_phone}`} className="text-xs text-brand-600 hover:underline">
                        {a.parent_phone}
                      </a>
                    </td>
                    {/* Docs */}
                    <td className="px-5 py-3">
                      {(() => { const n = reqDone(docsOf(a, docTypes), docTypes), tot = reqKeysOf(docTypes).length, ok = n === tot; return (
                        <button onClick={() => setDocsItem(a)} title="Edit documents"
                          className={'text-xs font-medium px-2 py-0.5 rounded-full hover:opacity-80 ' + (ok ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700')}>
                          {ok ? '✓ Complete' : `⏳ ${n}/${tot}`} ✎
                        </button>) })()}
                    </td>
                    {/* Date */}
                    <td className="px-5 py-3 text-xs text-gray-400">{fmtDate(a.created_at)}</td>
                    {/* Status */}
                    <td className="px-5 py-3">
                      <select
                        value={a.status}
                        onChange={e => handleStatusChange(a.id, e.target.value)}
                        style={{ fontSize:11, fontWeight:600, padding:'3px 8px', borderRadius:20,
                          background:ss.bg, color:ss.text, border:'none', cursor:'pointer', outline:'none' }}>
                        {STATUSES.map(s => <option key={s}>{s}</option>)}
                      </select>
                    </td>
                    {/* Action */}
                    <td className="px-5 py-3" style={{ minWidth:200 }}>
                      <div className="flex items-center gap-2" style={{ whiteSpace:"nowrap" }}>
                        {isConverted ? (
                          <>
                            <button onClick={() => navigate('/students')}
                              className="text-xs text-green-600 hover:underline font-medium whitespace-nowrap">
                              View student →
                            </button>
                            <span className="text-gray-200">|</span>
                            <button onClick={() => setDocsItem(a)} className="text-xs text-brand-600 hover:underline font-medium">📄 Documents</button>
                          </>
                        ) : (
                          <>
                            {a.status !== 'Rejected' && (
                              <>
                                <button onClick={() => setConvertItem(a)}
                                  className="text-xs bg-green-600 text-white px-3 py-1.5 rounded-lg hover:bg-green-700 font-semibold whitespace-nowrap">
                                  ✓ Documents &amp; Enroll
                                </button>
                                <span className="text-gray-200">|</span>
                              </>
                            )}
                            <button onClick={() => setEditItem(a)}
                              className="text-xs text-brand-600 hover:underline font-medium">
                              Edit
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* How it works banner */}
        <div className="card mt-5 bg-blue-50 border-blue-100">
          <p className="text-sm font-semibold text-ink mb-3">How Admissions → Students works</p>
          <div className="flex gap-0">
            {[
              { n:'1', label:'New application',    desc:'Parent applies, docs submitted', color:'#6b7280' },
              { n:'2', label:'Under review',        desc:'Team reviews documents', color:'#2563eb' },
              { n:'3', label:'Interview scheduled', desc:'Campus visit / interview', color:'#b45309' },
              { n:'4', label:'Admitted',            desc:'Approval given', color:'#15803d' },
              { n:'5', label:'Enroll as Student',  desc:'Click button → student record created', color:'#5d5cf5' },
            ].map((step, i) => (
              <div key={step.n} className="flex items-center">
                <div className="text-center px-3">
                  <div style={{ width:28, height:28, borderRadius:'50%', background:step.color, color:'white', fontSize:12, fontWeight:700, display:'flex', alignItems:'center', justifyContent:'center', margin:'0 auto 6px' }}>
                    {step.n}
                  </div>
                  <p style={{ fontSize:11, fontWeight:600, color:step.color }}>{step.label}</p>
                  <p style={{ fontSize:10, color:'#9ca3af', marginTop:2 }}>{step.desc}</p>
                </div>
                {i < 4 && <div style={{ fontSize:16, color:'#e5e7eb', margin:'0 4px', marginBottom:12 }}>→</div>}
              </div>
            ))}
          </div>
        </div>
      </div>

      {showAdd    && <AdmissionModal onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); load(); showToast('✅ Application created!') }} />}
      {editItem   && <AdmissionModal initial={editItem} onClose={() => setEditItem(null)} onSaved={() => { setEditItem(null); load(); showToast('✅ Application updated!') }} />}
      {showCheck && <CheckModal onClose={() => setShowCheck(false)} onFixed={r => showToast(`✅ Fixed · ${r.enrolled_in_year} added to ${r.active_year}${r.unlinked ? `, ${r.unlinked} unlinked` : ''}`)} />}
      {docsItem && <DocsModal admission={docsItem} onClose={() => setDocsItem(null)} onSaved={() => { setDocsItem(null); load(); showToast('✅ Documents updated') }} />}
      {convertItem && (
        <ConvertModal
          admission={convertItem}
          onClose={() => setConvertItem(null)}
          onConverted={() => { setConvertItem(null); load(); navigate('/students'); }}
        />
      )}
    </Layout>
    </DocCtx.Provider>
  )
}