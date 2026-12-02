import { useState, useEffect, useCallback } from 'react'
import Layout from '../components/Layout'
import api from '../api/axios'

const err = (e, d = 'Something went wrong') => e?.response?.data?.message || d

export default function ParentAccess() {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState('')
  const [dlg, setDlg] = useState(null) // { phone, name, custom, result }

  const flash = (m) => { setMsg(m); setTimeout(() => setMsg(''), 3000) }
  const load = useCallback(async (s) => {
    setLoading(true)
    try { const r = await api.get('/parent/admin/parents', { params: { search: s || undefined } }); setRows(r.data.parents) }
    catch (e) { flash(err(e, 'Could not load parents')) } finally { setLoading(false) }
  }, [])
  useEffect(() => { const t = setTimeout(() => load(q.trim()), 300); return () => clearTimeout(t) }, [q, load])

  const save = async () => {
    setBusy('save')
    try {
      const r = await api.post(`/parent/admin/parents/${dlg.phone}/password`, dlg.custom ? { password: dlg.custom } : {})
      setDlg({ ...dlg, result: r.data.password }); load(q.trim())
    } catch (e) { flash(err(e)) } finally { setBusy('') }
  }
  const remove = async (p) => {
    if (!window.confirm(`Remove the password for ${p.parent_name || p.phone}? They can still log in with OTP.`)) return
    setBusy(p.phone)
    try { const r = await api.delete(`/parent/admin/parents/${p.phone}/password`); flash(r.data.message); load(q.trim()) }
    catch (e) { flash(err(e)) } finally { setBusy('') }
  }
  const shareText = () => `Enroll Connect login\nMobile: ${dlg.phone}\nPassword: ${dlg.result}\nPlease change it after logging in.`
  const copy = async () => { try { await navigator.clipboard.writeText(shareText()); flash('Copied') } catch { flash('Copy failed — select the text manually') } }

  return (
    <Layout>
      <div className="p-4 md:p-6 max-w-5xl mx-auto">
        <h1 className="text-xl font-bold text-gray-800">Parent app logins</h1>
        <p className="text-sm text-gray-500 mb-4">Create or reset the password a parent uses in the Enroll Connect app. Parents can also log in with an OTP on their registered mobile.</p>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by mobile, parent or child name"
          className="w-full border rounded-lg px-3 py-2 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-blue-200" />
        {msg && <div className="mb-3 text-sm bg-gray-800 text-white rounded-lg px-3 py-2">{msg}</div>}
        <div className="bg-white border rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-500 text-left">
              <tr><th className="p-3">Parent</th><th className="p-3">Mobile</th><th className="p-3">Children</th><th className="p-3">Password</th><th className="p-3" /></tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={5} className="p-6 text-center text-gray-400">Loading…</td></tr>}
              {!loading && !rows.length && <tr><td colSpan={5} className="p-6 text-center text-gray-400">No parents found</td></tr>}
              {rows.map((p) => (
                <tr key={p.phone} className="border-t">
                  <td className="p-3 font-medium text-gray-800">{p.parent_name || '—'}</td>
                  <td className="p-3">{p.phone}</td>
                  <td className="p-3 text-gray-600">{p.children}</td>
                  <td className="p-3">{p.has_password
                    ? <span className="text-xs bg-green-50 text-green-700 px-2 py-0.5 rounded-full">Set</span>
                    : <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">OTP only</span>}</td>
                  <td className="p-3 text-right whitespace-nowrap">
                    <button onClick={() => setDlg({ phone: p.phone, name: p.parent_name, custom: '', result: null })} className="text-blue-600 font-medium mr-3">{p.has_password ? 'Reset' : 'Create'}</button>
                    {p.has_password && <button disabled={busy === p.phone} onClick={() => remove(p)} className="text-red-500">Remove</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {dlg && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50" onClick={() => !dlg.result && setDlg(null)}>
          <div className="bg-white rounded-xl p-5 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-bold text-gray-800 mb-1">{dlg.result ? 'Password ready' : 'Set password'}</h2>
            <p className="text-sm text-gray-500 mb-3">{dlg.name || ''} · {dlg.phone}</p>
            {dlg.result ? (
              <>
                <div className="bg-gray-50 border rounded-lg p-3 font-mono text-lg text-center tracking-wide select-all">{dlg.result}</div>
                <p className="text-xs text-amber-700 mt-2">Shown only once. Share it with the parent now.</p>
                <div className="flex gap-2 mt-4">
                  <button onClick={copy} className="flex-1 border rounded-lg py-2 text-sm">Copy</button>
                  <a href={`https://wa.me/91${dlg.phone}?text=${encodeURIComponent(shareText())}`} target="_blank" rel="noreferrer" className="flex-1 bg-green-600 text-white rounded-lg py-2 text-sm text-center">WhatsApp</a>
                </div>
                <button onClick={() => setDlg(null)} className="w-full mt-2 text-sm text-gray-500 py-2">Done</button>
              </>
            ) : (
              <>
                <label className="text-xs text-gray-500">Leave blank to generate a secure password</label>
                <input value={dlg.custom} onChange={(e) => setDlg({ ...dlg, custom: e.target.value })} placeholder="Or type one (8+ chars, letters & numbers)"
                  className="w-full border rounded-lg px-3 py-2 text-sm mt-1" />
                <div className="flex gap-2 mt-4">
                  <button onClick={() => setDlg(null)} className="flex-1 border rounded-lg py-2 text-sm">Cancel</button>
                  <button disabled={busy === 'save'} onClick={save} className="flex-1 bg-blue-600 text-white rounded-lg py-2 text-sm disabled:opacity-60">{busy === 'save' ? 'Saving…' : 'Save'}</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </Layout>
  )
}