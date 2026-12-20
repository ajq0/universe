// Cockpit UI: low-poly frame, overhead switches, dashboard (Center on keys + layer drawer, time, info screen +
// pins drawer), the find field at the bottom left, the crosshair, and the decluttered label layer.
import { EARTH_SOURCES, TILE_SOURCES, BASE_ATTRIB } from './data/sources.js'
import { pins, removePin, renamePin, onPinsChange } from './layers/pins.js'
import { buildFrame } from './ui/frame.js'
import { toggle, knob, key, fader, touchbar, touchkey, scrubber } from './ui/controls.js'
import { search } from './search.js'

const $ = (id) => document.getElementById(id)

export const SPEEDS = [
  [1, '1×'], [60, '1 min/s'], [3600, '1 h/s'], [86400, '1 day/s'], [604800, '1 week/s'],
  [2629800, '1 month/s'], [3155760, '1 yr/10 s'], [31557600, '1 yr/s'],
]

// fader position (0..1, 0.5 = normal) -> brightness multiplier (off, 1/8 .. 8)
const knobGain = (t) => (t < 0.02 ? 0 : 2 ** ((t - 0.5) * 6))
const LAYERS = [['stars', 'Stars'], ['sky', 'Sky'], ['milky', 'Milky Way'], ['galaxies', 'Galaxies'], ['web', 'Cosmic web'], ['orbits', 'Orbits'], ['labels', 'Labels']]
const DESTS = [['earth', 'Terra'], ['moon', 'Luna'], ['sun', 'Sol'], ['galaxy', 'Via Lactea']]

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
  const layout = () => {
    const w = window.innerWidth, h = window.innerHeight
    const dashScale = Math.min(1, (w - 16) / 1080, (h * 0.34) / 240)
    frame.setAttribute('viewBox', `0 0 ${w} ${h}`)
    const f = buildFrame(w, h, dashScale)
    frame.innerHTML = f.svg
    document.documentElement.style.setProperty('--tools-bottom', `${Math.round(h - f.top(Math.min(280, w / 2)) + 12)}px`) // clear of the arch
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

  // ---- drawers: layer brightness (left), pins (right) ----
  const drawer = (holder, keyHolder, pref) => {
    const k = key({ label: pref === 'layersOpen' ? 'LAYERS' : 'PINS', w: 64, h: 22, cls: 'small', onPress: () => set(!prefs[pref]) })
    const set = (open) => { prefs[pref] = open; k.set(open); holder.classList.toggle('open', open); savePrefs() }
    keyHolder.append(k.el)
    set(prefs[pref])
    return set
  }
  for (const [id, name] of LAYERS) {
    const t = prefs.knobs[id] ?? 0.5
    S.gain[id] = knobGain(t)
    $('faders').append(fader({ label: name, value: t, def: 0.5, onChange: (v) => { S.gain[id] = knobGain(v); prefs.knobs[id] = v; savePrefs() } }).el)
  }
  drawer($('dest'), $('layersKey'), 'layersOpen')
  const setPins = drawer($('infoMfd'), $('pinsKey'), 'pinsOpen')

  // ---- center on ----
  const keys = {}
  for (const [id, name] of DESTS) {
    keys[id] = key({ label: name, w: 82, h: 40, onPress: () => app.go(id) })
    $('keys').append(keys[id].el)
  }
  let lit = null
  const setActiveKey = (id) => { if (id === lit) return; lit = id; for (const o in keys) keys[o].set(o === id) }

  // ---- time: readout, scrubber, touch bar ----
  let scrubbed = 0
  const scrub = scrubber({
    onScrub: (dx) => { const d = dx * app.scrubRate() * (1 + Math.abs(dx) * 0.15); app.time.jd += d / 86400; scrubbed += d; scrub.text(fmtSpan(scrubbed)) },
    onEnd: () => { scrubbed = 0; setTimeout(() => !scrubbed && scrub.text(), 900) },
  })
  $('scrub').append(scrub.el)
  const bar = touchbar({
    labels: ['STOP', '1×', '1m', '1h', '1d', '1w', '1mo', '.1y', '1y'],
    value: app.time.paused ? 0 : app.time.speedIdx + 1,
    onChange: (i) => { app.time.paused = i === 0; if (i > 0) app.time.speedIdx = i - 1; refreshTime() },
  })
  const rev = touchkey({ label: '◀ REVERSE', onPress: () => { app.time.dir *= -1; refreshTime() } })
  const now = touchkey({ label: 'NOW', cls: 'momentary', onPress: () => { app.time.jd = Date.now() / 86400000 + 2440587.5; app.time.speedIdx = 0; app.time.paused = false; app.time.dir = 1; refreshTime() } })
  $('timebar').append(bar.el)
  $('timeRow').append(rev.el, now.el)
  function refreshTime() {
    bar.set(app.time.paused ? 0 : app.time.speedIdx + 1)
    bar.el.classList.toggle('reverse', app.time.dir < 0)
    rev.set(app.time.dir < 0)
    $('speed').textContent = app.time.paused ? 'STOPPED' : (app.time.dir < 0 ? '◀ ' : '▶ ') + SPEEDS[app.time.speedIdx][1]
  }
  requestAnimationFrame(refreshTime)

  // ---- pins ----
  const dropKey = key({ label: 'DROP PIN', w: 72, h: 22, cls: 'small', onPress: () => {
    app.pinMode = !app.pinMode
    dropKey.set(app.pinMode)
    $('view').classList.toggle('pinning', app.pinMode)
    $('reticle').classList.toggle('pinning', app.pinMode)
  } })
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

  // ---- roll bar (right edge) ----
  let rolled = 0
  const rollBar = scrubber({
    vertical: true, label: 'ROLL',
    onScrub: (d) => { app.roll(d * 0.008); rolled += d * 0.008; rollBar.text(`${Math.round((rolled * 180) / Math.PI)}°`) },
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
      const R = Math.max(10, r.r + 5)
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
    $('date').textContent = info.date
    $('stats').textContent = info.stats
    $('infoPage').innerHTML = info.infoHTML
    $('infoPage').classList.toggle('hover', !!info.hover)
    setActiveKey(info.activeKey)
  }

  return { drawLabels, hud, refreshTime, setRing }
}
