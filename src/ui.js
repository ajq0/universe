// Cockpit UI: low-poly frame, overhead switches, dashboard (Center on keys + layer drawer, time, info screen +
// pins drawer), the find field at the bottom left, the crosshair, and the decluttered label layer.
import { EARTH_SOURCES, TILE_SOURCES, BASE_ATTRIB } from './data/sources.js'
import { pins, removePin, renamePin, onPinsChange } from './layers/pins.js'
import { buildFrame } from './ui/frame.js'
import { toggle, knob, key, fader, selector, scrubber } from './ui/controls.js'
import { search } from './search.js'

const $ = (id) => document.getElementById(id)

export const SPEEDS = [
  [1, '1×'], [60, '1 min/s'], [3600, '1 h/s'], [86400, '1 day/s'], [604800, '1 week/s'],
  [2629800, '1 month/s'], [3155760, '1 yr/10 s'], [31557600, '1 yr/s'],
]

// fader position (0..1, 0.5 = normal) -> brightness multiplier (off, 1/8 .. 8)
const knobGain = (t) => (t < 0.02 ? 0 : 2 ** ((t - 0.5) * 6))
const LAYERS = [['stars', 'Stars'], ['sky', 'Sky'], ['milky', 'Milky Way'], ['galaxies', 'Galaxies'], ['web', 'Cosmic web'], ['orbits', 'Orbits'], ['labels', 'Labels']]
// center-on icons (40×40, stroked in currentColor)
const sunRays = Array.from({ length: 8 }, (_, k) => {
  const a = (k / 8) * Math.PI * 2 + 0.2, p = (r, da) => `${(20 + Math.cos(a + da) * r).toFixed(1)},${(20 + Math.sin(a + da) * r).toFixed(1)}`
  return `<polygon points="${p(11, -0.22)} ${p(16.5, 0)} ${p(11, 0.22)}" fill="currentColor"/>`
}).join('')
const spiral = Array.from({ length: 60 }, (_, i) => { const t = i * 0.21, r = 1 + t * 1.18; return `${(20 + Math.cos(t) * r).toFixed(1)},${(20 + Math.sin(t) * r * 0.62).toFixed(1)}` }).join(' ')
const ICON = (inner) => `<svg viewBox="0 0 40 40" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">${inner}</svg>`
const DESTS = [
  ['moon', 'Luna', ICON('<path d="M23 8.5a12 12 0 1 0 9.5 17.5A10 10 0 0 1 23 8.5z" fill="currentColor" fill-opacity=".14"/>')],
  ['earth', 'Terra', ICON('<circle cx="20" cy="20" r="11.5" fill="currentColor" fill-opacity=".1"/><ellipse cx="20" cy="20" rx="5" ry="11.5"/><path d="M8.5 20h23"/>')],
  ['sun', 'Sol', ICON(`<circle cx="20" cy="20" r="7.5" fill="currentColor" fill-opacity=".2"/><g stroke="none">${sunRays}</g>`)],
  ['galaxy', 'Via Lactea', ICON(`<polyline points="${spiral}" transform="rotate(-14 20 20)"/>`)],
]

