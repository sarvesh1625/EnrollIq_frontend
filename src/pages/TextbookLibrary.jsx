import { useState, useEffect, useCallback, useRef } from 'react'
import api from '../api/axios'

/* ═══════════════════════════════════════════════════════════════
   Textbook library — upload a book once, the server reads it,
   you check the chapters, then build papers from chosen chapters.
   Used by AIExamTools.jsx (Generate paper → "Manage books").
   ═══════════════════════════════════════════════════════════════ */

export const bookApi = {
  list:    (params) => api.get('/textbooks', { params }),
  get:     (id) => api.get(`/textbooks/${id}`),
  upload:  (fd, onProgress) => api.post('/textbooks', fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 600000, onUploadProgress: onProgress }),
  start:   (id) => api.post(`/textbooks/${id}/start`),
  detect:  (id) => api.post(`/textbooks/${id}/detect-chapters`, {}, { timeout: 120000 }),
  saveChapters: (id, chapters) => api.put(`/textbooks/${id}/chapters`, { chapters }),
  page:    (id, n) => api.get(`/textbooks/${id}/pages/${n}`),
  remove:  (id) => api.delete(`/textbooks/${id}`),
}

const BUSY = ['Analyzing', 'Queued', 'Processing']
const errMsg = (e, fallback) => e?.response?.data?.message || fallback

function StateBadge({ b }) {
  if (b.state === 'Done') return <span className="badge badge-green">Ready</span>
  if (b.state === 'Failed') return <span className="badge badge-red">Problem</span>
  if (b.state === 'NeedsConfirm') return <span className="badge badge-amber">Waiting for you</span>
  return <span className="badge badge-blue">Reading…</span>
}

