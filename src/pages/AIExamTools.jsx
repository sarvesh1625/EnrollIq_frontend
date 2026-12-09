import { useState, useEffect } from 'react'

function safeBreakdown(v) {
  if (Array.isArray(v)) return v
  try { return JSON.parse(v || '[]') } catch { return [] }
}
import api from '../api/axios'
import { TextbookLibraryModal, ChapterPicker } from './TextbookLibrary'

/* ═══════════════════════════════════════════════════════════════
   AI Exam Tools — plugs into Exams.jsx
   Three pieces:
     1. <GeneratePaperModal>   — AI question paper generation
     2. <AnswerSheetUpload>    — OCR + AI grading of answer sheets
     3. <InsightsPanel>        — AI insights on a student's report card

   Usage inside Exams.jsx:
     import { GeneratePaperModal, AnswerSheetUpload, InsightsPanel } from './AIExamTools'
   ═══════════════════════════════════════════════════════════════ */

const aiApi = {
  extractTopics:     (formData) => api.post('/ai-exams/extract-topics', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  generatePaper:     (d)      => api.post('/ai-exams/papers', d),
  listPapers:        (examId) => api.get(`/ai-exams/papers/${examId}`),
  getPaperQuestions: (id)     => api.get(`/ai-exams/papers/${id}/questions`),
  approvePaper:      (id)     => api.put(`/ai-exams/papers/${id}/approve`),
  uploadAnswerSheet: (formData) => api.post('/ai-exams/answer-sheets', formData, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 300000 }),
  listAnswerSheets:  (examId) => api.get(`/ai-exams/answer-sheets/${examId}`),
  approveSheet:      (id, marks_override) => api.post(`/ai-exams/answer-sheets/${id}/approve`, marks_override == null ? {} : { marks_override }),
  allowRetake:       (id) => api.delete(`/ai-exams/answer-sheets/${id}`),
  updateQuestion:    (id, d) => api.put(`/ai-exams/questions/${id}`, d),
  deleteQuestion:    (id) => api.delete(`/ai-exams/questions/${id}`),
  getInsights:       (studentId, examId, refresh) => api.get(`/ai-exams/insights/${studentId}/${examId}`, { params: refresh ? { refresh: true } : {} }),
}

// Scale question marks so they add up to exactly `total` (used for papers whose marks do not match).
function fitMarks(marks, total) {
  const m = marks.map(x => (Number(x) > 0 ? Math.round(Number(x)) || 1 : 1))
  const sum = m.reduce((a, b) => a + b, 0)
  total = Math.round(Number(total))
  if (!(total > 0) || sum === total || total < m.length) return m
  const raw = m.map(x => (x * total) / sum)
  const out = raw.map(x => Math.max(1, Math.floor(x)))
  let diff = total - out.reduce((a, b) => a + b, 0)
  const byFraction = raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]).map(p => p[1])
  const byValue = out.map((x, i) => [x, i]).sort((a, b) => b[0] - a[0]).map(p => p[1])
  for (let k = 0; diff !== 0 && k < 5000; k++) {
    if (diff > 0) { out[byFraction[k % byFraction.length]]++; diff-- }
    else { const i = byValue[k % byValue.length]; if (out[i] > 1) { out[i]--; diff++ } }
  }
  return out
}

/* ─── Helpers: multi-page upload + printable question paper ─── */
export const MAX_PAGES = 20

// Shrink a phone photo (long side 1800px, JPEG) so 15-20 pages upload quickly and fit the AI's size limit.
// If the browser can't decode the file, the original is sent unchanged.
export async function compressImage(file) {
  try {
    if (!file.type || !file.type.startsWith('image/')) return file
    const url = URL.createObjectURL(file)
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; setTimeout(() => rej(new Error('slow')), 8000); i.src = url })
    const scale = Math.min(1, 1800 / Math.max(img.width, img.height))
    if (scale === 1 && file.size < 900000 && file.type === 'image/jpeg') { URL.revokeObjectURL(url); return file }
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale)
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
    let blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82))
    URL.revokeObjectURL(url)
    if (!blob) return file
    return new File([blob], (file.name || 'page').replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch { return file }
}

const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]))

const IMG_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/api\/?$/, '')
const imgUrl = (u) => !u ? u : (u.startsWith('http') ? u : `${IMG_BASE}${u}`)
const fmtYmd = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : '' }

// how many writing lines a question gets: MCQs get one "Answer" line, others by marks
function answerLines(q) {
  if (/mcq/i.test(String(q.question_type || ''))) return 0
  const m = Number(q.marks) || 1
  return m <= 1 ? 1 : m <= 2 ? 2 : m <= 4 ? 3 : m <= 6 ? 5 : m <= 8 ? 7 : 9
}

