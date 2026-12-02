import { useState, useEffect, useCallback, useRef } from 'react'
import Layout from '../components/Layout'
import api from '../api/axios'

const when = (iso) => {
  const d = new Date(iso); if (isNaN(d)) return ''
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export default function ParentMessages() {
  const [threads, setThreads] = useState([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(null)   // {thread, messages}
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [msg, setMsg] = useState('')
  const endRef = useRef(null)
  const flash = (m) => { setMsg(m); setTimeout(() => setMsg(''), 3000) }

  const loadList = useCallback(async () => {
    try { const r = await api.get('/parent/staff/threads'); setThreads(r.data.threads) }
    catch (e) { flash(e?.response?.data?.message || 'Could not load messages') } finally { setLoading(false) }
  }, [])
  useEffect(() => { loadList(); const t = setInterval(loadList, 20000); return () => clearInterval(t) }, [loadList])

  const openThread = async (id) => {
    try { const r = await api.get(`/parent/staff/threads/${id}`); setOpen(r.data); loadList() }
    catch (e) { flash(e?.response?.data?.message || 'Could not open') }
  }
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [open])

  const send = async () => {
    const body = text.trim(); if (!body || !open) return
    setSending(true)
    try { await api.post(`/parent/staff/threads/${open.thread.id}/reply`, { body }); setText(''); await openThread(open.thread.id) }
    catch (e) { flash(e?.response?.data?.message || 'Could not send') } finally { setSending(false) }
  }

  return (
    <Layout>
      <div className="p-4 md:p-6 max-w-5xl mx-auto">
        <h1 className="text-xl font-bold text-gray-800 mb-1">Parent messages</h1>
        <p className="text-sm text-gray-500 mb-4">Conversations started by parents from the app.</p>
        {msg && <div className="mb-3 text-sm bg-gray-800 text-white rounded-lg px-3 py-2">{msg}</div>}
        <div className="grid md:grid-cols-5 gap-4">
          <div className={`md:col-span-2 bg-white border rounded-xl overflow-hidden ${open ? 'hidden md:block' : ''}`}>
            {loading && <div className="p-6 text-center text-gray-400 text-sm">Loading…</div>}
            {!loading && !threads.length && <div className="p-6 text-center text-gray-400 text-sm">No messages yet</div>}
            {threads.map((t) => (
              <button key={t.id} onClick={() => openThread(t.id)} className={`w-full text-left p-3 border-t first:border-t-0 hover:bg-gray-50 ${open?.thread.id === t.id ? 'bg-blue-50' : ''}`}>
                <div className="flex justify-between gap-2">
                  <span className="font-medium text-gray-800 truncate">{t.parent_name || 'Parent'} <span className="text-gray-400 font-normal">· {t.student_name}</span></span>
                  {t.teacher_unread > 0 && <span className="text-xs bg-red-500 text-white rounded-full px-2">{t.teacher_unread}</span>}
                </div>
                <div className="text-xs text-gray-500 truncate">{t.subject}</div>
                <div className="text-xs text-gray-400 truncate">{t.last_body}</div>
                <div className="text-[11px] text-gray-400">{when(t.last_message_at)}</div>
              </button>
            ))}
          </div>

          <div className={`md:col-span-3 bg-white border rounded-xl flex flex-col h-[70vh] ${open ? '' : 'hidden md:flex'}`}>
            {!open ? <div className="m-auto text-gray-400 text-sm">Select a conversation</div> : (<>
              <div className="p-3 border-b flex items-center gap-2">
                <button onClick={() => setOpen(null)} className="md:hidden text-blue-600 text-sm">← Back</button>
                <div className="min-w-0">
                  <div className="font-semibold text-gray-800 truncate">{open.thread.subject}</div>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-gray-50">
                {open.messages.map((m) => {
                  const mine = m.sender_type !== 'parent'
                  return (
                    <div key={m.id} className={`flex ${mine ? 'justify-end' : ''}`}>
                      <div className={`max-w-[80%] rounded-xl px-3 py-2 text-sm ${mine ? 'bg-blue-600 text-white' : 'bg-white border text-gray-800'}`}>
                        <div className="whitespace-pre-wrap break-words">{m.body}</div>
                        <div className={`text-[10px] mt-1 ${mine ? 'text-blue-100' : 'text-gray-400'}`}>{m.sender_name} · {when(m.created_at)}</div>
                      </div>
                    </div>
                  )
                })}
                <div ref={endRef} />
              </div>
              <div className="p-3 border-t flex gap-2">
                <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={2000} placeholder="Type a reply…" className="flex-1 border rounded-lg px-3 py-2 text-sm resize-none" />
                <button disabled={sending || !text.trim()} onClick={send} className="bg-blue-600 text-white rounded-lg px-4 text-sm disabled:opacity-50">Send</button>
              </div>
            </>)}
          </div>
        </div>
      </div>
    </Layout>
  )
}