/* ─── one book: progress, chapters, page check ─── */
function BookDetail({ bookId, onChanged, showToast }) {
  const [book, setBook] = useState(null)
  const [chapters, setChapters] = useState([])
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [pageNo, setPageNo] = useState('')
  const [pageText, setPageText] = useState(null)

  const load = useCallback(async () => {
    try {
      const r = await bookApi.get(bookId)
      setBook(r.data)
      setChapters(prev => (dirty ? prev : (r.data.chapters || []).map(c => ({ title: c.title, start_page: c.start_page, end_page: c.end_page }))))
    } catch (e) { setErr(errMsg(e, 'Could not load this book.')) }
  }, [bookId, dirty])

  useEffect(() => { load() }, [bookId])   // eslint-disable-line
  useEffect(() => {
    if (!book || !BUSY.includes(book.state)) return
    const t = setInterval(load, 4000)
    return () => clearInterval(t)
  }, [book?.state, load])                 // eslint-disable-line

  if (!book) return <p className="text-xs text-gray-400" style={{ padding: 12 }}>{err || 'Loading…'}</p>

  const run = async (key, fn, okMsg) => {
    setBusy(key); setErr('')
    try { await fn(); if (okMsg) showToast(okMsg) } catch (e) { setErr(errMsg(e, 'Something went wrong.')) } finally { setBusy('') }
  }

  const start = () => run('start', async () => { const r = await bookApi.start(book.id); setBook(b => ({ ...b, ...r.data })); onChanged() })
  const detect = () => {
    if (chapters.length && !window.confirm('Replace the current chapter list with the AI suggestion?')) return
    run('detect', async () => {
      const r = await bookApi.detect(book.id)
      setChapters(r.data.chapters.map(c => ({ title: c.title, start_page: c.start_page, end_page: c.end_page })))
      setDirty(false); onChanged()
    }, 'Chapters found — please check them')
  }
  const save = () => run('save', async () => { await bookApi.saveChapters(book.id, chapters); setDirty(false); onChanged() }, 'Chapters saved ✓')
  const look = () => run('page', async () => {
    const n = parseInt(pageNo, 10)
    if (!(n >= 1 && n <= book.page_count)) throw { response: { data: { message: `Enter a page from 1 to ${book.page_count}` } } }
    const r = await bookApi.page(book.id, n); setPageText(r.data)
  })
  const edit = (i, f, v) => { setChapters(c => c.map((x, k) => k === i ? { ...x, [f]: v } : x)); setDirty(true) }
  const addRow = () => {
    const last = chapters[chapters.length - 1]
    const s = last ? Math.min(book.page_count, Number(last.end_page) + 1) : 1
    setChapters(c => [...c, { title: '', start_page: s, end_page: s }]); setDirty(true)
  }

  const pct = book.page_count ? Math.round((book.pages_done / book.page_count) * 100) : 0

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '4px 2px' }}>
      {err && <div className="badge badge-red" style={{ padding: '8px 12px', borderRadius: 8 }}>{err}</div>}

      {book.state === 'Analyzing' && <p className="text-sm text-gray-500">Checking the PDF… this takes a few seconds.</p>}

      {book.state === 'NeedsConfirm' && (
        <div style={{ border: '1px solid var(--c-border)', borderRadius: 10, padding: 12 }}>
          <p className="text-sm font-medium text-ink">{book.page_count} pages in this book</p>
          <p className="text-xs text-gray-500" style={{ margin: '4px 0 10px' }}>
            {book.text_pages > 0 && <>{book.text_pages} pages are read for free. </>}
            {book.vision_pages} pages need the AI to read them (scanned, or an old font). This uses {book.vision_pages} pages of your monthly allowance and takes a few minutes.
          </p>
          <button className="btn-primary" disabled={busy === 'start'} onClick={start}>
            {busy === 'start' ? 'Starting…' : `Read ${book.vision_pages} pages with AI`}
          </button>
        </div>
      )}

      {(book.state === 'Queued' || book.state === 'Processing') && (
        <div>
          <p className="text-sm text-ink">{book.state === 'Queued' ? 'Waiting in line…' : 'Reading the book…'} {book.pages_done} of {book.page_count} pages</p>
          <div style={{ height: 8, borderRadius: 6, background: 'var(--c-border)', overflow: 'hidden', marginTop: 6 }}>
            <div style={{ width: pct + '%', height: '100%', background: 'var(--c-primary, #4f46e5)', transition: 'width .4s' }} />
          </div>
          <p className="text-xs text-gray-400 mt-1">You can close this window — reading continues on the server.</p>
        </div>
      )}

      {book.state === 'Failed' && (
        <div style={{ border: '1px solid #fecaca', borderRadius: 10, padding: 12 }}>
          <p className="text-sm text-ink">Reading stopped: {book.error || 'unknown problem'}</p>
          <p className="text-xs text-gray-400" style={{ margin: '4px 0 8px' }}>Pages already read are kept, so retrying continues where it stopped.</p>
          <button className="btn-primary" disabled={busy === 'start'} onClick={start}>Try again</button>
        </div>
      )}

      {/* chapters + page check only make sense once pages exist */}
      {(book.state === 'Done' || book.pages_done > 0) && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <p className="text-sm font-medium text-ink">Chapters</p>
            <button className="btn-ghost" style={{ fontSize: 12.5 }} disabled={book.state !== 'Done' || busy === 'detect'} onClick={detect}>
              {busy === 'detect' ? 'Finding…' : '✨ Find chapters with AI'}
            </button>
          </div>
          <p className="text-xs text-gray-400" style={{ marginTop: -6 }}>
            Page numbers are the PDF's own page numbers (page 1 = first page of the file), not the numbers printed in the book.
          </p>

          {chapters.length === 0 && <p className="text-xs text-gray-400">No chapters yet. Use “Find chapters with AI”, or add them by hand.</p>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
            {chapters.map((c, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 70px 70px 28px', gap: 6, alignItems: 'center' }}>
                <input className="input" value={c.title} placeholder="Chapter name" onChange={e => edit(i, 'title', e.target.value)} />
                <input className="input" type="number" min="1" max={book.page_count} value={c.start_page} onChange={e => edit(i, 'start_page', e.target.value)} title="From page" />
                <input className="input" type="number" min="1" max={book.page_count} value={c.end_page} onChange={e => edit(i, 'end_page', e.target.value)} title="To page" />
                <button className="btn-ghost" style={{ padding: 0 }} title="Remove" onClick={() => { setChapters(x => x.filter((_, k) => k !== i)); setDirty(true) }}>×</button>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn-ghost" style={{ fontSize: 12.5 }} onClick={addRow}>+ Add chapter</button>
            <button className="btn-primary" style={{ fontSize: 12.5 }} disabled={!dirty || busy === 'save'} onClick={save}>{busy === 'save' ? 'Saving…' : 'Save chapters'}</button>
          </div>

          <div style={{ borderTop: '1px solid var(--c-border)', paddingTop: 10 }}>
            <p className="text-sm font-medium text-ink">Check a page</p>
            <p className="text-xs text-gray-400" style={{ margin: '2px 0 6px' }}>Look at what the server read from a page, to be sure the text is right before you make papers.</p>
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="input" type="number" min="1" max={book.page_count} placeholder="Page no." value={pageNo} style={{ maxWidth: 110 }}
                onChange={e => setPageNo(e.target.value)} onKeyDown={e => e.key === 'Enter' && look()} />
              <button className="btn-ghost" onClick={look} disabled={busy === 'page'}>Show</button>
            </div>
            {pageText && (
              <pre style={{ marginTop: 8, maxHeight: 220, overflow: 'auto', whiteSpace: 'pre-wrap', fontSize: 13, lineHeight: 1.6, border: '1px solid var(--c-border)', borderRadius: 8, padding: 10 }}>
                {pageText.content || '(this page has no text)'}
              </pre>
            )}
          </div>
        </>
      )}
    </div>
  )
}

/* ─── the library window ─── */
export function TextbookLibraryModal({ defaultClass, subjects = [], onClose, onChanged, showToast }) {
  const [books, setBooks] = useState([])
  const [usage, setUsage] = useState(null)
  const [open, setOpen] = useState(null)        // book id being viewed
  const [adding, setAdding] = useState(false)
  const [classes, setClasses] = useState([])
  const [form, setForm] = useState({ title: '', class_name: defaultClass && defaultClass !== 'All' ? defaultClass : '', subject_id: '' })
  const [file, setFile] = useState(null)
  const [progress, setProgress] = useState(null)
  const [err, setErr] = useState('')
  const [loaded, setLoaded] = useState(false)
  const fileRef = useRef(null)

  const load = useCallback(async () => {
    try { const r = await bookApi.list(); setBooks(r.data.books || []); setUsage(r.data.usage || null) } catch (e) { setErr(errMsg(e, 'Could not load the library.')) }
    setLoaded(true)
  }, [])
  useEffect(() => { load(); api.get('/exams/classes').then(r => setClasses(Array.isArray(r.data) ? r.data : [])).catch(() => {}) }, [load])
  useEffect(() => {
    if (!books.some(b => BUSY.includes(b.state))) return
    const t = setInterval(load, 5000)
    return () => clearInterval(t)
  }, [books, load])

  const changed = () => { load(); onChanged && onChanged() }

  const upload = async () => {
    if (!file) { setErr('Choose a PDF file.'); return }
    if (!form.class_name.trim()) { setErr('Choose the class.'); return }
    setErr(''); setProgress(0)
    try {
      const fd = new FormData()
      fd.append('pdf', file)
      fd.append('title', form.title)
      fd.append('class_name', form.class_name)
      if (form.subject_id) fd.append('subject_id', form.subject_id)
      const r = await bookApi.upload(fd, ev => ev.total && setProgress(Math.round((ev.loaded / ev.total) * 100)))
      setAdding(false); setFile(null); setForm(f => ({ ...f, title: '' })); setOpen(r.data.id); changed()
    } catch (e) { setErr(errMsg(e, 'Upload failed. Check your connection and try again.')) }
    finally { setProgress(null) }
  }

  const remove = async (b) => {
    if (!window.confirm(`Remove “${b.title}” from your library? Chapters you set up for it are deleted too. Papers already made are not affected.`)) return
    try { await bookApi.remove(b.id); if (open === b.id) setOpen(null); changed(); showToast('Book removed') }
    catch (e) { setErr(errMsg(e, 'Could not remove the book.')) }
  }

  const grouped = books.reduce((m, b) => { (m[b.class_name] = m[b.class_name] || []).push(b); return m }, {})
  const classOptions = Array.from(new Set([...(form.class_name ? [form.class_name] : []), ...classes]))

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" style={{ maxWidth: 720 }} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <span className="modal-title">📚 Textbook library</span>
            {usage && <p className="text-xs text-gray-400 mt-0.5">AI-read pages this month: {usage.used} of {usage.limit}</p>}
          </div>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: '75vh', overflowY: 'auto' }}>
          {err && <div className="badge badge-red" style={{ padding: '8px 12px', borderRadius: 8 }}>{err}</div>}

          {!adding ? (
            <button className="btn-primary" onClick={() => { setAdding(true); setErr('') }}>+ Add a book (PDF)</button>
          ) : (
            <div style={{ border: '1px solid var(--c-border)', borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label className="block border-2 border-dashed rounded-lg p-3 text-center cursor-pointer" style={{ borderColor: 'var(--c-border-2)', fontSize: 12.5 }}>
                <input ref={fileRef} type="file" accept="application/pdf" className="hidden"
                  onChange={e => { const f = e.target.files[0]; setFile(f || null); if (f && !form.title) setForm(p => ({ ...p, title: f.name.replace(/\.pdf$/i, '') })) }} />
                {file ? `📄 ${file.name} (${(file.size / 1048576).toFixed(1)} MB)` : '📄 Choose the book PDF'}
              </label>
              <div>
                <label className="label">Book name</label>
                <input className="input" value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} placeholder="e.g. Telugu 2nd class textbook" />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }} className="g-2">
                <div>
                  <label className="label">Class *</label>
                  <select className="input" value={form.class_name} onChange={e => setForm(p => ({ ...p, class_name: e.target.value }))}>
                    <option value="">Select…</option>
                    {classOptions.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Subject (optional)</label>
                  <select className="input" value={form.subject_id} onChange={e => setForm(p => ({ ...p, subject_id: e.target.value }))}>
                    <option value="">Any subject</option>
                    {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
              </div>
              {progress !== null && <p className="text-xs text-gray-500">Uploading… {progress}%{progress === 100 ? ' — checking the file' : ''}</p>}
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn-primary" style={{ flex: 1 }} onClick={upload} disabled={progress !== null}>{progress !== null ? 'Uploading…' : 'Upload'}</button>
                <button className="btn-ghost" onClick={() => { setAdding(false); setFile(null) }} disabled={progress !== null}>Cancel</button>
              </div>
            </div>
          )}

          {loaded && books.length === 0 && !adding && <p className="text-sm text-gray-400" style={{ textAlign: 'center', padding: 16 }}>No books yet. Add your first textbook above.</p>}

          {Object.keys(grouped).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map(cls => (
            <div key={cls}>
              <p className="text-xs font-medium text-gray-500" style={{ margin: '4px 0 6px' }}>{cls}</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {grouped[cls].map(b => (
                  <div key={b.id} style={{ border: '1px solid var(--c-border)', borderRadius: 10, padding: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }} onClick={() => setOpen(open === b.id ? null : b.id)}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p className="text-sm font-medium text-ink" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.title}</p>
                        <p className="text-xs text-gray-400">
                          {b.subject_name || 'Any subject'}{b.page_count ? ` · ${b.page_count} pages` : ''} · {b.chapter_count} chapters
                          {BUSY.includes(b.state) && b.page_count ? ` · ${b.pages_done}/${b.page_count} read` : ''}
                        </p>
                      </div>
                      <StateBadge b={b} />
                      <button className="btn-ghost" style={{ padding: '2px 8px' }} title="Remove" onClick={e => { e.stopPropagation(); remove(b) }}>🗑</button>
                    </div>
                    {open === b.id && <div style={{ marginTop: 10, borderTop: '1px solid var(--c-border)', paddingTop: 10 }}><BookDetail bookId={b.id} onChanged={changed} showToast={showToast} /></div>}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/* ─── chapter picker used inside "Generate paper" ─── */
export function ChapterPicker({ examClass, subjectId, selected, setSelected, refreshKey, onManage }) {
  const [books, setBooks] = useState([])
  const [bookId, setBookId] = useState('')
  const [chapters, setChapters] = useState([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    bookApi.list(examClass && examClass !== 'All' ? { class_name: examClass } : {})
      .then(r => setBooks((r.data.books || []).filter(b => b.ready && b.chapter_count > 0 && (!b.subject_id || !subjectId || String(b.subject_id) === String(subjectId)))))
      .catch(() => setBooks([]))
  }, [examClass, subjectId, refreshKey])

  useEffect(() => {
    if (!bookId) { setChapters([]); return }
    setLoading(true)
    bookApi.get(bookId).then(r => setChapters(r.data.chapters || [])).catch(() => setChapters([])).finally(() => setLoading(false))
  }, [bookId])

  const toggle = (c) => setSelected(sel => sel.some(x => x.id === c.id) ? sel.filter(x => x.id !== c.id) : [...sel, { id: c.id, title: c.title, book: books.find(b => String(b.id) === String(bookId))?.title }])
  const allOn = chapters.length > 0 && chapters.every(c => selected.some(x => x.id === c.id))
  const toggleAll = () => setSelected(sel => allOn
    ? sel.filter(x => !chapters.some(c => c.id === x.id))
    : [...sel, ...chapters.filter(c => !sel.some(x => x.id === c.id)).map(c => ({ id: c.id, title: c.title, book: books.find(b => String(b.id) === String(bookId))?.title }))])

  return (
    <div style={{ border: '1px solid var(--c-border)', borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <select className="input" style={{ flex: 1 }} value={bookId} onChange={e => setBookId(e.target.value)}>
          <option value="">{books.length ? 'Choose a book…' : 'No ready books for this class yet'}</option>
          {books.map(b => <option key={b.id} value={b.id}>{b.title}</option>)}
        </select>
        <button className="btn-ghost" style={{ fontSize: 12.5, whiteSpace: 'nowrap' }} onClick={onManage}>📚 Manage books</button>
      </div>

      {bookId && (loading ? <p className="text-xs text-gray-400">Loading chapters…</p> : (
        <div style={{ maxHeight: 170, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label className="text-xs text-gray-500" style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
            <input type="checkbox" checked={allOn} onChange={toggleAll} /> Select all chapters
          </label>
          {chapters.map(c => (
            <label key={c.id} className="text-sm text-ink" style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
              <input type="checkbox" checked={selected.some(x => x.id === c.id)} onChange={() => toggle(c)} />
              <span style={{ flex: 1 }}>{c.chapter_no}. {c.title}</span>
              <span className="text-xs text-gray-400">p.{c.start_page}–{c.end_page}</span>
            </label>
          ))}
        </div>
      ))}

      {selected.length > 0 && (
        <p className="text-xs text-gray-500">
          {selected.length} chapter{selected.length > 1 ? 's' : ''} selected{selected.length > 6 ? '' : ': ' + selected.map(s => s.title).join(', ')}.
          {' '}Questions will be written from these chapters only.
        </p>
      )}
    </div>
  )
}