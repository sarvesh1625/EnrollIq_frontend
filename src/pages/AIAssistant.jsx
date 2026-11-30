import { useState, useEffect, useRef, useCallback } from 'react'
import Layout from '../components/Layout'
import api from '../api/axios'

/* EnrollIQ — "Ask EnrollIQ" page for admins and chairmen.
 * Save as: frontend/src/pages/AIAssistant.jsx     Route: /assistant      (inside your normal logged-in wrapper)
 * One page, two bots: the server picks the Admin bot or the Chairman bot from the login (POST /api/bot/me/ask). */

const SUGGEST = {
  admin: ['What requires my attention today?', 'How many enquiries did we receive today?', 'Which leads have not been contacted for more than three days?', 'Which classes have not completed attendance?',
          'How much fee was collected today?', 'Which students have overdue fees?', 'Which buses are running late or have GPS offline?', 'Which exam sessions have no assigned invigilators?',
          'Assign unassigned leads to counsellors', 'Draft a fee reminder for parents', 'Generate the daily management report'],
  chairman: ["Give me today's complete institutional performance report", 'How are all my branches performing?', 'Which branch requires immediate attention?', 'Compare branch-wise fee collections',
             'Which branch has the lowest admission conversion rate?', 'Will we achieve our annual admission target?', 'What is our total outstanding fee amount?', 'Which counsellors have the most overdue follow-ups?',
             'What are the top risks facing our institution?', "Generate a complete chairman's morning briefing"],
}
const SESSION_KEY = 'eiq_bot_session'
const sid = () => { try { let s = localStorage.getItem(SESSION_KEY); if (!s) { s = 's' + Math.random().toString(36).slice(2, 10); localStorage.setItem(SESSION_KEY, s) } return s } catch { return 'default' } }
const newSid = () => { const s = 's' + Math.random().toString(36).slice(2, 10); try { localStorage.setItem(SESSION_KEY, s) } catch {} return s }