// Clean A4 question paper with the school's details at the top.
// space=true leaves writing lines under each question so children answer on the paper; withAnswers=true is the teacher's answer key.
export function buildPaperHtml({ exam, paper, questions, withAnswers, space = true }) {
  const total = questions.reduce((s, q) => s + Number(q.marks || 0), 0) || paper.total_marks || 0
  const color = /^#[0-9a-f]{3,8}$/i.test(exam.school_brand_color || '') ? exam.school_brand_color : '#111'
  const title = `${exam.name || 'Exam'} — ${paper.subject_name || 'Question Paper'}`
  const qHtml = questions.map((q, i) => {
    const opts = Array.isArray(q.options) && q.options.length
      ? `<ol class="opts">${q.options.map(o => `<li>${escHtml(String(o).replace(/^\s*\(?[A-Da-d][\).:\-]\s*/, ''))}</li>`).join('')}</ol>` : ''
    const ans = withAnswers && q.correct_answer ? `<div class="ans"><b>Answer:</b> ${escHtml(q.correct_answer)}</div>` : ''
    let room = ''
    if (space && !withAnswers) {
      const n = answerLines(q)
      room = n === 0 ? `<div class="pick">Answer: <span></span></div>` : `<div class="lines">${'<i></i>'.repeat(n)}</div>`
    }
    return `<div class="q"><div class="qrow"><span class="qn">${i + 1}.</span><span class="qt">${escHtml(q.question_text)}</span><span class="qm">[${escHtml(q.marks)}]</span></div>${opts}${ans}${room}</div>`
  }).join('')
  const logo = exam.school_logo ? `<img class="logo" src="${escHtml(imgUrl(exam.school_logo))}" alt="">` : ''
  const contact = [exam.school_address, exam.school_phone && 'Ph: ' + exam.school_phone, exam.school_email].filter(Boolean).join('  ·  ')
  const klass = exam.class_name && exam.class_name !== 'All' ? exam.class_name : ''
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escHtml(title + (withAnswers ? ' (Answer Key)' : ''))}</title>
<style>
  @page { size: A4; margin: 13mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', 'Noto Sans Telugu', Arial, sans-serif; color: #111; font-size: 13px; line-height: 1.5; margin: 0; }
  .head { display: flex; align-items: center; gap: 14px; border-bottom: 2.5px solid ${color}; padding-bottom: 8px; }
  .logo { height: 62px; max-width: 110px; object-fit: contain; }
  .school { flex: 1; text-align: center; }
  .school h1 { font-size: 22px; margin: 0; color: ${color}; letter-spacing: .3px; }
  .school .addr { font-size: 11px; color: #444; margin-top: 2px; }
  .spacer { width: 62px; }
  .exam { text-align: center; margin: 8px 0 2px; font-size: 16px; font-weight: 700; }
  .sub { text-align: center; color: #333; margin-bottom: 4px; }
  .tag { text-align: center; font-weight: 700; color: #b91c1c; margin: 2px 0 6px; letter-spacing: .5px; }
  .meta { display: flex; justify-content: space-between; border-top: 1.5px solid #111; border-bottom: 1.5px solid #111; padding: 6px 0; margin: 8px 0 10px; font-weight: 600; }
  .stu { display: flex; gap: 20px; margin-bottom: 14px; }
  .stu span { flex: 1; border-bottom: 1px solid #555; padding-bottom: 2px; color: #555; }
  .q { margin-bottom: 12px; break-inside: avoid; }
  .qrow { display: flex; gap: 8px; align-items: flex-start; }
  .qn { font-weight: 700; min-width: 22px; }
  .qt { flex: 1; white-space: pre-wrap; }
  .qm { font-weight: 600; white-space: nowrap; }
  .opts { list-style: upper-alpha; margin: 4px 0 0 34px; padding-left: 16px; }
  .opts li { margin: 1px 0; }
  .ans { margin: 6px 0 0 30px; padding: 5px 8px; background: #ecfdf5; border-left: 3px solid #059669; white-space: pre-wrap; }
  .lines { margin: 4px 0 0 30px; }
  .lines i { display: block; height: 9mm; border-bottom: 1px solid #9ca3af; }
  .pick { margin: 8px 0 0 30px; display: flex; align-items: flex-end; gap: 6px; color: #444; }
  .pick span { display: inline-block; width: 90px; border-bottom: 1px solid #555; height: 16px; }
</style></head><body>
<div class="head">${logo || '<div class="spacer"></div>'}<div class="school"><h1>${escHtml(exam.school_name || '')}</h1>${contact ? `<div class="addr">${escHtml(contact)}</div>` : ''}</div>${logo ? '<div class="spacer"></div>' : '<div class="spacer"></div>'}</div>
<div class="exam">${escHtml(exam.name || 'Exam')}</div>
<div class="sub">${escHtml(paper.subject_name || '')}${klass ? ' · ' + escHtml(klass) : ''}${exam.start_ymd ? ' · ' + escHtml(fmtYmd(exam.start_ymd)) : ''}</div>
${withAnswers ? '<div class="tag">ANSWER KEY — TEACHER COPY</div>' : ''}
<div class="meta"><span>Maximum marks: ${escHtml(total)}</span><span>Time: ______________</span></div>
${withAnswers ? '' : '<div class="stu"><span>Name:</span><span>Class / Section:</span><span>Roll no:</span><span>Date:</span></div>'}
${qHtml}
</body></html>`
}

// Opens the browser's print window for the paper. In it choose "Save as PDF" as the printer.
export function printPaper(args) {
  const iframe = document.createElement('iframe')
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;'
  document.body.appendChild(iframe)
  const doc = iframe.contentWindow.document
  doc.open(); doc.write(buildPaperHtml(args)); doc.close()
  // wait (at most 3 s) for the school logo so it is on the printed page
  const imgs = Array.from(doc.images || [])
  const loaded = Promise.all(imgs.map(im => im.complete ? null : new Promise(r => { im.onload = im.onerror = r })))
  Promise.race([loaded, new Promise(r => setTimeout(r, 3000))]).then(() => {
    setTimeout(() => {
      try { iframe.contentWindow.focus(); iframe.contentWindow.print() } catch {}
      setTimeout(() => iframe.remove(), 60000)
    }, 200)
  })
}

/* ─── 1. Generate question paper ─────────────────────────────── */
export function GeneratePaperModal({ exam, subjects, onClose, showToast }) {
  const [form, setForm] = useState({
    subject_id: subjects[0]?.id || '', topics: '', difficulty: 'Medium', total_marks: 100, question_mix: '',
  })
  const [loading, setLoading] = useState(false)
  const [questions, setQuestions] = useState(null)
  const [paperId, setPaperId] = useState(null)
  const [err, setErr] = useState('')
  const [extracting, setExtracting] = useState(false)
  const [pdfName, setPdfName] = useState('')
  const [source, setSource] = useState('topics')       // 'topics' (type / small PDF) or 'book' (chapters from the textbook library)
  const [chosen, setChosen] = useState([])             // chapters picked from the library
  const [showLib, setShowLib] = useState(false)
  const [libKey, setLibKey] = useState(0)
  const set = f => e => setForm(p => ({ ...p, [f]: e.target.value }))

  const handlePdf = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    setPdfName(file.name)
    setExtracting(true); setErr('')
    try {
      const formData = new FormData()
      formData.append('pdf', file)
      const res = await aiApi.extractTopics(formData)
      setForm(p => ({ ...p, topics: res.data.topics }))
    } catch (e2) {
      setErr(e2.response?.data?.message || 'Could not read this PDF. Try typing the topics instead.')
      setPdfName('')
    } finally { setExtracting(false) }
  }

  const generate = async () => {
    if (!form.subject_id) { setErr('Pick a subject.'); return }
    if (source === 'book' && !chosen.length) { setErr('Choose at least one chapter.'); return }
    if (source === 'topics' && !form.topics.trim()) { setErr('Enter the topics to cover.'); return }
    setLoading(true); setErr('')
    try {
      const body = { ...form, exam_id: exam.id, class_name: exam.class_name }
      if (source === 'book') body.chapter_ids = chosen.map(c => c.id)
      const res = await aiApi.generatePaper(body)
      setQuestions(res.data.questions)
      setPaperId(res.data.paper_id)
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not generate paper. Try again.')
    } finally { setLoading(false) }
  }

  const approve = async () => {
    try { await aiApi.approvePaper(paperId); showToast('Paper approved ✓'); onClose() }
    catch { setErr('Could not approve paper.') }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" style={{ maxWidth: 640 }} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <span className="modal-title">Generate question paper with AI</span>
            <p className="text-xs text-gray-400 mt-0.5">{exam.name} · {exam.class_name}</p>
          </div>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body" style={{ display:'flex', flexDirection:'column', gap:14 }}>
          {err && <div className="badge badge-red" style={{ padding:'8px 12px', borderRadius:8 }}>{err}</div>}

          {!questions ? (
            <>
              <div>
                <label className="label">Subject *</label>
                <select className="input" value={form.subject_id} onChange={set('subject_id')}>
                  {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div style={{ display:'flex', gap:8 }}>
                <button type="button" className={source==='topics'?'btn-primary':'btn-ghost'} style={{ flex:1, fontSize:13 }} onClick={() => setSource('topics')}>✍️ Type topics</button>
                <button type="button" className={source==='book'?'btn-primary':'btn-ghost'} style={{ flex:1, fontSize:13 }} onClick={() => setSource('book')}>📚 From a textbook</button>
              </div>

              {source === 'book' && (
                <div>
                  <label className="label">Chapters *</label>
                  <ChapterPicker examClass={exam.class_name} subjectId={form.subject_id} selected={chosen} setSelected={setChosen}
                    refreshKey={libKey} onManage={() => setShowLib(true)} />
                </div>
              )}

              {source === 'book' ? (
                <div>
                  <label className="label">Focus on (optional)</label>
                  <input className="input" value={form.topics} onChange={set('topics')}
                    placeholder="e.g. only the poem and the exercises — leave empty to cover the whole chapters" />
                </div>
              ) : (
              <div>
                <label className="label">Topics to cover *</label>
                <label className="block border-2 border-dashed rounded-lg p-3 text-center cursor-pointer mb-2"
                  style={{ borderColor:'var(--c-border-2)', fontSize:12.5 }}>
                  <input type="file" accept="application/pdf" className="hidden" onChange={handlePdf} />
                  {extracting ? 'Reading PDF…' : pdfName ? `📄 ${pdfName} — topics filled in below (edit freely)` : '📄 Or upload a lesson/topic PDF to auto-fill topics'}
                </label>
                <textarea className="input" rows={3} value={form.topics} onChange={set('topics')}
                  placeholder="e.g. Fractions, decimals, basic geometry — chapters 3-5" />
                <p className="text-xs text-gray-400 mt-1">PDF must contain real text (not a scanned image) — edit the extracted text if it needs trimming.</p>
              </div>
              )}
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }} className="g-2">
                <div>
                  <label className="label">Difficulty</label>
                  <select className="input" value={form.difficulty} onChange={set('difficulty')}>
                    <option>Easy</option><option>Medium</option><option>Hard</option>
                  </select>
                </div>
                <div>
                  <label className="label">Total marks</label>
                  <input className="input" type="number" value={form.total_marks} onChange={set('total_marks')} />
                </div>
              </div>
              <div>
                <label className="label">Question mix (optional)</label>
                <input className="input" value={form.question_mix} onChange={set('question_mix')}
                  placeholder="e.g. mostly MCQ with 2 long-answer questions" />
              </div>
              <button className="btn-primary" onClick={generate} disabled={loading}>
                {loading ? 'Generating…' : '✨ Generate paper'}
              </button>
            </>
          ) : (
            <>
              <div style={{ maxHeight: 380, overflowY:'auto', display:'flex', flexDirection:'column', gap:10 }}>
                {questions.map(q => (
                  <div key={q.question_number} style={{ border:'1px solid var(--c-border)', borderRadius:10, padding:12 }}>
                    <div style={{ display:'flex', justifyContent:'space-between', gap:8 }}>
                      <p className="text-sm font-medium text-ink">Q{q.question_number}. {q.question_text}</p>
                      <span className="badge badge-gray" style={{ flexShrink:0 }}>{q.marks} marks</span>
                    </div>
                    {Array.isArray(q.options) && q.options.length > 0 && (
                      <div style={{ marginTop:6, display:'flex', flexDirection:'column', gap:2 }}>
                        {q.options.map((o, i) => <p key={i} className="text-xs text-gray-500">{o}</p>)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div style={{ display:'flex', gap:10 }}>
                <button className="btn-primary" style={{ flex:1 }} onClick={approve}>Approve & save paper</button>
                <button className="btn-ghost" onClick={() => { setQuestions(null); setPaperId(null) }}>Regenerate</button>
              </div>
            </>
          )}
        </div>
      </div>
      {showLib && (
        <div onClick={e => e.stopPropagation()}>
          <TextbookLibraryModal defaultClass={exam.class_name} subjects={subjects} showToast={showToast}
            onClose={() => setShowLib(false)} onChanged={() => setLibKey(k => k + 1)} />
        </div>
      )}
    </div>
  )
}

/* ─── 2. Answer sheet upload + AI grading ────────────────────── */
export function AnswerSheetUpload({ exam, students, subjects, onClose, showToast }) {
  const [studentId, setStudentId] = useState(students[0]?.id || '')
  const [subjectId, setSubjectId] = useState(subjects[0]?.id || '')
  const [pages, setPages] = useState([])   // [{ id, file, preview }] in the order the student wrote them
  const [preparing, setPreparing] = useState(false)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)
  const [err, setErr] = useState('')
  const [submissions, setSubmissions] = useState([])
  const [viewing, setViewing] = useState(null)  // a submitted sheet being reviewed
  const [view, setView] = useState('submissions')  // 'submissions' | 'upload'
  const [papers, setPapers] = useState([])            // question papers of this exam
  const [paperId, setPaperId] = useState('')          // the paper the sheet is graded against

  const loadSubmissions = async () => {
    try { const res = await aiApi.listAnswerSheets(exam.id); setSubmissions(res.data || []) } catch {}
  }
  useEffect(() => { loadSubmissions() }, [])
  useEffect(() => { aiApi.listPapers(exam.id).then(r => setPapers(r.data || [])).catch(() => {}) }, [])   // eslint-disable-line

  // only APPROVED papers of the chosen subject can be used; the newest one is picked by default
  const subjectPapers = papers.filter(p => String(p.subject_id) === String(subjectId) && p.status === 'Approved')
  useEffect(() => { setPaperId(subjectPapers.length ? String(subjectPapers[0].id) : '') }, [subjectId, papers])   // eslint-disable-line

  const handleFiles = async (e) => {
    const picked = Array.from(e.target.files || [])
    e.target.value = ''                       // lets the same photo be chosen again
    if (!picked.length) return
    const room = MAX_PAGES - pages.length
    if (room <= 0) { setErr(`You can add up to ${MAX_PAGES} pages.`); return }
    setErr(picked.length > room ? `Only ${MAX_PAGES} pages are allowed — the first ${room} were added.` : '')
    setPreparing(true)
    try {
      const prepared = await Promise.all(picked.slice(0, room).map(compressImage))
      setPages(p => [...p, ...prepared.map((f, i) => ({ id: Date.now() + '-' + i + '-' + Math.random(), file: f, preview: URL.createObjectURL(f) }))])
      setResult(null)
    } finally { setPreparing(false) }
  }
  const movePage = (i, d) => setPages(p => { const n = [...p]; const j = i + d; if (j < 0 || j >= n.length) return p; [n[i], n[j]] = [n[j], n[i]]; return n })
  const removePage = (i) => setPages(p => p.filter((_, k) => k !== i))

  const grade = async () => {
    if (!pages.length || !studentId || !subjectId) { setErr('Pick a student, a subject, and add at least one page.'); return }
    setLoading(true); setErr('')
    try {
      const formData = new FormData()
      pages.forEach(p => formData.append('images', p.file))
      formData.append('exam_id', exam.id)
      formData.append('student_id', studentId)
      formData.append('subject_id', subjectId)
      if (paperId) formData.append('paper_id', paperId)
      const res = await aiApi.uploadAnswerSheet(formData)
      setResult(res.data)
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not grade this sheet.')
    } finally { setLoading(false) }
  }

  const [override, setOverride] = useState(null)
  const approve = async () => {
    try {
      await aiApi.approveSheet(result.id, override)
      showToast('Marks saved ✓')
      onClose()
    } catch (e) { setErr(e.response?.data?.message || 'Could not save marks.') }
  }

  const [viewOverride, setViewOverride] = useState(null)
  const approveViewed = async () => {
    try {
      await aiApi.approveSheet(viewing.id, viewOverride)
      showToast('Marks saved ✓')
      setViewing(null); loadSubmissions()
    } catch (e) { setErr(e.response?.data?.message || 'Could not save marks.') }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" style={{ maxWidth: 560 }} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <span className="modal-title">Upload answer sheet — AI grading</span>
            <p className="text-xs text-gray-400 mt-0.5">{exam.name}</p>
          </div>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body" style={{ display:'flex', flexDirection:'column', gap:14 }}>
          {err && <div className="badge badge-red" style={{ padding:'8px 12px', borderRadius:8 }}>{err}</div>}

          {/* tabs: submitted tests vs manual upload */}
          <div style={{ display:'flex', gap:8 }}>
            <button className={view==='submissions'?'btn-primary':'btn-ghost'} style={{ flex:1, fontSize:13 }}
              onClick={() => { setView('submissions'); setViewing(null) }}>📥 Submitted Tests ({submissions.length})</button>
            <button className={view==='upload'?'btn-primary':'btn-ghost'} style={{ flex:1, fontSize:13 }}
              onClick={() => setView('upload')}>⬆ Upload Manually</button>
          </div>

          {/* ── SUBMITTED TESTS LIST ── */}
          {view==='submissions' && !viewing && (
            submissions.length === 0
              ? <p className="text-sm text-gray-400" style={{ textAlign:'center', padding:20 }}>No student submissions yet.</p>
              : <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                  {submissions.map(s => (
                    <div key={s.id} onClick={() => { setViewing({ ...s, question_breakdown: safeBreakdown(s.question_breakdown) }); setViewOverride(null) }}
                      style={{ border:'1px solid var(--c-border)', borderRadius:10, padding:'10px 12px', cursor:'pointer', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                      <div>
                        <p className="text-sm font-medium text-ink">{s.student_name} <span className="text-xs text-gray-400">({s.roll_number})</span></p>
                        <p className="text-xs text-gray-500">{s.subject_name} · {s.image_path === 'typed' ? '⌨ Typed' : (/^\d+ pages$/.test(s.image_path || '') ? '📷 ' + s.image_path : '📷 Photo')}</p>
                      </div>
                      <div style={{ textAlign:'right' }}>
                        <p className="text-sm font-semibold text-ink">{s.final_marks != null ? s.final_marks : s.ai_marks}/{s.max_marks}</p>
                        <span className={'badge ' + (s.status==='Approved'?'badge-green':'badge-gray')} style={{ fontSize:10 }}>{s.status}</span>
                      </div>
                    </div>
                  ))}
                </div>
          )}

          {/* ── VIEW ONE SUBMISSION (student's answers) ── */}
          {view==='submissions' && viewing && (
            <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
              <button className="btn-ghost" style={{ alignSelf:'flex-start', fontSize:12 }} onClick={() => setViewing(null)}>← Back to list</button>
              <div>
                <p className="text-sm font-semibold text-ink">{viewing.student_name} · {viewing.subject_name}</p>
                <p className="text-xs text-gray-500">{viewing.ai_feedback}</p>
              </div>
              <div style={{ display:'flex', flexDirection:'column', gap:8, maxHeight:300, overflowY:'auto' }}>
                {(viewing.question_breakdown || []).map((q, i) => (
                  <div key={i} style={{ border:'1px solid var(--c-border)', borderRadius:8, padding:10 }}>
                    <div style={{ display:'flex', justifyContent:'space-between' }}>
                      <span className="text-xs font-semibold text-ink">Q{q.question_number}</span>
                      <span className="text-xs text-gray-500">{q.marks_awarded}/{q.max_marks}</span>
                    </div>
                    <p className="text-xs text-gray-600" style={{ marginTop:4 }}><b>Answer:</b> {q.extracted_answer || '—'}</p>
                    {q.reasoning && <p className="text-xs text-gray-400" style={{ marginTop:2 }}>{q.reasoning}</p>}
                  </div>
                ))}
              </div>
              {viewing.status !== 'Approved' && (
                <>
                  <div>
                    <label className="label">Adjust total marks (optional)</label>
                    <input className="input" type="number" placeholder={viewing.ai_marks}
                      onChange={e => setViewOverride(e.target.value === '' ? null : Number(e.target.value))} />
                  </div>
                  <button className="btn-primary" onClick={approveViewed}>Approve & save to marksheet</button>
                </>
              )}
              {viewing.status === 'Approved' && <p className="badge badge-green" style={{ alignSelf:'flex-start' }}>Already approved ✓</p>}
              {viewing.status !== 'Approved' && (
                <button className="btn-ghost" style={{ color:'#dc2626', alignSelf:'flex-start', fontSize:12 }}
                  onClick={async () => {
                    if (!confirm('Allow this student to retake the test? Their current submission will be removed.')) return
                    try { await aiApi.allowRetake(viewing.id); showToast('Retake allowed'); setViewing(null); loadSubmissions() }
                    catch (e) { setErr(e.response?.data?.message || 'Could not allow retake.') }
                  }}>↺ Allow retake (removes this submission)</button>
              )}
            </div>
          )}

          {/* ── MANUAL UPLOAD (existing) ── */}
          {view==='upload' && (
          <>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }} className="g-2">
            <div>
              <label className="label">Student</label>
              <select className="input" value={studentId} onChange={e => setStudentId(e.target.value)}>
                {students.map(s => <option key={s.id} value={s.id}>{s.name} ({s.roll_number})</option>)}
              </select>
            </div>
            <div>
              <label className="label">Subject</label>
              <select className="input" value={subjectId} onChange={e => setSubjectId(e.target.value)}>
                {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="label">Question paper to grade against</label>
            {subjectPapers.length > 0 ? (
              <select className="input" value={paperId} onChange={e => setPaperId(e.target.value)}>
                {subjectPapers.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.difficulty} · {p.total_marks} marks · {p.question_count} questions · {new Date(p.created_at).toLocaleDateString('en-GB')}
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-xs" style={{ color:'#b45309', background:'#fffbeb', border:'1px solid #fde68a', borderRadius:8, padding:'8px 10px' }}>
                No approved question paper for this subject. The AI will grade without an answer key, so marks are less reliable. Approve a paper first for better grading.
              </p>
            )}
          </div>

          {!result && (
            <>
              <label className="block border-2 border-dashed rounded-xl p-6 text-center cursor-pointer" style={{ borderColor:'var(--c-border-2)' }}>
                <input type="file" accept="image/*" multiple className="hidden" onChange={handleFiles} disabled={preparing || loading} />
                <span style={{ fontSize:30, display:'block', marginBottom:6 }}>📄</span>
                <p className="text-sm font-medium text-ink">
                  {preparing ? 'Preparing photos…' : pages.length ? `Add more pages (${pages.length}/${MAX_PAGES})` : 'Click to add photos of the answer sheet'}
                </p>
                <p className="text-xs text-gray-400" style={{ marginTop:4 }}>
                  Select all pages at once or add them in batches. Up to {MAX_PAGES} pages, in the order the student wrote them.
                </p>
              </label>

              {pages.length > 0 && (
                <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(96px, 1fr))', gap:10, maxHeight:260, overflowY:'auto' }}>
                  {pages.map((p, i) => (
                    <div key={p.id} data-testid="page-thumb" style={{ border:'1px solid var(--c-border)', borderRadius:8, padding:4, position:'relative' }}>
                      <img src={p.preview} alt={'Page ' + (i + 1)} style={{ width:'100%', height:84, objectFit:'cover', borderRadius:6 }} />
                      <p className="text-xs font-medium text-ink" style={{ textAlign:'center', marginTop:2 }}>Page {i + 1}</p>
                      <div style={{ display:'flex', justifyContent:'space-between' }}>
                        <button type="button" title="Move earlier" aria-label={'Move page ' + (i + 1) + ' earlier'} disabled={i === 0} onClick={() => movePage(i, -1)}
                          style={{ background:'none', border:'none', cursor:'pointer', opacity: i === 0 ? .3 : 1 }}>◀</button>
                        <button type="button" title="Remove" aria-label={'Remove page ' + (i + 1)} onClick={() => removePage(i)}
                          style={{ background:'none', border:'none', cursor:'pointer', color:'#dc2626' }}>🗑</button>
                        <button type="button" title="Move later" aria-label={'Move page ' + (i + 1) + ' later'} disabled={i === pages.length - 1} onClick={() => movePage(i, 1)}
                          style={{ background:'none', border:'none', cursor:'pointer', opacity: i === pages.length - 1 ? .3 : 1 }}>▶</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {pages.length > 0 && !result && (
            <button className="btn-primary" onClick={grade} disabled={loading || preparing}>
              {loading ? `Reading ${pages.length} page${pages.length > 1 ? 's' : ''} & grading… this can take 1–2 minutes`
                       : `✨ Grade ${pages.length} page${pages.length > 1 ? 's' : ''} with AI`}
            </button>
          )}

          {result && (
            <>
              <div style={{ background:'var(--c-brand-lt)', borderRadius:10, padding:14 }}>
                <p className="text-2xl font-bold text-ink">{result.ai_marks} / {result.max_marks}</p>
                <p className="text-xs text-gray-500 mt-1">{result.ai_feedback}</p>
              </div>
              <div style={{ maxHeight:240, overflowY:'auto', display:'flex', flexDirection:'column', gap:8 }}>
                {(result.question_breakdown || []).map(q => (
                  <div key={q.question_number} style={{ border:'1px solid var(--c-border)', borderRadius:8, padding:10 }}>
                    <div style={{ display:'flex', justifyContent:'space-between' }}>
                      <p className="text-xs font-medium text-ink">Q{q.question_number}</p>
                      <span className="text-xs text-gray-500">{q.marks_awarded}/{q.max_marks}</span>
                    </div>
                    <p className="text-xs text-gray-400 mt-1">{q.reasoning}</p>
                  </div>
                ))}
              </div>
              <div>
                <label className="label">Adjust total marks (optional)</label>
                <input className="input" type="number" placeholder={result.ai_marks}
                  onChange={e => setOverride(e.target.value === '' ? null : Number(e.target.value))} />
              </div>
              <button className="btn-primary" onClick={approve}>Approve & save to marksheet</button>
            </>
          )}
          </>
          )}
        </div>
      </div>
    </div>
  )
}

/* ─── 2c. View saved question papers ─────────────────────────── */
export function ViewPaperModal({ exam, onClose }) {
  const [papers, setPapers]     = useState([])
  const [selected, setSelected] = useState(null)
  const [questions, setQuestions] = useState([])
  const [loading, setLoading]   = useState(true)
  const [saving, setSaving]     = useState(false)
  const [target, setTarget]     = useState('')           // the total this paper should add up to

  const reload = () => aiApi.listPapers(exam.id).then(res => setPapers(res.data || [])).catch(() => {})
  useEffect(() => { reload().finally(() => setLoading(false)) }, [])   // eslint-disable-line

  const sumMarks = questions.reduce((s, q) => s + (Number(q.marks) || 0), 0)
  const saveAll = async () => {
    for (const q of questions) {
      if (q.id) await aiApi.updateQuestion(q.id, { question_text:q.question_text, marks:q.marks,
        options: Array.isArray(q.options)?q.options:null, correct_answer:q.correct_answer||null })
    }
  }

  const openPaper = async (p) => {
    setSelected(p); setTarget(String(p.total_marks || 100))
    try {
      const res = await aiApi.getPaperQuestions(p.id)
      setQuestions((res.data || []).map(q => ({ ...q, options: safeBreakdown(q.options) })))
    } catch { setQuestions([]) }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" style={{ maxWidth: 560 }} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <span className="modal-title">Question Papers</span>
            <p className="text-xs text-gray-400 mt-0.5">{exam.name}</p>
          </div>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body" style={{ display:'flex', flexDirection:'column', gap:12 }}>
          {loading ? <p className="text-sm text-gray-400" style={{ textAlign:'center', padding:20 }}>Loading…</p>
           : !selected ? (
            papers.length === 0
              ? <p className="text-sm text-gray-400" style={{ textAlign:'center', padding:20 }}>No papers generated yet for this exam.</p>
              : papers.map(p => (
                <div key={p.id} onClick={() => openPaper(p)}
                  style={{ border:'1px solid var(--c-border)', borderRadius:10, padding:'10px 12px', cursor:'pointer', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                  <div>
                    <p className="text-sm font-medium text-ink">{p.subject_name || 'Paper'} · {p.difficulty}</p>
                    <p className="text-xs text-gray-500">{p.total_marks} marks · {new Date(p.created_at).toLocaleDateString()}</p>
                  </div>
                  <span className={'badge ' + (p.status==='Approved'?'badge-green':'badge-gray')} style={{ fontSize:10 }}>{p.status}</span>
                </div>
              ))
          ) : (
            <>
              <button className="btn-ghost" style={{ alignSelf:'flex-start', fontSize:12 }} onClick={() => { setSelected(null); setQuestions([]) }}>← All papers</button>
              <div>
                <p className="text-sm font-semibold text-ink">{selected.subject_name} · {selected.difficulty} · {selected.total_marks} marks</p>
              </div>
              <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
                <button className="btn-ghost" style={{ fontSize:12 }} disabled={!questions.length}
                  onClick={() => printPaper({ exam, paper: selected, questions, withAnswers: false, space: true })}>⬇ Paper with answer space</button>
                <button className="btn-ghost" style={{ fontSize:12 }} disabled={!questions.length}
                  onClick={() => printPaper({ exam, paper: selected, questions, withAnswers: false, space: false })}>⬇ Compact (no space)</button>
                <button className="btn-ghost" style={{ fontSize:12 }} disabled={!questions.length}
                  onClick={() => printPaper({ exam, paper: selected, questions, withAnswers: true })}>⬇ PDF with answer key</button>
              </div>
              <p className="text-xs text-gray-400">In the window that opens, choose <b>Save as PDF</b> as the printer. Edit any question below, then Save changes.</p>
              <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', border:'1px solid var(--c-border)', borderRadius:8, padding:'8px 10px' }}>
                <span className="text-sm" style={{ fontWeight:600, color: Number(target) && sumMarks !== Number(target) ? '#b91c1c' : '#15803d' }}>Questions add up to {sumMarks} marks</span>
                <span className="text-xs text-gray-400">Total wanted:</span>
                <input type="number" className="input" style={{ width:72, fontSize:12, padding:'4px 8px' }} value={target} onChange={e => setTarget(e.target.value)} />
                <button className="btn-ghost" style={{ fontSize:12 }} disabled={!questions.length || !Number(target) || sumMarks === Number(target)}
                  onClick={() => { const f = fitMarks(questions.map(q => q.marks), target); setQuestions(qs => qs.map((q, i) => ({ ...q, marks: f[i] }))) }}>Adjust marks to {target || '…'}</button>
              </div>
              <div style={{ display:'flex', flexDirection:'column', gap:8, maxHeight:340, overflowY:'auto' }}>
                {questions.map((q, i) => (
                  <div key={q.id || i} style={{ border:'1px solid var(--c-border)', borderRadius:8, padding:10 }}>
                    <div style={{ display:'flex', gap:8, alignItems:'flex-start' }}>
                      <span className="text-sm text-ink" style={{ fontWeight:600, flexShrink:0 }}>Q{i+1}.</span>
                      <textarea className="input" style={{ fontSize:13, minHeight:40, flex:1, resize:'vertical' }}
                        value={q.question_text}
                        onChange={e => { const v=e.target.value; setQuestions(qs => qs.map(x => x.id===q.id ? {...x, question_text:v} : x)) }} />
                      <button title="Delete" onClick={async () => {
                          if (!confirm('Delete this question?')) return
                          if (q.id) { try { await aiApi.deleteQuestion(q.id) } catch { alert('Could not delete this question. Please try again.'); return } }
                          setQuestions(qs => qs.filter(x => x.id !== q.id))
                        }} style={{ background:'none', border:'none', color:'#dc2626', cursor:'pointer', fontSize:15, flexShrink:0 }}>🗑</button>
                    </div>
                    {q.options && Array.isArray(q.options) && (
                      <div style={{ marginTop:6, display:'flex', flexDirection:'column', gap:4 }}>
                        {q.options.map((o, j) => (
                          <input key={j} className="input" style={{ fontSize:12, padding:'4px 8px' }} value={o}
                            onChange={e => { const v=e.target.value; setQuestions(qs => qs.map(x => x.id===q.id ? {...x, options: x.options.map((oo,oi)=> oi===j?v:oo)} : x)) }} />
                        ))}
                      </div>
                    )}
                    <div style={{ marginTop:6, display:'flex', alignItems:'center', gap:6 }}>
                      <label className="text-xs text-gray-400">Marks:</label>
                      <input type="number" className="input" style={{ width:70, fontSize:12, padding:'4px 8px' }} value={q.marks}
                        onChange={e => { const v=e.target.value; setQuestions(qs => qs.map(x => x.id===q.id ? {...x, marks:v} : x)) }} />
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
                <button className="btn-ghost" style={{ flex:1 }} disabled={saving} onClick={async () => {
                  setSaving(true)
                  try { await saveAll(); await reload(); alert('Changes saved ✓') } catch { alert('Could not save some changes.') }
                  finally { setSaving(false) }
                }}>{saving ? 'Saving…' : 'Save changes'}</button>
                {selected.status !== 'Approved' && (
                  <button className="btn-primary" style={{ flex:1 }} disabled={saving || !questions.length} onClick={async () => {
                    if (Number(target) && sumMarks !== Number(target) && !confirm(`The questions add up to ${sumMarks} marks, not ${target}. Publish anyway?`)) return
                    setSaving(true)
                    try {
                      await saveAll(); await aiApi.approvePaper(selected.id); await reload()
                      setSelected(s => ({ ...s, status:'Approved', total_marks: sumMarks }))
                      alert('Paper published ✓ — it can now be used for grading.')
                    } catch { alert('Could not publish the paper. Please try again.') }
                    finally { setSaving(false) }
                  }}>✔ Approve & publish</button>
                )}
                {selected.status === 'Approved' && <span className="badge badge-green" style={{ alignSelf:'center' }}>Published</span>}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/* ─── 3. AI Insights panel (embed in report card view) ───────── */
export function InsightsPanel({ studentId, examId }) {
  const [insights, setInsights] = useState(null)
  const [loading, setLoading]   = useState(false)
  const [err, setErr]           = useState('')

  const load = async (refresh = false) => {
    setLoading(true); setErr('')
    try {
      const res = await aiApi.getInsights(studentId, examId, refresh)
      setInsights(res.data)
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not load insights.')
    } finally { setLoading(false) }
  }

  const ALERT_STYLE = {
    None:   { bg:'#f0fdf4', c:'#16a34a', label:'On track' },
    Watch:  { bg:'#fffbeb', c:'#d97706', label:'Needs attention' },
    Urgent: { bg:'#fef2f2', c:'#dc2626', label:'Urgent' },
  }

  if (!insights && !loading) {
    return (
      <div className="card" style={{ textAlign:'center', padding:24 }}>
        <p className="text-sm text-gray-500 mb-3">AI insights not generated yet for this report card.</p>
        <button className="btn-primary" onClick={() => load(false)}>✨ Generate AI insights</button>
        {err && <p className="text-xs" style={{ color:'#dc2626', marginTop:8 }}>{err}</p>}
      </div>
    )
  }

  if (loading) {
    return <div className="card" style={{ textAlign:'center', padding:24 }}><p className="text-sm text-gray-400">Analyzing…</p></div>
  }

  const alert = ALERT_STYLE[insights.alert_level] || ALERT_STYLE.None

  return (
    <div className="card" style={{ display:'flex', flexDirection:'column', gap:12 }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center' }}>
        <h3 className="font-semibold text-ink text-sm">✨ AI Insights</h3>
        <div style={{ display:'flex', alignItems:'center', gap:8 }}>
          <span className="badge" style={{ background:alert.bg, color:alert.c }}>{alert.label}</span>
          <button className="btn-ghost" style={{ fontSize:11, padding:'4px 8px' }} onClick={() => load(true)}>Refresh</button>
        </div>
      </div>
      <p className="text-sm text-gray-600">{insights.summary}</p>
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }} className="g-2">
        <div>
          <p className="text-xs font-medium text-gray-400 mb-1">Weak subjects</p>
          {insights.weak_subjects?.length
            ? insights.weak_subjects.map(s => <span key={s} className="badge badge-red" style={{ marginRight:4, marginBottom:4 }}>{s}</span>)
            : <p className="text-xs text-gray-400">None</p>}
        </div>
        <div>
          <p className="text-xs font-medium text-gray-400 mb-1">Strong subjects</p>
          {insights.strong_subjects?.length
            ? insights.strong_subjects.map(s => <span key={s} className="badge badge-green" style={{ marginRight:4, marginBottom:4 }}>{s}</span>)
            : <p className="text-xs text-gray-400">None</p>}
        </div>
      </div>
      <p className="text-xs text-gray-400">Trend: <strong>{insights.trend}</strong></p>
    </div>
  )
}