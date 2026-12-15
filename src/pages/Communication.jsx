import { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import Layout from '../components/Layout'
import {
  getCommStats, getMessages, sendMessage,
  getAnnouncements, sendAnnouncement, getAudience, getClasses,
  getNotifications, markAllRead,
} from '../api/communication'
import { getStudents } from '../api/students'

// Messages and broadcasts reach parents through the PARENT APP (in-app notification + phone push).
// WhatsApp / SMS / Email are not connected yet, so they cannot be chosen (older records still show).

const PAGE = 30
const MSG_MAX = 1000
const ANN_MAX = 2000

const CHANNEL_ICON  = { App: '📱', WhatsApp: '💬', SMS: '✉️', Email: '📧', Both: '💬' }
const CHANNEL_LABEL = { App: 'Parent app' }
const channelName   = c => CHANNEL_LABEL[c] || c || '—'
const STATUS_DOT    = { Delivered: 'bg-green-400', Sent: 'bg-blue-400', Failed: 'bg-red-400', Pending: 'bg-amber-400' }
const STATUS_HINT   = {
  Delivered: 'Sent to the parent’s phone',
  Sent:      'Saved in the parent app — the parent has not logged in on a phone yet',
  Failed:    'Could not be delivered',
}

const NOTIF_ICON = {
  lead_alert:       { bg: 'bg-brand-50', text: 'text-brand-600',  symbol: '⚡' },
  fee_reminder:     { bg: 'bg-amber-50', text: 'text-amber-700',  symbol: '₹'  },
  admission_update: { bg: 'bg-green-50', text: 'text-green-700',  symbol: '✓'  },
  system:           { bg: 'bg-gray-100', text: 'text-gray-500',   symbol: 'ℹ'  },
}

const errText = e => e?.response?.data?.message || e?.message || 'Something went wrong. Please try again.'

function timeAgo(iso) {
  const t = new Date(iso).getTime()
  if (!iso || Number.isNaN(t)) return ''
  const diff = (Date.now() - t) / 1000
  if (diff < 60)    return 'just now'
  if (diff < 3600)  return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

function Empty({ icon, title, hint }) {
  return (
    <div className="card text-center" style={{ padding: '40px 20px' }}>
      <div className="text-3xl mb-2">{icon}</div>
      <p className="text-sm font-medium text-ink">{title}</p>
      {hint && <p className="text-xs text-gray-400 mt-1">{hint}</p>}
    </div>
  )
}

function ErrorLine({ children }) {
  if (!children) return null
  return <div className="bg-red-50 text-red-600 text-sm rounded-lg px-3 py-2">{children}</div>
}

// ── Send Message Modal ────────────────────────────────────────────────────────
function SendMessageModal({ onClose, onSent }) {
  const [body, setBody]       = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError]     = useState('')

  const [query, setQuery]         = useState('')
  const [results, setResults]     = useState([])
  const [searching, setSearching] = useState(false)
  const [student, setStudent]     = useState(null)

  useEffect(() => {
    if (student) return
    if (!query.trim()) { setResults([]); return }
    setSearching(true)
    const t = setTimeout(() => {
      getStudents({ search: query.trim(), limit: 8 })
        .then(res => setResults(res.data.students || []))
        .catch(() => setResults([]))
        .finally(() => setSearching(false))
    }, 350)
    return () => clearTimeout(t)
  }, [query, student])

  const templates = [
    'Fee reminder: Your fee payment is due. Please clear at the earliest.',
    'Campus visit confirmed. Please bring all required documents.',
    'Fee receipt has been generated. Thank you for your payment.',
    'Reminder: Parent-teacher meeting is scheduled at school. Please attend.',
  ]

  const handleSend = async e => {
    e.preventDefault()
    if (!student || sending) return
    setSending(true); setError('')
    try {
      const { data } = await sendMessage({ channel: 'App', student_id: student.id, body: body.trim() })
      onSent({ kind: 'message', name: student.parent_name || 'the parent', devices: data.devices })
    } catch (err) {
      setError(errText(err))      // the message stays in the box so nothing is lost
    } finally { setSending(false) }
  }

  const noPhone = student && !student.parent_phone

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-md shadow-xl max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="p-6 border-b border-gray-100">
          <h2 className="font-serif text-xl font-bold text-ink">Send message</h2>
          <p className="text-sm text-gray-400 mt-0.5">1-to-1 message to a parent, in the parent app</p>
        </div>
        <form onSubmit={handleSend} className="p-6 flex flex-col gap-4">
          <div>
            <label className="label">Student *</label>
            {student ? (
              <div className="flex items-center justify-between border border-gray-200 rounded-lg px-3 py-2.5 bg-cream">
                <div>
                  <p className="text-sm font-medium text-ink">{student.name} · {student.class}</p>
                  <p className="text-xs text-gray-400 mt-0.5">{student.parent_name || 'No parent name'} {student.parent_phone ? `(${student.parent_phone})` : ''}</p>
                </div>
                <button type="button" onClick={() => { setStudent(null); setQuery('') }} className="text-xs text-gray-400 hover:text-ink">Change</button>
              </div>
            ) : (
              <div className="relative">
                <input className="input" placeholder="Search student by name, roll no, or parent phone..."
                  value={query} onChange={e => setQuery(e.target.value)} autoFocus />
                {query.trim() && (
                  <div className="absolute z-10 top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-56 overflow-y-auto">
                    {searching ? <p className="text-xs text-gray-400 px-3 py-3">Searching...</p>
                      : results.length === 0 ? <p className="text-xs text-gray-400 px-3 py-3">No students found</p>
                      : results.map(s => (
                        <button key={s.id} type="button" onClick={() => { setStudent(s); setResults([]) }}
                          className="w-full text-left px-3 py-2.5 hover:bg-cream border-b border-gray-50 last:border-0">
                          <p className="text-sm font-medium text-ink">{s.name} · {s.class}</p>
                          <p className="text-xs text-gray-400 mt-0.5">{s.parent_name || 'No parent name'} {s.parent_phone ? `(${s.parent_phone})` : '— no phone on file'}</p>
                        </button>
                      ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div>
            <label className="label">Sent through</label>
            <div className="flex gap-2 flex-wrap">
              <span className="flex-1 text-center py-2 rounded-lg text-sm font-medium border bg-ink text-white border-ink">📱 Parent app</span>
              {['WhatsApp', 'SMS', 'Email'].map(ch => (
                <span key={ch} title="Not connected yet" className="py-2 px-3 rounded-lg text-xs border border-gray-100 text-gray-300 cursor-not-allowed">{CHANNEL_ICON[ch]} {ch}</span>
              ))}
            </div>
            <p className="text-xs text-gray-400 mt-1.5">The parent gets it inside the app and as a phone notification. WhatsApp, SMS and Email need a messaging provider to be connected first.</p>
          </div>

          <div>
            <label className="label">Quick templates</label>
            <div className="flex flex-col gap-1.5">
              {templates.map((t, i) => (
                <button key={i} type="button" onClick={() => setBody(t)}
                  className="text-left text-xs text-gray-500 hover:text-ink px-3 py-2 rounded-lg hover:bg-cream transition-colors border border-gray-100">{t}</button>
              ))}
            </div>
          </div>

          <div>
            <label className="label">Message *</label>
            <textarea className="input resize-none" rows={3} value={body} maxLength={MSG_MAX}
              onChange={e => setBody(e.target.value)} placeholder="Type your message..." required />
            <p className="text-xs text-gray-400 mt-1 text-right">{body.length} / {MSG_MAX}</p>
          </div>

          {noPhone && <ErrorLine>No parent phone number on file for this student — add one in Students before sending.</ErrorLine>}
          <ErrorLine>{error}</ErrorLine>

          <div className="flex gap-3 pt-1">
            <button type="submit" disabled={sending || !student || noPhone || !body.trim()} className="btn-primary flex-1 disabled:opacity-60">
              {sending ? 'Sending...' : 'Send to parent'}
            </button>
            <button type="button" onClick={onClose} className="btn-ghost">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── Broadcast Modal ───────────────────────────────────────────────────────────
function AnnouncementModal({ onClose, onSent }) {
  const [form, setForm]       = useState({ title: '', body: '', audience: 'All', audience_filter: '' })
  const [classes, setClasses] = useState([])
  const [aud, setAud]         = useState(null)        // { parents, students, without_phone }
  const [confirming, setConfirming] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError]     = useState('')
  const set = f => e => { setConfirming(false); setForm(p => ({ ...p, [f]: e.target.value })) }

  useEffect(() => { getClasses().then(r => setClasses(r.data.classes || [])).catch(() => setClasses([])) }, [])

  // live count of who will actually receive it
  useEffect(() => {
    if (form.audience === 'Grade-wise' && !form.audience_filter) { setAud(null); return }
    let alive = true
    getAudience({ audience: form.audience, filter: form.audience_filter })
      .then(r => { if (alive) setAud(r.data) })
      .catch(() => { if (alive) setAud(null) })
    return () => { alive = false }
  }, [form.audience, form.audience_filter])

  const target = form.audience === 'All' ? 'All parents' : form.audience_filter ? `Grade ${String(form.audience_filter).replace(/^grade\s*/i, '')} parents` : 'Choose a grade'
  const nobody = aud && aud.parents === 0

  const review = e => { e.preventDefault(); setError(''); setConfirming(true) }
  const send = async () => {
    if (sending) return
    setSending(true); setError('')
    try {
      await sendAnnouncement({ ...form, title: form.title.trim(), body: form.body.trim(), channel: 'App' })
      onSent({ kind: 'broadcast', count: aud?.parents })
    } catch (err) { setError(errText(err)); setConfirming(false) }
    finally { setSending(false) }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-md shadow-xl max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="p-6 border-b border-gray-100">
          <h2 className="font-serif text-xl font-bold text-ink">Broadcast announcement</h2>
          <p className="text-sm text-gray-400 mt-0.5">Send to many parents at once, in the parent app</p>
        </div>
        <form onSubmit={review} className="p-6 flex flex-col gap-4">
          <div>
            <label className="label">Title *</label>
            <input className="input" value={form.title} maxLength={200} onChange={set('title')} placeholder="e.g. PTM Notice — April 2026" required />
          </div>
          <div>
            <label className="label">Message *</label>
            <textarea className="input resize-none" rows={4} value={form.body} maxLength={ANN_MAX} onChange={set('body')} placeholder="Type your announcement..." required />
            <p className="text-xs text-gray-400 mt-1 text-right">{form.body.length} / {ANN_MAX}</p>
          </div>
          <div className="grid grid-cols-2 gap-3 g-2">
            <div>
              <label className="label">Recipients</label>
              <select className="input" value={form.audience} onChange={e => { setConfirming(false); setForm(p => ({ ...p, audience: e.target.value, audience_filter: '' })) }}>
                <option value="All">All parents</option>
                <option value="Grade-wise">Grade-wise</option>
              </select>
            </div>
            <div>
              <label className="label">Sent through</label>
              <div className="input flex items-center text-sm text-ink bg-cream">📱 Parent app</div>
            </div>
          </div>
          {form.audience === 'Grade-wise' && (
            <div>
              <label className="label">Select grade</label>
              <select className="input" value={form.audience_filter} onChange={set('audience_filter')} required>
                <option value="">Choose grade</option>
                {classes.map(g => <option key={g} value={g}>{/^\d+$/.test(g) ? `Grade ${g}` : g}</option>)}
              </select>
            </div>
          )}

          <div className={`rounded-xl px-4 py-3 text-sm ${nobody ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-700'}`}>
            Will be sent to: <strong>{target}</strong>
            {aud && <> — <strong>{aud.parents}</strong> parent{aud.parents === 1 ? '' : 's'}</>}
            {aud && aud.without_phone > 0 && <p className="text-xs mt-1 opacity-80">{aud.without_phone} student{aud.without_phone === 1 ? ' has' : 's have'} no parent phone on file and will be skipped.</p>}
            {nobody && <p className="text-xs mt-1">No parent phone numbers found for this audience.</p>}
          </div>

          <ErrorLine>{error}</ErrorLine>

          {confirming ? (
            <div className="border border-amber-200 bg-amber-50 rounded-xl p-4">
              <p className="text-sm text-amber-800 font-medium">Send “{form.title.trim()}” to {aud ? `${aud.parents} parent${aud.parents === 1 ? '' : 's'}` : target}?</p>
              <p className="text-xs text-amber-700 mt-1">Parents are notified straight away. This cannot be undone.</p>
              <div className="flex gap-3 mt-3">
                <button type="button" onClick={send} disabled={sending} className="btn-primary flex-1 disabled:opacity-60">{sending ? 'Sending...' : 'Yes, send now'}</button>
                <button type="button" onClick={() => setConfirming(false)} className="btn-ghost">Back</button>
              </div>
            </div>
          ) : (
            <div className="flex gap-3 pt-1">
              <button type="submit" disabled={nobody || (form.audience === 'Grade-wise' && !form.audience_filter)} className="btn-primary flex-1 disabled:opacity-60">Review & send</button>
              <button type="button" onClick={onClose} className="btn-ghost">Cancel</button>
            </div>
          )}
        </form>
      </div>
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function Communication() {
  const navigate = useNavigate()
  const [tab, setTab]                 = useState('messages')
  const [stats, setStats]             = useState(null)
  const [messages, setMessages]       = useState([])
  const [msgTotal, setMsgTotal]       = useState(0)
  const [announcements, setAnnouncements] = useState([])
  const [annTotal, setAnnTotal]       = useState(0)
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading]         = useState(true)
  const [error, setError]             = useState('')
  const [notice, setNotice]           = useState('')
  const [showMsgModal, setShowMsgModal] = useState(false)
  const [showAnnModal, setShowAnnModal] = useState(false)
  const [channelFilter, setChannelFilter] = useState('All')
  const [search, setSearch]           = useState('')
  const [query, setQuery]             = useState('')       // debounced search
  const [expanded, setExpanded]       = useState(null)
  const [moreBusy, setMoreBusy]       = useState(false)

  useEffect(() => { const t = setTimeout(() => setQuery(search.trim()), 350); return () => clearTimeout(t) }, [search])
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(''), 8000); return () => clearTimeout(t) }, [notice])

  const loadMessages = useCallback(async () => {
    const r = await getMessages({ channel: channelFilter, search: query || undefined, limit: PAGE, offset: 0 })
    setMessages(r.data.messages || []); setMsgTotal(r.data.total || 0)
  }, [channelFilter, query])

  const loadAll = useCallback(async () => {
    setError('')
    const [s, m, a, n] = await Promise.allSettled([
      getCommStats(),
      getMessages({ channel: channelFilter, search: query || undefined, limit: PAGE, offset: 0 }),
      getAnnouncements({ limit: PAGE, offset: 0 }),
      getNotifications(),
    ])
    if (s.status === 'fulfilled') setStats(s.value.data)
    if (m.status === 'fulfilled') { setMessages(m.value.data.messages || []); setMsgTotal(m.value.data.total || 0) }
    if (a.status === 'fulfilled') { setAnnouncements(a.value.data.announcements || []); setAnnTotal(a.value.data.total || 0) }
    if (n.status === 'fulfilled') { setNotifications(n.value.data.notifications || []); setUnreadCount(n.value.data.unread_count || 0) }
    const failed = [m, a].find(x => x.status === 'rejected')
    if (failed) setError(errText(failed.reason))
    setLoading(false)
  }, [channelFilter, query])

  useEffect(() => { loadAll() }, []) // first load only; filters reload just the message list below

  // re-run the message list when the filter / search changes (not on first mount)
  const mounted = useRef(false)
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return }
    loadMessages().catch(e => setError(errText(e)))
  }, [channelFilter, query]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadMoreMessages = async () => {
    setMoreBusy(true)
    try {
      const r = await getMessages({ channel: channelFilter, search: query || undefined, limit: PAGE, offset: messages.length })
      setMessages(prev => [...prev, ...(r.data.messages || [])]); setMsgTotal(r.data.total || 0)
    } catch (e) { setError(errText(e)) } finally { setMoreBusy(false) }
  }
  const loadMoreAnnouncements = async () => {
    setMoreBusy(true)
    try {
      const r = await getAnnouncements({ limit: PAGE, offset: announcements.length })
      setAnnouncements(prev => [...prev, ...(r.data.announcements || [])]); setAnnTotal(r.data.total || 0)
    } catch (e) { setError(errText(e)) } finally { setMoreBusy(false) }
  }

  const handleMarkAllRead = async () => {
    try {
      await markAllRead()
      setNotifications(prev => prev.map(n => ({ ...n, is_read: 1 })))
      setUnreadCount(0)
    } catch (e) { setError(errText(e)) }
  }

  const handleSent = info => {
    setShowMsgModal(false); setShowAnnModal(false)
    if (info?.kind === 'message') {
      setNotice(info.devices > 0
        ? `✓ Message sent to ${info.name} — delivered to their phone.`
        : `✓ Message saved for ${info.name} in the parent app. They have not logged in on a phone yet, so they will see it when they do.`)
    } else if (info?.kind === 'broadcast') {
      setNotice(`✓ Broadcast sent${info.count ? ` to ${info.count} parent${info.count === 1 ? '' : 's'}` : ''}.`)
    }
    setTab(info?.kind === 'broadcast' ? 'announcements' : 'messages')
    loadAll()
  }

  // looking at the Notifications tab counts as seeing them: the badge clears and stays cleared after a refresh
  useEffect(() => {
    if (tab !== 'notifications' || loading || unreadCount === 0) return
    const t = setTimeout(() => { markAllRead().then(() => setUnreadCount(0)).catch(() => {}) }, 1200)
    return () => clearTimeout(t)
  }, [tab, loading, unreadCount])

  const openNotification = n => { if (n.link) navigate(n.link) }

  const chips = [['All', 'All'], ['App', '📱 Parent app'], ['WhatsApp', '💬 WhatsApp'], ['SMS', '✉️ SMS'], ['Email', '📧 Email']]
  const val = v => (v === null || v === undefined ? '—' : v)

  return (
    <Layout>
      <div className="page">
        <div className="page-head">
          <div>
            <h1 className="font-serif text-2xl lg:text-3xl font-bold text-ink">Communication</h1>
            <p className="text-gray-400 text-sm mt-1">Messages and announcements to parents, in the parent app</p>
          </div>
          <div className="actions">
            <button onClick={() => setShowAnnModal(true)} className="btn-ghost">📢 Broadcast</button>
            <button onClick={() => setShowMsgModal(true)} className="btn-primary">+ Send message</button>
          </div>
        </div>

        {notice && (
          <div className="bg-green-50 text-green-700 text-sm rounded-xl px-4 py-3 mb-4 flex items-start justify-between gap-3">
            <span>{notice}</span>
            <button onClick={() => setNotice('')} className="text-green-700/60 hover:text-green-800" aria-label="Dismiss">✕</button>
          </div>
        )}
        {error && (
          <div className="bg-red-50 text-red-600 text-sm rounded-xl px-4 py-3 mb-4 flex items-center justify-between gap-3">
            <span>{error}</span>
            <button onClick={() => { setLoading(true); loadAll() }} className="text-xs underline whitespace-nowrap">Try again</button>
          </div>
        )}

        <div className="grid grid-cols-4 gap-4 mb-3 g-4">
          {[
            { label: 'Sent today',     value: val(stats?.sent_today),         accent: true },
            { label: 'Total messages', value: val(stats?.total_messages) },
            { label: 'Broadcasts',     value: val(stats?.announcements_sent) },
            { label: 'Failed',         value: val(stats?.failed),             red: (stats?.failed || 0) > 0 },
          ].map(s => (
            <div key={s.label} className="stat-card">
              <p className="label">{s.label}</p>
              <p className={`font-serif text-3xl font-bold mt-1 ${s.accent ? 'text-brand-600' : s.red ? 'text-red-500' : 'text-ink'}`}>{s.value}</p>
            </div>
          ))}
        </div>
        {stats?.parents_total != null && (
          <p className="text-xs text-gray-500 mb-8">
            📱 <strong>{stats.parents_on_app}</strong> of <strong>{stats.parents_total}</strong> parents have the app on their phone
            {stats.parents_total > stats.parents_on_app && ' — the others will see messages when they next log in.'}
          </p>
        )}
        {stats?.parents_total == null && <div className="mb-8" />}

        <div className="tabs-strip mb-6">
          {[
            { key: 'messages',      label: 'Messages' },
            { key: 'announcements', label: 'Announcements' },
            { key: 'notifications', label: unreadCount > 0 ? `Notifications (${unreadCount})` : 'Notifications' },
          ].map(t => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`text-sm px-4 py-2 rounded-md transition-colors font-medium ${tab === t.key ? 'bg-ink text-white' : 'text-gray-500 hover:bg-cream'}`}>
              {t.label}
            </button>
          ))}
        </div>

        {loading && <div className="card text-center text-sm text-gray-400" style={{ padding: 40 }}>Loading…</div>}

        {/* ── MESSAGES ── */}
        {!loading && tab === 'messages' && (
          <>
            <div className="flex gap-3 mb-4" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
              {chips.map(([c, label]) => (
                <button key={c} onClick={() => setChannelFilter(c)}
                  className={`text-xs px-4 py-2 rounded-lg border transition-all ${channelFilter === c ? 'bg-ink text-white border-ink' : 'border-gray-200 text-gray-500 hover:bg-cream'}`}>{label}</button>
              ))}
              <input className="input" style={{ maxWidth: 240, marginLeft: 'auto' }} placeholder="Search name, phone or text…" value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            {messages.length === 0 ? (
              <Empty icon="✉️" title={query || channelFilter !== 'All' ? 'No messages match this filter' : 'No messages sent yet'}
                hint={query || channelFilter !== 'All' ? 'Clear the search or choose “All”.' : 'Use “Send message” to write to a parent.'} />
            ) : (
              <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
                {messages.map((m, i) => (
                  <div key={m.id} onClick={() => setExpanded(expanded === m.id ? null : m.id)}
                    className={`flex items-start gap-4 px-5 py-4 cursor-pointer ${i < messages.length - 1 ? 'border-b border-gray-50' : ''} hover:bg-paper transition-colors`}>
                    <div className="w-10 h-10 rounded-full bg-cream flex items-center justify-center text-sm font-bold text-gray-600 flex-shrink-0">{m.recipient_name?.[0] || '?'}</div>
                    <div className="flex-1" style={{ minWidth: 0 }}>
                      <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                        <span className="text-sm font-medium text-ink">{m.recipient_name || 'Parent'}</span>
                        {m.student_name && <><span className="text-xs text-gray-400">·</span><span className="text-xs text-gray-400">{m.student_name}{m.student_class ? ` (${m.student_class})` : ''}</span></>}
                        <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded">{CHANNEL_ICON[m.channel]} {channelName(m.channel)}</span>
                      </div>
                      <p className={`text-sm text-gray-600 leading-relaxed ${expanded === m.id ? 'whitespace-pre-wrap' : 'truncate'}`}>{m.body}</p>
                      {expanded === m.id && <p className="text-xs text-gray-400 mt-2">Sent by {m.sent_by_name || 'Admin'}{m.recipient_phone ? ` · ${m.recipient_phone}` : ''}</p>}
                    </div>
                    <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                      <span className="text-xs text-gray-400">{timeAgo(m.sent_at)}</span>
                      <div className="flex items-center gap-1.5" title={STATUS_HINT[m.status] || ''}>
                        <div className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT[m.status] || 'bg-gray-300'}`} />
                        <span className="text-xs text-gray-400">{m.status}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="flex items-center justify-between mt-3">
              <span className="text-xs text-gray-400">Showing {messages.length} of {msgTotal}</span>
              {messages.length < msgTotal && <button onClick={loadMoreMessages} disabled={moreBusy} className="btn-ghost disabled:opacity-60">{moreBusy ? 'Loading…' : 'Load more'}</button>}
            </div>
          </>
        )}

        {/* ── ANNOUNCEMENTS ── */}
        {!loading && tab === 'announcements' && (
          announcements.length === 0 ? (
            <Empty icon="📢" title="No announcements yet" hint="Use “Broadcast” to notify all parents or one grade." />
          ) : (
            <div className="flex flex-col gap-4">
              {announcements.map(a => (
                <div key={a.id} className="card">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1" style={{ minWidth: 0 }}>
                      <div className="flex items-center gap-2 mb-2 flex-wrap">
                        <span className="text-sm font-semibold text-ink">{a.title}</span>
                        <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded">{CHANNEL_ICON[a.channel]} {channelName(a.channel)}</span>
                        <span className={`text-xs px-2 py-0.5 rounded ${a.audience === 'All' ? 'bg-blue-50 text-blue-600' : 'bg-amber-50 text-amber-700'}`}>
                          {a.audience === 'All' ? 'All parents' : (/^\d+$/.test(a.audience_filter || '') ? `Grade ${a.audience_filter}` : a.audience_filter)}
                        </span>
                      </div>
                      <p className="text-sm text-gray-600 leading-relaxed mb-3 whitespace-pre-wrap">{a.body}</p>
                      <div className="flex items-center gap-4 text-xs text-gray-400 flex-wrap">
                        <span>👤 {a.recipient_count} parent{a.recipient_count === 1 ? '' : 's'}</span>
                        <span>🕐 {timeAgo(a.sent_at)}</span>
                        <span>By {a.sent_by_name || 'Admin'}</span>
                      </div>
                    </div>
                    <span className={`text-xs font-medium px-2.5 py-1 rounded-full flex-shrink-0 ${a.status === 'Sent' ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>{a.status}</span>
                  </div>
                </div>
              ))}
              {announcements.length < annTotal && (
                <div className="text-center"><button onClick={loadMoreAnnouncements} disabled={moreBusy} className="btn-ghost disabled:opacity-60">{moreBusy ? 'Loading…' : 'Load more'}</button></div>
              )}
            </div>
          )
        )}

        {/* ── NOTIFICATIONS ── */}
        {!loading && tab === 'notifications' && (
          notifications.length === 0 ? (
            <Empty icon="🔔" title="Nothing new" hint="New leads, admissions, fee payments and absences appear here." />
          ) : (
            <>
              {unreadCount > 0 && (
                <div className="flex justify-end mb-4">
                  <button onClick={handleMarkAllRead} className="text-xs text-brand-600 hover:underline">Mark all as read</button>
                </div>
              )}
              <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
                {notifications.map((n, i) => {
                  const style = NOTIF_ICON[n.type] || NOTIF_ICON.system
                  const read = !!n.is_read
                  return (
                    <div key={n.id} onClick={() => openNotification(n)}
                      className={`flex items-start gap-4 px-5 py-4 ${n.link ? 'cursor-pointer' : ''} ${i < notifications.length - 1 ? 'border-b border-gray-50' : ''} ${!read ? 'bg-brand-50/30' : ''} hover:bg-paper transition-colors`}>
                      <div className={`w-9 h-9 rounded-full ${style.bg} flex items-center justify-center text-sm flex-shrink-0`}><span className={style.text}>{style.symbol}</span></div>
                      <div className="flex-1" style={{ minWidth: 0 }}>
                        <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                          <span className={`text-sm font-medium ${!read ? 'text-ink' : 'text-gray-600'}`}>{n.title}</span>
                          {!read && <div className="w-1.5 h-1.5 rounded-full bg-brand-500" />}
                        </div>
                        <p className="text-xs text-gray-500">{n.body}</p>
                      </div>
                      <span className="text-xs text-gray-400 flex-shrink-0">{timeAgo(n.created_at)}</span>
                    </div>
                  )
                })}
              </div>
            </>
          )
        )}
      </div>

      {showMsgModal && <SendMessageModal onClose={() => setShowMsgModal(false)} onSent={handleSent} />}
      {showAnnModal && <AnnouncementModal onClose={() => setShowAnnModal(false)} onSent={handleSent} />}
    </Layout>
  )
}