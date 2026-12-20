// Low-poly cockpit controls as small inline SVGs: flip switch, rotary knob / selector, keycap, fader, touch glass.
// Each returns { el, set(value) }; user input calls onChange(value).

const L = [-0.53, -0.85] // 2D light direction (top-left)
const rgb = (c, f) => `rgb(${c.map((x) => Math.round(Math.min(255, x * f))).join(',')})`
const pts = (a) => a.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
const ngon = (cx, cy, r, n, rot = 0) => Array.from({ length: n }, (_, i) => { const a = rot + (i / n) * Math.PI * 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] })
const METAL = [120, 128, 142], DARK = [38, 43, 52]

function el(html) {
  const d = document.createElement('div')
  d.innerHTML = html.trim()
  return d.firstChild
}

// faceted ring between two n-gons, each facet lit by its outward direction
function ring(cx, cy, r0, r1, n, base, rot = 0, amb = 0.55) {
  const A = ngon(cx, cy, r0, n, rot), B = ngon(cx, cy, r1, n, rot)
  let s = ''
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const a = rot + ((i + 0.5) / n) * Math.PI * 2
    const f = amb + (1 - amb) * Math.max(0, Math.cos(a) * L[0] + Math.sin(a) * L[1]) * 0.9 + 0.08
    s += `<polygon points="${pts([A[i], A[j], B[j], B[i]])}" fill="${rgb(base, f)}"/>`
  }
  return s
}

export function toggle({ label, value, onChange, on = 'ON', off = 'OFF' }) {
  const lever = (up) => {
    const tipY = up ? 12 : 60
    const t = 6, b = 9
    return `<polygon points="${pts([[24 - b / 2, 36], [24, 36], [24, tipY], [24 - t / 2, tipY]])}" fill="${rgb(METAL, 1.35)}"/>
      <polygon points="${pts([[24, 36], [24 + b / 2, 36], [24 + t / 2, tipY], [24, tipY]])}" fill="${rgb(METAL, 0.85)}"/>
      ${ring(24, tipY, 0, 5.5, 6, METAL, 0.3, 0.6)}`
  }
  const e = el(`<div class="ctl toggle"><svg viewBox="0 0 48 72" width="48" height="72">
      <polygon points="${pts([[8, 16], [14, 10], [34, 10], [40, 16], [40, 56], [34, 62], [14, 62], [8, 56]])}" fill="${rgb(DARK, 1.2)}"/>
      <polygon points="${pts([[8, 16], [14, 10], [34, 10], [40, 16]])}" fill="${rgb(DARK, 1.6)}"/>
      <polygon points="${pts([[8, 56], [14, 62], [34, 62], [40, 56]])}" fill="${rgb(DARK, 0.7)}"/>
      ${ring(24, 36, 6, 10, 8, METAL, Math.PI / 8)}
      <g class="lv-up">${lever(true)}</g><g class="lv-dn">${lever(false)}</g>
      <polygon class="led" points="${pts(ngon(24, 4, 3.4, 6, Math.PI / 6))}"/>
    </svg><div class="lbl"></div><div class="state"></div></div>`)
  e.querySelector('.lbl').textContent = label
  let v = value
  const set = (x) => { v = !!x; e.classList.toggle('on', v); e.querySelector('.state').textContent = v ? on : off }
  e.onclick = () => { set(!v); onChange(v) }
  set(v)
  return { el: e, set }
}

// rotary knob (continuous 0..1) or selector (steps: array of labels)
export function knob({ label, value, onChange, steps, def = value, size = 52 }) {
  const n = 12, cx = 30, cy = 30
  const a0 = -135, a1 = 135
  let ticks = ''
  const nt = steps ? steps.length : 11
  for (let i = 0; i < nt; i++) {
    const a = ((a0 + (i / (nt - 1)) * (a1 - a0) - 90) * Math.PI) / 180
    const r0 = steps ? 24 : 24.5, r1 = 28
    ticks += `<line x1="${cx + Math.cos(a) * r0}" y1="${cy + Math.sin(a) * r0}" x2="${cx + Math.cos(a) * r1}" y2="${cy + Math.sin(a) * r1}" class="tick ${i === 0 || i === nt - 1 ? 'end' : ''}"/>`
  }
  const e = el(`<div class="ctl knob${steps ? ' sel' : ''}"><svg viewBox="0 0 60 60" width="${size}" height="${size}">
      ${ticks}
      <polygon points="${pts(ngon(cx, cy, 21, n))}" fill="${rgb(DARK, 0.8)}"/>
      ${ring(cx, cy, 13, 19.5, n, [70, 78, 92])}
      <g class="cap"><polygon points="${pts(ngon(cx, cy, 13, n))}" fill="${rgb([70, 78, 92], 1.25)}"/>
      <polygon points="${pts([[cx - 2, cy - 2], [cx - 1.4, cy - 15], [cx + 1.4, cy - 15], [cx + 2, cy - 2]])}" class="ptr"/></g>
    </svg><div class="lbl"></div><div class="state"></div></div>`)
  e.querySelector('.lbl').textContent = label
  const cap = e.querySelector('.cap')
  let v = value
  const set = (x) => {
    v = steps ? Math.round(x) : Math.max(0, Math.min(1, x))
    const t = steps ? v / (steps.length - 1) : v
    cap.setAttribute('transform', `rotate(${a0 + t * (a1 - a0)} ${cx} ${cy})`)
    e.querySelector('.state').textContent = steps ? steps[v] : v < 0.02 ? 'OFF' : `${Math.round(v * 100)}`
    e.classList.toggle('off', !steps && v < 0.02)
  }
  const commit = (x) => { const old = v; set(x); if (v !== old) onChange(v) }
  if (steps) e.onclick = () => commit((v + 1) % steps.length)
  else {
    const svg = e.querySelector('svg')
    svg.addEventListener('pointerdown', (ev) => {
      svg.setPointerCapture(ev.pointerId)
      let y = ev.clientY
      const move = (m) => { commit(v + (y - m.clientY) * 0.006); y = m.clientY }
      const up = () => { svg.removeEventListener('pointermove', move); svg.removeEventListener('pointerup', up) }
      svg.addEventListener('pointermove', move)
      svg.addEventListener('pointerup', up)
    })
    svg.addEventListener('dblclick', () => commit(def))
  }
  e.addEventListener('wheel', (ev) => { ev.preventDefault(); commit(steps ? (v + (ev.deltaY < 0 ? 1 : steps.length - 1)) % steps.length : v - Math.sign(ev.deltaY) * 0.04) }, { passive: false })
  set(v)
  return { el: e, set }
}

