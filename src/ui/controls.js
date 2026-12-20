// Interface controls: pill switch, slider, glass button, glow selector, scrubber.
// Each returns { el, set(value) }; user input calls onChange(value).

function el(html) {
  const d = document.createElement('div')
  d.innerHTML = html.trim()
  return d.firstChild
}

// pill switch with a label; the knob slides over and the track lights up
export function switcher({ label, value, onChange }) {
  const e = el(`<div class="ctl switch"><span class="lbl"></span><span class="track"><span class="knob"></span></span></div>`)
  e.querySelector('.lbl').textContent = label
  let v = value
  const set = (x) => { v = !!x; e.classList.toggle('on', v) }
  e.onclick = () => { set(!v); onChange(v) }
  set(v)
  return { el: e, set }
}

// horizontal slider (0..1): hairline track, glowing thumb; double-click resets, wheel nudges
export function slider({ label, value, onChange, def = value, fmt = (v) => `${Math.round(v * 100)}` }) {
  const e = el(`<div class="ctl slider"><span class="lbl"></span><span class="rail"><span class="fill"></span><span class="thumb"></span></span><span class="val"></span></div>`)
  e.querySelector('.lbl').textContent = label
  const rail = e.querySelector('.rail'), fill = e.querySelector('.fill'), thumb = e.querySelector('.thumb'), val = e.querySelector('.val')
  let v = value
  const set = (x) => {
    v = Math.max(0, Math.min(1, x))
    fill.style.width = thumb.style.left = `${v * 100}%`
    val.textContent = v < 0.02 ? 'off' : fmt(v)
    e.classList.toggle('off', v < 0.02)
  }
  const commit = (x) => { const o = v; set(x); if (v !== o) onChange(v) }
  const fromX = (cx) => { const r = rail.getBoundingClientRect(); return (cx - r.left) / r.width }
  rail.addEventListener('pointerdown', (ev) => {
    rail.setPointerCapture(ev.pointerId)
    const off = Math.abs(fromX(ev.clientX) - v) < 0.06 ? v - fromX(ev.clientX) : 0 // grab the thumb where it is
    const move = (m) => commit(fromX(m.clientX) + off)
    move(ev)
    const up = () => { rail.removeEventListener('pointermove', move); rail.removeEventListener('pointerup', up) }
    rail.addEventListener('pointermove', move)
    rail.addEventListener('pointerup', up)
  })
  e.addEventListener('dblclick', () => commit(def))
  e.addEventListener('wheel', (ev) => { ev.preventDefault(); commit(v - Math.sign(ev.deltaY) * 0.04) }, { passive: false })
  set(v)
  return { el: e, set }
}

// glass pill button; set(true) lights it
export function button({ label, onPress, cls = '' }) {
  const e = el(`<button class="ctl btn ${cls}"><i></i><span></span></button>`)
  e.querySelector('span').textContent = label
  e.onclick = () => onPress()
  return { el: e, set: (on) => e.classList.toggle('lit', !!on) }
}

// glow selector: items (icons or text); the chosen one glows and a soft halo glides over to it, the rest stay
// dim. set(null) = nothing chosen. slide: touching and sliding along changes it too.
// Items may be placed freely by CSS (the halo follows each item's box).
export function selector({ items, value, onChange, slide = false, cls = '' }) {
  const e = el(`<div class="selector ${cls}"><div class="sel-hl"></div>${items.map((it, i) => `<div class="sel-item" data-i="${i}">${it.html}</div>`).join('')}</div>`)
  const hl = e.querySelector('.sel-hl'), cells = [...e.querySelectorAll('.sel-item')]
  cells.forEach((c, i) => items[i].title && (c.title = items[i].title))
  let v = value
  const set = (i) => {
    v = i
    e.classList.toggle('none', i === null || i === undefined)
    e.dataset.v = i ?? ''
    cells.forEach((x, j) => x.classList.toggle('on', j === i))
    const c = cells[i]
    if (c) Object.assign(hl.style, { left: `${c.offsetLeft}px`, top: `${c.offsetTop}px`, width: `${c.offsetWidth}px`, height: `${c.offsetHeight}px` })
  }
  const at = (x) => { for (const c of cells) { const r = c.getBoundingClientRect(); if (x >= r.left && x < r.right) return +c.dataset.i } return null }
  e.addEventListener('pointerdown', (ev) => {
    const first = at(ev.clientX)
    if (first !== null) { set(first); onChange(first) }
    if (!slide) return
    e.setPointerCapture(ev.pointerId)
    const move = (m) => { const i = at(m.clientX); if (i !== null && i !== v) { set(i); onChange(i) } }
    const up = () => { e.removeEventListener('pointermove', move); e.removeEventListener('pointerup', up) }
    e.addEventListener('pointermove', move)
    e.addEventListener('pointerup', up)
  })
  requestAnimationFrame(() => set(v))
  return { el: e, set }
}

// scrubber: drag the tape sideways; onScrub(dPx) per move, text() sets the readout. wheel: scrolling scrubs too
export function scrubber({ onScrub, onEnd, label = '', wheel = false, cls = '' }) {
  const e = el(`<div class="scrubber ${cls}"><div class="tape"></div><div class="mid"></div><div class="txt"><b></b></div></div>`)
  const b = e.querySelector('b')
  const text = (t) => (b.textContent = t || label)
  let off = 0
  const slide = (d) => { off += d; e.style.setProperty('--off', `${off}px`); if (d) onScrub(d) }
  e.addEventListener('pointerdown', (ev) => {
    e.setPointerCapture(ev.pointerId)
    let x = ev.clientX
    e.classList.add('active')
    const move = (m) => { const d = m.clientX - x; x = m.clientX; slide(d) }
    const up = () => { e.removeEventListener('pointermove', move); e.removeEventListener('pointerup', up); e.classList.remove('active'); onEnd?.() }
    e.addEventListener('pointermove', move)
    e.addEventListener('pointerup', up)
  })
  if (wheel) e.addEventListener('wheel', (ev) => { ev.preventDefault(); slide(-Math.sign(ev.deltaY || ev.deltaX) * 8); onEnd?.() }, { passive: false })
  text()
  return { el: e, text }
}
