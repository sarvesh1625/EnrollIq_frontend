// Short alarm tone for a new SOS (browser may block it until the page has been clicked once — then it simply stays silent).
export function beep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return
    const ctx = new Ctx()
    ;[0, 0.35, 0.7].forEach((t) => {
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.type = 'square'; o.frequency.value = 880; g.gain.value = 0.08
      o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.25)
    })
    setTimeout(() => ctx.close && ctx.close(), 1500)
  } catch { /* ignore */ }
}