// chunky keycap push button
export function key({ label, onPress, w = 62, h = 34, cls = '' }) {
  const i = 5
  const e = el(`<button class="ctl key ${cls}"><svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="none">
      <polygon points="${pts([[0, 3], [3, 0], [w - 3, 0], [w, 3], [w, h - 3], [w - 3, h], [3, h], [0, h - 3]])}" fill="${rgb(DARK, 0.6)}"/>
      <polygon points="${pts([[2, 2], [w - 2, 2], [w - i, i], [i, i]])}" fill="${rgb(METAL, 1.05)}"/>
      <polygon points="${pts([[2, 2], [i, i], [i, h - i], [2, h - 2]])}" fill="${rgb(METAL, 0.8)}"/>
      <polygon points="${pts([[w - 2, 2], [w - 2, h - 2], [w - i, h - i], [w - i, i]])}" fill="${rgb(METAL, 0.55)}"/>
      <polygon points="${pts([[2, h - 2], [w - 2, h - 2], [w - i, h - i], [i, h - i]])}" fill="${rgb(METAL, 0.4)}"/>
      <polygon class="face" points="${pts([[i, i], [w - i, i], [w - i, h - i], [i, h - i]])}"/>
      <rect class="ind" x="${i + 5}" y="${i + 1.5}" width="${w - 2 * i - 10}" height="2.6" rx="1.3"/>
    </svg><span></span></button>`)
  e.querySelector('span').textContent = label
  e.onclick = () => onPress()
  return { el: e, set: (on) => e.classList.toggle('lit', !!on) }
}

// vertical fader (0..1): slot, tick marks and a faceted cap
export function fader({ label, value, onChange, def = value }) {
  const H = 112, top = 10, bot = 102, cx = 22
  const yOf = (v) => bot - v * (bot - top)
  let ticks = ''
  for (let i = 0; i <= 10; i++) ticks += `<line x1="${i % 5 ? 33 : 31}" x2="38" y1="${yOf(i / 10)}" y2="${yOf(i / 10)}" class="tick"/>`
  const cw = 26, ch = 14
  const cap = `<polygon points="${pts([[-cw / 2, -ch / 2 + 3], [-cw / 2 + 3, -ch / 2], [cw / 2 - 3, -ch / 2], [cw / 2, -ch / 2 + 3]])}" fill="${rgb(METAL, 1.4)}"/>
    <polygon points="${pts([[-cw / 2, -ch / 2 + 3], [cw / 2, -ch / 2 + 3], [cw / 2, 0], [-cw / 2, 0]])}" fill="${rgb(METAL, 1.1)}"/>
    <polygon points="${pts([[-cw / 2, 0], [cw / 2, 0], [cw / 2 - 3, ch / 2], [-cw / 2 + 3, ch / 2]])}" fill="${rgb(METAL, 0.62)}"/>
    <rect x="${-cw / 2 + 3}" y="-0.8" width="${cw - 6}" height="1.6" class="capline"/>`
  const e = el(`<div class="ctl fader"><svg viewBox="0 0 44 ${H}" width="44" height="${H}">
      ${ticks}
      <rect x="${cx - 3}" y="${top - 4}" width="6" height="${bot - top + 8}" rx="3" fill="#07090c"/>
      <rect class="fill" x="${cx - 1.2}" width="2.4" rx="1.2"/>
      <g class="cap">${cap}</g>
    </svg><div class="lbl"></div><div class="state"></div></div>`)
  e.querySelector('.lbl').textContent = label
  const svg = e.querySelector('svg'), g = e.querySelector('.cap'), fill = e.querySelector('.fill')
  let v = value
  const set = (x) => {
    v = Math.max(0, Math.min(1, x))
    g.setAttribute('transform', `translate(${cx} ${yOf(v)})`)
    fill.setAttribute('y', yOf(v)); fill.setAttribute('height', bot - yOf(v))
    e.querySelector('.state').textContent = v < 0.02 ? 'OFF' : `${Math.round(v * 100)}`
    e.classList.toggle('off', v < 0.02)
  }
  const commit = (x) => { const o = v; set(x); if (v !== o) onChange(v) }
  const fromY = (cy) => { const r = svg.getBoundingClientRect(); return (bot - ((cy - r.top) / r.height) * H) / (bot - top) }
  svg.addEventListener('pointerdown', (ev) => {
    svg.setPointerCapture(ev.pointerId)
    // grab the cap where it is; clicking the slot jumps there
    const off = Math.abs(fromY(ev.clientY) - v) < 0.08 ? v - fromY(ev.clientY) : 0
    const move = (m) => commit(fromY(m.clientY) + off)
    move(ev)
    const up = () => { svg.removeEventListener('pointermove', move); svg.removeEventListener('pointerup', up) }
    svg.addEventListener('pointermove', move)
    svg.addEventListener('pointerup', up)
  })
  svg.addEventListener('dblclick', () => commit(def))
  e.addEventListener('wheel', (ev) => { ev.preventDefault(); commit(v - Math.sign(ev.deltaY) * 0.04) }, { passive: false })
  set(v)
  return { el: e, set }
}