const PREFS_KEY = 'universe.cockpit'
const prefs = Object.assign({ lights: true, cockpit: true, knobs: {}, layersOpen: false, pinsOpen: false }, JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'))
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

  // ---- frame ----
  const frame = $('frame')
  let dashScale = 1
  const layout = () => {
    const w = window.innerWidth, h = window.innerHeight
    dashScale = Math.min(1, (w - 16) / 1300, (h * 0.28) / 150)
    frame.setAttribute('viewBox', `0 0 ${w} ${h}`)
    const f = buildFrame(w, h, dashScale)
    frame.innerHTML = f.svg
    document.documentElement.style.setProperty('--tools-bottom', `${Math.round(h - f.top(Math.min(280, w / 2)) + 12)}px`) // clear of the arch
    document.documentElement.style.setProperty('--roll-bottom', `${Math.round(h - f.top(w / 2) + 14)}px`)
    document.documentElement.style.setProperty('--dash', dashScale)
  }
  window.addEventListener('resize', layout)
  layout()

  const setLights = (on) => { prefs.lights = on; body.classList.toggle('lights-off', !on); savePrefs() }
  const setCockpit = (on) => { prefs.cockpit = on; body.classList.toggle('no-cockpit', !on); savePrefs() }
  setLights(prefs.lights)
  setCockpit(prefs.cockpit)

  // ---- overhead console ----
  $('overhead').append(
    toggle({ label: 'Lights', value: prefs.lights, onChange: setLights }).el,
    toggle({ label: 'Scale', value: S.enlarge, on: 'BIG', off: 'TRUE', onChange: (v) => (S.enlarge = v) }).el,
    toggle({ label: 'Clouds', value: S.clouds, onChange: (v) => (S.clouds = v) }).el,
    knob({ label: 'Earth imagery', value: EARTH_SOURCES.indexOf(S.earthSource), steps: EARTH_SOURCES.map((id) => id.toUpperCase()), size: 46, onChange: (i) => (S.earthSource = EARTH_SOURCES[i]) }).el,
  )
  $('cockpitSwitch').append(toggle({ label: 'Cockpit', value: prefs.cockpit, onChange: setCockpit }).el)

  // ---- drawers: layer brightness (left), pins (right). Each hangs below its panel with a pull tab
  // showing; click the tab or drag it up / down.
  const drawer = (holder, panel, tab, pref) => {
    const set = (open) => { prefs[pref] = open; panel.style.transform = ''; holder.classList.toggle('open', open); savePrefs() }
    tab.addEventListener('pointerdown', (ev) => {
      tab.setPointerCapture(ev.pointerId)
      const H = panel.offsetHeight, y0 = ev.clientY, base = prefs[pref] ? 0 : H
      let moved = 0, off = base
      panel.style.transition = 'none'
      const move = (m) => {
        const dy = (m.clientY - y0) / dashScale
        moved = Math.max(moved, Math.abs(dy))
        off = Math.max(0, Math.min(H, base + dy))
        panel.style.transform = `translateY(${off}px)`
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
    $('faders').append(fader({ label: name, value: t, def: 0.5, onChange: (v) => { S.gain[id] = knobGain(v); prefs.knobs[id] = v; savePrefs() } }).el)
  }
  drawer($('dest'), $('layersPanel'), $('layersTab'), 'layersOpen')
  const setPins = drawer($('infoMfd'), $('pinsPanel'), $('pinsTab'), 'pinsOpen')

  // ---- center on ----
  const dest = selector({ items: DESTS.map(([, title, html]) => ({ title, html })), value: 1, onChange: (i) => app.go(DESTS[i][0]) })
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

  // ---- pins ----
  const setPinMode = (on) => {
    app.pinMode = on
    dropKey.set(on)
    $('view').classList.toggle('pinning', on)
    $('reticle').classList.toggle('pinning', on)
  }
  const dropKey = key({ label: 'DROP PIN', w: 76, h: 28, cls: 'small', onPress: () => setPinMode(!app.pinMode) })
  app.setPinMode = setPinMode
  $('dropKey').append(dropKey.el)
  app.openPins = () => setPins(true)
  const renderPins = () => {
    const list = $('pinList')
    list.innerHTML = ''
    if (!pins.length) { list.innerHTML = '<div class="dim">No pins yet. Press DROP PIN, then click a planet.</div>'; return }
    for (const p of pins) {
      const row = document.createElement('div')
      row.className = 'pin-item'
      row.innerHTML = `<span class="nm"></span><span class="bd"></span><button title="Rename">✎</button><button title="Delete">×</button>`
      row.querySelector('.nm').textContent = p.name
      row.querySelector('.bd').textContent = `${(p.lat * 57.2958).toFixed(1)}, ${(p.lon * 57.2958).toFixed(1)}`
      row.onclick = () => app.flyToPin(p)
      const [ren, del] = row.querySelectorAll('button')
      ren.onclick = (e) => { e.stopPropagation(); const n = prompt('Pin name', p.name); if (n) renamePin(p.id, n) }
      del.onclick = (e) => { e.stopPropagation(); removePin(p.id) }
      list.appendChild(row)
    }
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
    wheel: true, cls: 'roll', label: '‹  ROLL  ›',
    onScrub: (d) => { app.roll(-d * 0.008); rolled -= d * 0.008; rollBar.text(`${Math.round((rolled * 180) / Math.PI)}°`) },
    onEnd: () => { rolled = 0; setTimeout(() => !rolled && rollBar.text(), 900) },
  })
  $('roll').append(rollBar.el)

  // ---- credits dialog ----
  const credits = $('credits')
  $('creditsBody').innerHTML = [
    ...Object.values(TILE_SOURCES).map((t) => `<div><b>${t.name}</b> – ${t.attrib}</div>`),
    ...BASE_ATTRIB.map((a) => { const i = a.indexOf(':'); return `<div><b>${a.slice(0, i)}</b>${a.slice(i)}</div>` }),
    '<div><b>Code</b>: three.js (MIT)</div>',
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