/* tiny, safe markdown: **bold**, lists, | tables | */
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const inline = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>')
function Md({ text }) {
  const lines = String(text || '').split('\n'); const out = []; let i = 0
  while (i < lines.length) {
    const l = lines[i]
    if (/^\s*\|/.test(l)) {
      const rows = []; while (i < lines.length && /^\s*\|/.test(lines[i])) { rows.push(lines[i]); i++ }
      const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
      const body = rows.filter((r) => !/^\s*\|?\s*:?-{2,}/.test(r)).map(cells)
      out.push(<div key={i} style={{ overflowX: 'auto', margin: '6px 0' }}><table style={{ borderCollapse: 'collapse', fontSize: 13 }}><tbody>{body.map((r, a) => <tr key={a}>{r.map((c, b) => (a === 0 ? <th key={b} style={{ textAlign: 'left', padding: '4px 10px', borderBottom: '1px solid #e5e7eb' }} dangerouslySetInnerHTML={{ __html: inline(c) }} /> : <td key={b} style={{ padding: '4px 10px', borderBottom: '1px solid #f3f4f6' }} dangerouslySetInnerHTML={{ __html: inline(c) }} />))}</tr>)}</tbody></table></div>)
      continue
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {
      const items = []; while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*([-*•]|\d+[.)])\s+/, '')); i++ }
      out.push(<ul key={i} style={{ margin: '4px 0 4px 18px', padding: 0 }}>{items.map((t, k) => <li key={k} style={{ margin: '2px 0' }} dangerouslySetInnerHTML={{ __html: inline(t) }} />)}</ul>); continue
    }
    if (l.trim() === '') { i++; continue }
    out.push(<p key={i} style={{ margin: '4px 0' }} dangerouslySetInnerHTML={{ __html: inline(l.replace(/^#{1,4}\s*/, '')) }} />); i++
  }
  return <div>{out}</div>
}

export default function AIAssistant() {
  const [bot, setBot] = useState('admin')
  const [msgs, setMsgs] = useState([])           // {role, text, log_id?, rating?, confirm?, as_of?, error?}
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [session, setSession] = useState(sid())
  const end = useRef(null)

  useEffect(() => { // restore the conversation
    api.get('/bot/me/history', { params: { session_id: session } }).then((r) => setMsgs((r.data.messages || []).map((m) => ({ role: m.role, text: m.content })))).catch(() => {})
  }, [session])
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }) }, [msgs, busy])
  useEffect(() => { api.get('/auth/me').then((r) => setBot((r.data?.user || r.data)?.role === 'chairman' ? 'chairman' : 'admin')).catch(() => {}) }, [])

  const send = useCallback(async (q) => {
    const text = (q ?? input).trim(); if (!text || busy) return
    setInput(''); setMsgs((m) => [...m, { role: 'user', text }]); setBusy(true)
    try {
      const r = await api.post('/bot/me/ask', { question: text, session_id: session })
      const d = r.data
      setMsgs((m) => [...m, { role: 'assistant', text: d.answer, log_id: d.log_id, confirm: d.confirm, as_of: d.as_of, error: d.error }])
    } catch (e) {
      setMsgs((m) => [...m, { role: 'assistant', text: e.response?.data?.message || 'Something went wrong. Please try again.', error: true }])
    } finally { setBusy(false) }
  }, [input, busy, session])

  const rate = async (idx, rating) => {
    const m = msgs[idx]; if (!m?.log_id) return
    setMsgs((a) => a.map((x, i) => (i === idx ? { ...x, rating } : x)))
    let note; if (rating === 'down') note = window.prompt('What was wrong with this answer? (optional)') || undefined
    api.post('/bot/me/feedback', { log_id: m.log_id, rating, note }).catch(() => {})
  }
  const decide = async (idx, approve) => {
    const m = msgs[idx]
    try {
      const r = await api.post('/bot/me/confirm', { id: m.confirm.id, approve })
      setMsgs((a) => a.map((x, i) => (i === idx ? { ...x, confirm: null } : x)).concat({ role: 'assistant', text: r.data.message || (approve ? 'Done.' : 'Cancelled.') }))
    } catch (e) { setMsgs((a) => a.map((x, i) => (i === idx ? { ...x, confirm: null } : x)).concat({ role: 'assistant', text: e.response?.data?.message || 'Could not complete that.', error: true })) }
  }
  const fresh = () => { api.post('/bot/me/clear', { session_id: session }).catch(() => {}); setMsgs([]); setSession(newSid()) }

  return (
    <Layout>
      <div className="page" style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 120px)' }}>
        <div className="page-head">
          <div>
            <h1 className="font-serif text-2xl lg:text-3xl font-bold text-ink">Ask EnrollIQ{bot === 'chairman' ? ' — Chairman' : ''}</h1>
            <p className="text-gray-400 text-sm mt-1">Ask anything about your school{bot === 'chairman' ? 's' : ''} in plain words. Answers come from your live data; actions always ask you to confirm first.</p>
          </div>
          <button className="btn" onClick={fresh} disabled={!msgs.length}>New chat</button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '4px 2px 12px' }}>
          {!msgs.length && (
            <div style={{ marginTop: 8 }}>
              <div style={{ color: '#6b7280', fontSize: 14, marginBottom: 10 }}>Try one of these, or type your own question:</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {SUGGEST[bot].map((s) => <button key={s} onClick={() => send(s)} style={{ border: '1px solid #e5e7eb', background: '#fff', borderRadius: 999, padding: '7px 14px', fontSize: 13, cursor: 'pointer' }}>{s}</button>)}
              </div>
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start', margin: '10px 0' }}>
              <div style={{ maxWidth: '82%', background: m.role === 'user' ? '#4f46e5' : m.error ? '#fef2f2' : '#fff', color: m.role === 'user' ? '#fff' : '#111827', border: m.role === 'user' ? 'none' : '1px solid #e5e7eb', borderRadius: 16, padding: '10px 14px', fontSize: 14.5, lineHeight: 1.5 }}>
                {m.role === 'user' ? m.text : <Md text={m.text} />}
                {m.confirm && (
                  <div style={{ marginTop: 10, border: '1px solid #c7d2fe', background: '#eef2ff', borderRadius: 12, padding: 12 }}>
                    <div style={{ fontWeight: 700, marginBottom: 4 }}>{m.confirm.title}</div>
                    <div style={{ fontSize: 13, color: '#374151', marginBottom: 8 }}>{m.confirm.summary}</div>
                    {m.confirm.details && Object.entries(m.confirm.details).map(([k, v]) => <div key={k} style={{ fontSize: 12.5 }}><span style={{ color: '#6b7280' }}>{k}:</span> {v}</div>)}
                    <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                      <button onClick={() => decide(i, true)} style={{ background: '#4f46e5', color: '#fff', border: 0, borderRadius: 8, padding: '7px 16px', fontWeight: 600, cursor: 'pointer' }}>Confirm</button>
                      <button onClick={() => decide(i, false)} style={{ background: '#fff', border: '1px solid #d1d5db', borderRadius: 8, padding: '7px 16px', cursor: 'pointer' }}>Cancel</button>
                    </div>
                  </div>
                )}
                {m.role === 'assistant' && m.log_id && (
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 6, fontSize: 12, color: '#9ca3af' }}>
                    {m.as_of && <span>as of {m.as_of}</span>}
                    <button onClick={() => rate(i, 'up')} title="Helpful" style={{ border: 0, background: 'none', cursor: 'pointer', opacity: m.rating === 'up' ? 1 : 0.45 }}>👍</button>
                    <button onClick={() => rate(i, 'down')} title="Wrong or unhelpful" style={{ border: 0, background: 'none', cursor: 'pointer', opacity: m.rating === 'down' ? 1 : 0.45 }}>👎</button>
                  </div>
                )}
              </div>
            </div>
          ))}
          {busy && <div style={{ color: '#9ca3af', fontSize: 13, margin: '8px 4px' }}>Looking at your data…</div>}
          <div ref={end} />
        </div>

        <form onSubmit={(e) => { e.preventDefault(); send() }} style={{ display: 'flex', gap: 8, paddingTop: 8 }}>
          <input className="input" style={{ flex: 1 }} placeholder="Ask anything about your school…" value={input} onChange={(e) => setInput(e.target.value)} maxLength={1000} />
          <button className="btn btn-primary" type="submit" disabled={busy || !input.trim()}>Send</button>
        </form>
      </div>
    </Layout>
  )
}