// touch bar: a glass strip with markers; touching (or sliding along) one selects it and the glow glides over
export function touchbar({ labels, value, onChange }) {
  const e = el(`<div class="touchbar"><div class="tb-hl"></div>${labels.map((t, i) => `<div class="tb-cell" data-i="${i}"><i></i><span>${t}</span></div>`).join('')}</div>`)
  const hl = e.querySelector('.tb-hl'), cells = [...e.querySelectorAll('.tb-cell')]
  let v = value
  const set = (i) => {
    v = i
    const c = cells[i]
    hl.style.left = `${c.offsetLeft}px`
    hl.style.width = `${c.offsetWidth}px`
    cells.forEach((x, j) => x.classList.toggle('on', j === i))
    e.dataset.v = i
  }
  const at = (x) => { for (const c of cells) { const r = c.getBoundingClientRect(); if (x >= r.left && x < r.right) return +c.dataset.i } return null }
  e.addEventListener('pointerdown', (ev) => {
    e.setPointerCapture(ev.pointerId)
    const move = (m) => { const i = at(m.clientX); if (i !== null && i !== v) { set(i); onChange(i) } }
    move(ev)
    const up = () => { e.removeEventListener('pointermove', move); e.removeEventListener('pointerup', up) }
    e.addEventListener('pointermove', move)
    e.addEventListener('pointerup', up)
  })
  requestAnimationFrame(() => set(v))
  return { el: e, set }
}

// a single touch-glass button (toggle or momentary)
export function touchkey({ label, onPress, cls = '' }) {
  const e = el(`<div class="touchkey ${cls}"><span></span></div>`)
  e.querySelector('span').textContent = label
  e.addEventListener('pointerdown', () => { e.classList.add('flash'); setTimeout(() => e.classList.remove('flash'), 250); onPress() })
  return { el: e, set: (on) => e.classList.toggle('on', !!on) }
}

// scrubber: drag the tape (sideways, or up/down if vertical); onScrub(dPx) per move, text() sets the readout
export function scrubber({ onScrub, onEnd, label = '◀ DRAG TO SCRUB ▶', vertical = false, cls = '' }) {
  const e = el(`<div class="scrubber ${vertical ? 'vertical' : ''} ${cls}"><div class="tape"></div><div class="mid"></div><div class="txt"><b></b></div></div>`)
  const b = e.querySelector('b')
  const text = (t) => (b.textContent = t || label)
  let off = 0
  const pos = (m) => (vertical ? m.clientY : m.clientX)
  const slide = (d) => { off += d; e.style.setProperty('--off', `${off}px`); if (d) onScrub(d) }
  e.addEventListener('pointerdown', (ev) => {
    e.setPointerCapture(ev.pointerId)
    let x = pos(ev)
    e.classList.add('active')
    const move = (m) => { const d = pos(m) - x; x = pos(m); slide(d) }
    const up = () => { e.removeEventListener('pointermove', move); e.removeEventListener('pointerup', up); e.classList.remove('active'); onEnd?.() }
    e.addEventListener('pointermove', move)
    e.addEventListener('pointerup', up)
  })
  if (vertical) e.addEventListener('wheel', (ev) => { ev.preventDefault(); slide(-Math.sign(ev.deltaY) * 8); onEnd?.() }, { passive: false })
  text()
  return { el: e, text }
}
