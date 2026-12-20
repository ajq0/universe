// Interface: options bar (top) with the layer drawer, center-on horn (bottom left), time bar (bottom centre),
// info card with the pins drawer (bottom right), the find field, the crosshair, and the decluttered label layer.
import { EARTH_SOURCES, TILE_SOURCES, BASE_ATTRIB } from './data/sources.js'
import { pins, removePin, renamePin, onPinsChange } from './layers/pins.js'
import { BODY } from './data/bodies.js'
import { slider, selector, scrubber } from './ui/controls.js'
import { search } from './search.js'

const $ = (id) => document.getElementById(id)

export const SPEEDS = [
  [1, '1×'], [60, '1 min/s'], [3600, '1 h/s'], [86400, '1 day/s'], [604800, '1 week/s'],
  [2629800, '1 month/s'], [3155760, '1 yr/10 s'], [31557600, '1 yr/s'],
]

// slider position (0..1, 0.5 = normal) -> brightness multiplier (off, 1/8 .. 8)
const knobGain = (t) => (t < 0.02 ? 0 : 2 ** ((t - 0.5) * 6))
const gainText = (t) => { const g = knobGain(t); return g >= 1 ? `×${g < 9.5 ? g.toFixed(1).replace('.0', '') : Math.round(g)}` : `÷${(1 / g).toFixed(1).replace('.0', '')}` }
const LAYERS = [['stars', 'Stars'], ['sky', 'Sky'], ['milky', 'Milky Way'], ['galaxies', 'Galaxies'], ['web', 'Cosmic web'], ['orbits', 'Orbits'], ['labels', 'Labels']]

// center-on icons (40×40 viewBox, stroked in currentColor; drawn at any size)
const sunRays = Array.from({ length: 8 }, (_, k) => {
  const a = (k / 8) * Math.PI * 2 + 0.2, p = (r, da) => `${(20 + Math.cos(a + da) * r).toFixed(1)},${(20 + Math.sin(a + da) * r).toFixed(1)}`
  return `<polygon points="${p(11, -0.22)} ${p(16.5, 0)} ${p(11, 0.22)}" fill="currentColor"/>`
}).join('')
const spiral = (k) => Array.from({ length: 64 }, (_, i) => { const t = i * 0.2, r = 1 + t * 1.15; return `${(20 + Math.cos(t + k) * r).toFixed(1)},${(20 + Math.sin(t + k) * r * 0.6).toFixed(1)}` }).join(' ')
const ICON = (inner, sw = 1.6) => `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round">${inner}</svg>`
// [id, name, icon, size px, centre x px] - ordered by size, each sitting where the horn is tall enough for it
const DESTS = [
  ['moon', 'Luna', ICON('<path d="M23 8.5a12 12 0 1 0 9.5 17.5A10 10 0 0 1 23 8.5z" fill="currentColor" fill-opacity=".14"/>', 2), 24, 140],
  ['earth', 'Terra', ICON('<circle cx="20" cy="20" r="11.5" fill="currentColor" fill-opacity=".1"/><ellipse cx="20" cy="20" rx="5" ry="11.5"/><path d="M8.5 20h23"/>', 1.8), 34, 228],
  ['sun', 'Sol', ICON(`<circle cx="20" cy="20" r="7.5" fill="currentColor" fill-opacity=".2"/><g stroke="none">${sunRays}</g>`), 48, 318],
  ['galaxy', 'Via Lactea', ICON(`<g transform="rotate(-14 20 20)"><polyline points="${spiral(0)}"/><polyline points="${spiral(Math.PI)}" opacity=".55"/></g><circle cx="20" cy="20" r="2.2" fill="currentColor" stroke="none"/>`, 1.2), 74, 404],
]
// horn outline (484×140): thin at the screen edge, its top rising gently to a rounded crest that rolls back down
const HORN = { W: 484, H: 140, P: [[0, 104], [200, 103], [330, 72], [412, 42]] }
const hornTop = (x) => {
  const [P0, P1, P2, P3] = HORN.P, bz = (t, i) => (1 - t) ** 3 * P0[i] + 3 * (1 - t) ** 2 * t * P1[i] + 3 * (1 - t) * t * t * P2[i] + t ** 3 * P3[i]
  let lo = 0, hi = 1
  for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (bz(m, 0) < x) lo = m; else hi = m }
  return bz(lo, 1)
}

const INFO_W = 350
const PREFS_KEY = 'universe.cockpit'
const prefs = Object.assign({ cockpit: true, knobs: {}, layersOpen: false, pinsOpen: false, infoOpen: true }, JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'))
const savePrefs = () => localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))

// signed time span, compact: "+3 d 4 h"
function fmtSpan(sec) {
  const s = Math.abs(sec), sg = sec < 0 ? '−' : '+'
  if (s < 3600) return `${sg}${Math.round(s / 60)} min`
  if (s < 86400) return `${sg}${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`
  if (s < 86400 * 60) return `${sg}${Math.floor(s / 86400)} d ${Math.round((s % 86400) / 3600)} h`
  if (s < 86400 * 730) return `${sg}${Math.round(s / 86400)} days`
  return `${sg}${(s / 31557600).toFixed(1)} years`
}

export function createUI(app) {
  const S = app.settings
  S.gain = {}
  const body = document.body

  // ---- scale: everything shrinks together on small windows ----
  let uiScale = 1
  const layout = () => {
    const w = window.innerWidth, h = window.innerHeight
    uiScale = Math.min(1, w / 1400, h / 800)
    const st = document.documentElement.style
    st.setProperty('--ui', uiScale)
    st.setProperty('--tools-bottom', `${Math.round(66 * uiScale + 10)}px`)
    // time bar + roll bar: centred in the gap between the horn and the info card, as wide as fits
    const l = HORN.W * uiScale + 14, r = w - (14 + INFO_W) * uiScale - 14
    const tw = Math.min(620, (r - l) / uiScale), cx = (l + r) / 2
    for (const id of ['time', 'roll']) $(id).style.left = `${cx / uiScale}px`
    $('time').style.width = `${tw}px`
  }
  window.addEventListener('resize', layout)
  layout()

  const setCockpit = (on) => { prefs.cockpit = on; body.classList.toggle('no-cockpit', !on); savePrefs() }
  setCockpit(prefs.cockpit)
  $('cockpitSwitch').onclick = () => setCockpit(!prefs.cockpit)

  // ---- options bar (top) ----
  const seg = (items, value, onChange) => selector({ items: items.map((t) => ({ html: `<span>${t}</span>` })), value, onChange, cls: 'seg' })
  const opt = (name, ctl) => { const d = document.createElement('div'); d.className = 'opt'; d.innerHTML = `<span class="cap">${name}</span>`; d.append(ctl.el); return d }
  $('opts').append(
    opt('Scale', seg(['TRUE', 'BIG'], S.enlarge ? 1 : 0, (i) => (S.enlarge = i === 1))),
    opt('Earth', seg(EARTH_SOURCES.map((id) => id.toUpperCase()), EARTH_SOURCES.indexOf(S.earthSource), (i) => (S.earthSource = EARTH_SOURCES[i]))),
  )

  // ---- drawers: layer brightness (pulls down from the top bar), pins (pulls up from behind the info card).
  // Click the tab or drag it.
  const drawer = (holder, panel, tab, pref, dir) => { // dir: 1 = opens upwards, -1 = opens downwards
    const set = (open) => { prefs[pref] = open; panel.style.transform = ''; holder.classList.toggle('open', open); savePrefs() }
    tab.addEventListener('pointerdown', (ev) => {
      tab.setPointerCapture(ev.pointerId)
      const H = panel.offsetHeight, y0 = ev.clientY, base = prefs[pref] ? 0 : H
      let moved = 0, off = base
      panel.style.transition = 'none'
      const move = (m) => {
        const dy = (m.clientY - y0) / uiScale
        moved = Math.max(moved, Math.abs(dy))
        off = Math.max(0, Math.min(H, base + dy * dir))
        panel.style.transform = `translateY(${off * dir}px)`
      }
      const up = () => {
        tab.removeEventListener('pointermove', move); tab.removeEventListener('pointerup', up)
        panel.style.transition = ''
        set(moved < 4 ? !prefs[pref] : off < H / 2)
      }
      tab.addEventListener('pointermove', move)
      tab.addEventListener('pointerup', up)
    })
    set(prefs[pref])
    return set
  }
  for (const [id, name] of LAYERS) {
    const t = prefs.knobs[id] ?? 0.5
    S.gain[id] = knobGain(t)
    $('faders').append(slider({ label: name, value: t, def: 0.5, fmt: gainText, onChange: (v) => { S.gain[id] = knobGain(v); prefs.knobs[id] = v; savePrefs() } }).el)
  }
  // clouds: opacity rather than brightness (0.5 = normal, 1 = twice as dense)
  const cloudGain = (t) => (t < 0.02 ? 0 : t * 2)
  S.gain.clouds = cloudGain(prefs.knobs.clouds ?? 0.5)
  $('faders').append(slider({ label: 'Clouds', value: prefs.knobs.clouds ?? 0.5, def: 0.5, fmt: (v) => `${Math.round(v * 200)}%`, onChange: (v) => { S.gain.clouds = cloudGain(v); prefs.knobs.clouds = v; savePrefs() } }).el)

  // ---- info card: click its header to fold it down to one line ----
  const setInfo = (open) => { prefs.infoOpen = open; $('infoMfd').classList.toggle('collapsed', !open); savePrefs() }
  $('status').onclick = () => setInfo(!prefs.infoOpen)
  setInfo(prefs.infoOpen)
  drawer($('overhead'), $('layersPanel'), $('layersTab'), 'layersOpen', -1)
  const setPins = drawer($('infoMfd'), $('pinsPanel'), $('pinsTab'), 'pinsOpen', 1)

  // ---- center on: the horn ----
  const { W, H, P } = HORN
  const curve = `M${P[0]} C${P[1]} ${P[2]} ${P[3]} C446 29.6 476 46 481 90 L${W} ${H}`
  $('horn').querySelector('.bg').style.clipPath = `path('${curve} H0 Z')`
  $('hornEdge').setAttribute('d', curve)
  const dest = selector({ items: DESTS.map(([, title, html]) => ({ title, html })), value: 1, cls: 'horn', onChange: (i) => app.go(DESTS[i][0]) })
  dest.el.querySelectorAll('.sel-item').forEach((c, i) => {
    const [, , , size, x] = DESTS[i]
    const cy = (Math.max(hornTop(x - size * 0.35), hornTop(x)) + H) / 2 + 2
    Object.assign(c.style, { left: `${x - size / 2}px`, top: `${cy - size / 2}px`, width: `${size}px`, height: `${size}px` })
  })
  $('keys').append(dest.el)
  let lit = 'earth'
  const setActiveKey = (id) => { if (id === lit) return; lit = id; const i = DESTS.findIndex((d) => d[0] === id); dest.set(i < 0 ? null : i) }

  // ---- time: scrubber + speed ----
  let scrubbed = 0
  const scrub = scrubber({
    onScrub: (dx) => { const d = dx * app.scrubRate() * (1 + Math.abs(dx) * 0.15); app.time.jd += d / 86400; scrubbed += d; scrub.text(fmtSpan(scrubbed)) },
    onEnd: () => { scrubbed = 0; setTimeout(() => !scrubbed && scrub.text(), 900) },
  })
  $('scrub').append(scrub.el)
  const speed = selector({
    items: ['STOP', '1×', '1m', '1h', '1d', '1w', '1mo', '.1y', '1y'].map((t) => ({ html: `<span>${t}</span>` })),
    value: app.time.paused ? 0 : app.time.speedIdx + 1, slide: true, cls: 'speed',
    onChange: (i) => { app.time.paused = i === 0; if (i > 0) app.time.speedIdx = i - 1 },
  })
  $('timebar').append(speed.el)
  const refreshTime = () => speed.set(app.time.paused ? 0 : app.time.speedIdx + 1)

  // ---- pins: a carousel of cards, each with a satellite snapshot of the spot ----
  const setPinMode = (on) => {
    app.pinMode = on
    $('pinList').classList.toggle('pinning', on)
    $('view').classList.toggle('pinning', on)
    $('reticle').classList.toggle('pinning', on)
  }
  app.setPinMode = setPinMode
  app.openPins = () => setPins(true)
  const car = $('pinList')
  const DEG = 180 / Math.PI
  const fmtLL = (p) => `${Math.abs(p.lat * DEG).toFixed(1)}°${p.lat < 0 ? 'S' : 'N'} ${Math.abs(p.lon * DEG).toFixed(1)}°${p.lon < 0 ? 'W' : 'E'}`
  // thumbnail: a window into the body's equirectangular map centred on the pin
  const thumb = (el, p) => {
    const b = BODY[p.body]
    if (!b?.tex) return
    const w = el.offsetWidth || 150, h = el.offsetHeight || 86, span = p.body === 'earth' ? 36 : 70 // degrees of longitude shown
    const W = (w * 360) / span, H = W / 2
    Object.assign(el.style, {
      backgroundImage: `url(assets/tex/${b.tex}.jpg)`, backgroundSize: `${W}px ${H}px`,
      backgroundPosition: `${w / 2 - ((p.lon * DEG + 180) / 360) * W}px ${h / 2 - ((90 - p.lat * DEG) / 180) * H}px`,
    })
  }
  // coverflow: cards shrink, fade and turn away from the middle
  const flow = () => {
    const mid = car.scrollLeft + car.clientWidth / 2
    for (const c of car.children) {
      const d = (c.offsetLeft + c.offsetWidth / 2 - mid) / c.offsetWidth, a = Math.min(Math.abs(d), 2)
      c.style.transform = `perspective(600px) rotateY(${(-Math.max(-2, Math.min(2, d)) * 16).toFixed(1)}deg) scale(${(1 - a * 0.1).toFixed(3)})`
      c.style.opacity = (1 - a * 0.3).toFixed(2)
      c.classList.toggle('mid', a < 0.5)
    }
  }
  car.addEventListener('scroll', flow, { passive: true })
  car.addEventListener('wheel', (e) => { e.preventDefault(); car.scrollBy({ left: (e.deltaY || e.deltaX) * 1.2, behavior: 'smooth' }) }, { passive: false })
  // drag to scroll; a click without dragging acts on the card
  car.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return
    const x0 = e.clientX, s0 = car.scrollLeft
    let moved = false
    car.setPointerCapture(e.pointerId)
    car.style.scrollSnapType = 'none'
    const move = (m) => { if (Math.abs(m.clientX - x0) > 4) moved = true; car.scrollLeft = s0 - (m.clientX - x0) / uiScale }
    const up = (u) => {
      car.removeEventListener('pointermove', move); car.removeEventListener('pointerup', up)
      car.style.scrollSnapType = ''
      if (moved) return
      const c = document.elementsFromPoint(u.clientX, u.clientY).find((el) => el.parentNode === car)
      if (!c) return
      c.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
      if (c._pin) app.flyToPin(c._pin)
      else setPinMode(!app.pinMode)
    }
    car.addEventListener('pointermove', move)
    car.addEventListener('pointerup', up)
  })
  let lastCount = pins.length
  const renderPins = () => {
    car.innerHTML = ''
    const add = document.createElement('div')
    add.className = 'pcard add'
    add.innerHTML = '<div class="plus">+</div><div class="pc-nm">Drop pin</div><div class="pc-sub">then click a planet</div>'
    car.appendChild(add)
    for (const p of pins) {
      const c = document.createElement('div')
      c.className = 'pcard'
      c._pin = p
      c.innerHTML = `<div class="thumb"><i></i></div><div class="pc-nm"></div><div class="pc-sub"></div><div class="pc-act"><button title="Rename">✎</button><button title="Delete">×</button></div>`
      c.querySelector('.pc-nm').textContent = p.name
      c.querySelector('.pc-sub').textContent = `${BODY[p.body]?.name || p.body} · ${fmtLL(p)}`
      const [ren, del] = c.querySelectorAll('button')
      ren.onclick = (e) => { e.stopPropagation(); const n = prompt('Pin name', p.name); if (n) renamePin(p.id, n) }
      del.onclick = (e) => { e.stopPropagation(); removePin(p.id) }
      car.appendChild(c)
      requestAnimationFrame(() => thumb(c.querySelector('.thumb'), p))
    }
    // a new pin scrolls into the middle; otherwise start on the newest one
    requestAnimationFrame(() => {
      const target = pins.length > lastCount || !car.dataset.init ? car.lastElementChild : null
      lastCount = pins.length; car.dataset.init = 1
      if (target) car.scrollLeft = target.offsetLeft + target.offsetWidth / 2 - car.clientWidth / 2
      flow()
    })
  }
  onPinsChange(renderPins)
  renderPins()

  // ---- find (bottom left of the view) ----
  const input = $('findInput'), list = $('findList')
  let results = [], timer = 0
  const pick = (it) => { input.blur(); list.classList.remove('has'); app.goItem(it) }
  const runSearch = () => {
    results = search(input.value)
    list.innerHTML = ''
    list.classList.toggle('has', !!input.value.trim())
    if (input.value.trim() && !results.length) list.innerHTML = '<div class="dim">No match.</div>'
    results.forEach((it, i) => {
      const row = document.createElement('div')
      row.className = 'find-item' + (i === 0 ? ' first' : '')
      row.innerHTML = '<span class="nm"></span><span class="bd"></span>'
      row.querySelector('.nm').textContent = it.name
      row.querySelector('.bd').textContent = it.sub
      row.onpointerdown = (e) => { e.preventDefault(); pick(it) } // before the input loses focus
      list.appendChild(row)
    })
  }
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(runSearch, 90) })
  input.addEventListener('focus', () => { input.select(); if (input.value.trim()) runSearch() })
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { runSearch(); if (results[0]) pick(results[0]) }
    if (e.key === 'Escape') input.blur()
    e.stopPropagation()
  })
  window.addEventListener('keydown', (e) => {
    if ((e.key === '/' || (e.key === 'f' && (e.ctrlKey || e.metaKey))) && document.activeElement !== input) {
      e.preventDefault()
      input.focus()
    }
  })

  // ---- roll bar (above the dashboard) ----
  let rolled = 0
  const rollBar = scrubber({
    wheel: true, cls: 'roll', label: '‹  roll  ›',
    onScrub: (d) => { app.roll(-d * 0.008); rolled -= d * 0.008; rollBar.text(`${Math.round((rolled * 180) / Math.PI)}°`) },
    onEnd: () => { rolled = 0; setTimeout(() => !rolled && rollBar.text(), 900) },
  })
  $('roll').append(rollBar.el)

  // ---- credits dialog ----
  const credits = $('credits')
  $('creditsBody').innerHTML = [
    ...Object.values(TILE_SOURCES).map((t) => `<div><b>${t.name}</b> – ${t.attrib}</div>`),
    ...BASE_ATTRIB.map((a) => { const i = a.indexOf(':'); return `<div><b>${a.slice(0, i)}</b>${a.slice(i)}</div>` }),
    '<div><b>Code</b>: three.js (MIT) · Exo 2 typeface by Natanael Gama (SIL OFL)</div>',
  ].join('')
  $('creditsBtn').onclick = () => credits.classList.add('open')
  $('creditsClose').onclick = () => credits.classList.remove('open')
  credits.onclick = (e) => { if (e.target === credits) credits.classList.remove('open') }
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') credits.classList.remove('open') })

  // ---- crosshair ----
  const ret = $('reticle'), ring = $('ring')
  window.addEventListener('pointermove', (e) => {
    ret.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`
    const t = e.target
    body.classList.toggle('over-ui', !(t.id === 'view' || t.classList.contains('label') || t.id === 'labels'))
  })
  // ring: { x, y, r } in screen px, or null
  function setRing(r) {
    ring.classList.toggle('on', !!r)
    ret.classList.toggle('hit', !!r)
    if (r) {
      const R = Math.max(16, r.r * 1.3 + 12)
      ring.style.transform = `translate(${(r.x - R).toFixed(1)}px, ${(r.y - R).toFixed(1)}px)`
      ring.style.width = ring.style.height = `${(2 * R).toFixed(1)}px`
    }
  }

  // ---- labels ----
  const layer = $('labels')
  const pool = []
  function drawLabels(cands, w, h) {
    let used = 0
    const G = S.gain.labels
    layer.style.opacity = Math.min(1, G)
    const max = G <= 0 ? 0 : G < 1 ? 40 : Math.min(250, 70 * G)
    cands.sort((a, b) => b.prio - a.prio)
    const boxes = []
    for (const c of cands) {
      if (used >= max) break
      const bw = c.text.length * 6.2 + 6, bh = 14
      const x = c.x - bw / 2, y = c.y
      if (x < 0 || y < 0 || x + bw > w || y + bh > h) continue
      if (boxes.some((b) => x < b[0] + b[2] && x + bw > b[0] && y < b[1] + b[3] && y + bh > b[1])) continue
      boxes.push([x, y, bw, bh])
      let el = pool[used]
      if (!el) {
        el = document.createElement('div')
        el.className = 'label'
        el.addEventListener('click', () => { if (el._target) app.centerOn(el._target) })
        el.addEventListener('pointerenter', () => (app.hoverLabel = el))
        el.addEventListener('pointerleave', () => { if (app.hoverLabel === el) app.hoverLabel = null })
        layer.appendChild(el)
        pool[used] = el
      }
      if (el._text !== c.text) { el.textContent = c.text; el._text = c.text }
      el.className = `label ${c.cls || ''}`
      el._target = c.target
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
      el.style.display = ''
      used++
    }
    for (let i = used; i < pool.length; i++) { pool[i].style.display = 'none'; if (app.hoverLabel === pool[i]) app.hoverLabel = null }
  }

  function hud(info) {
    $('focus').textContent = info.focus
    $('alt').textContent = info.alt
    $('stats').textContent = info.stats
    $('infoPage').innerHTML = info.infoHTML
    $('infoPage').classList.toggle('hover', !!info.hover)
    setActiveKey(info.activeKey)
  }

  return { drawLabels, hud, refreshTime, setRing }
}
