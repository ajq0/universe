import '@fontsource-variable/exo-2'
import * as THREE from 'three'
import { KPC, GALACTIC_CENTER, fmtDist } from './consts.js'
import { STATE, updateBodies, jdFromDate } from './sim/orbits.js'
import { BODIES } from './data/bodies.js'
import { cam, setViewport, pxPerRad, follow, stepAnim, drag, wheel, roll, flyTo, flyToSurface, rayFromScreen, raySphere, anchorPos } from './engine/camera.js'
import * as camApi from './engine/camera.js'
import { pumpTiles, tileStats } from './engine/tiles.js'
import { createPlanets, smooth } from './layers/planets.js'
import { createStars } from './layers/stars.js'
import { createSky } from './layers/sky.js'
import { createMilkyWay } from './layers/milkyway.js'
import { createGalaxies } from './layers/galaxies.js'
import { createPlaces } from './layers/places.js'
import { createPinLayer, addPin } from './layers/pins.js'
import { createUI, SPEEDS } from './ui.js'
import { infoHTML, fmtFar } from './info.js'
import { setSearchItems } from './search.js'

const canvas = document.getElementById('view')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.outputColorSpace = THREE.SRGBColorSpace
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(cam.fov, 1, 0.5, 1e27)

// HDR: render to a half-float target, then compress highlights (additive glows never clip hard)
const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 })
const postScene = new THREE.Scene()
const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { tex: { value: rt.texture } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `uniform sampler2D tex; varying vec2 vUv;
    void main() {
      vec3 c = max(texture2D(tex, vUv).rgb, 0.0);
      float L = max(max(c.r, c.g), c.b);
      const float knee = 0.7;
      if (L > knee) { float m = knee + (1.0 - knee) * (1.0 - exp(-(L - knee) / (1.0 - knee))); c *= m / L; }
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
    }`,
  depthTest: false, depthWrite: false,
}))
postScene.add(post)

const app = {
  settings: { earthSource: 'eox', enlarge: false, gain: {} },
  time: { jd: jdFromDate(Date.now()), paused: false, speedIdx: 0, dir: 1 },
  pinMode: false,
}

// ---------- initial state ----------
updateBodies(app.time.jd)
updateBodies(app.time.jd)
{
  const e = STATE.earth
  // start over Europe-ish on the day side if possible
  const toSun = STATE.sun.pos.clone().sub(e.pos).normalize()
  const dir = toSun.clone().lerp(e.pole, 0.35).normalize()
  cam.pos.copy(e.pos).addScaledVector(dir, e.R * 3.2)
  cam.quat.setFromRotationMatrix(new THREE.Matrix4().lookAt(cam.pos, e.pos, e.pole))
}

// ---------- layers ----------
const sky = createSky(scene)
const planets = createPlanets(scene)
const pinLayer = createPinLayer(document.getElementById('pins'))
let stars = null, milky = null, galaxies = null, places = null
const skip = new URLSearchParams(location.search).get('no') || '' // debug: ?no=stars,milky,galaxies
const loading = [
  !skip.includes('stars') && createStars(scene).then((s) => (stars = s)),
  !skip.includes('milky') && createMilkyWay(scene).then((m) => (milky = m)),
  createPlaces().then((p) => (places = p)),
  !skip.includes('galaxies') && createGalaxies(scene).then((g) => (galaxies = g)),
]

// search index: bodies right away, everything else once loaded
const KIND_W = { star: 1e11, planet: 1e10, dwarf: 5e9, moon: 1e9 }
const bodyItems = BODIES.map((b) => ({ name: b.name, sub: b.kind === 'moon' ? `Moon of ${BODIES.find((p) => p.id === b.parent).name}` : { star: 'Star · our Sun', planet: 'Planet', dwarf: 'Dwarf planet' }[b.kind], w: KIND_W[b.kind], go: () => ({ body: b.id }) }))
setSearchItems(bodyItems)
Promise.allSettled(loading).then(() => setSearchItems([...bodyItems, ...[stars, milky, galaxies, places].flatMap((l) => l?.searchItems?.() || [])]))

// ---------- center on ----------
// Centering on something new slides the anchor over and keeps the camera's turn and distance;
// centering on what is already the anchor zooms to its natural scale (still without turning).
const milkyWay = () => ({ point: GALACTIC_CENTER.clone().add(STATE.sun.pos), dist: 75 * KPC, name: 'Milky Way', minDist: 0.5 * KPC, info: { kind: 'milkyway', name: 'Milky Way' } })
const naturalDist = (t) => (t.body ? STATE[t.body].R * (t.body === 'sun' ? 12 : 3.2) : t.dist)
function isAnchor(t) {
  const cur = cam.anim ? cam.anim.target : cam.mode === 'body' ? { body: cam.focus } : { name: cam.name }
  return t.body ? cur.body === t.body : !cur.body && cur.name === t.name
}
app.centerOn = (t) => {
  app.select(t)
  if (t.surface) return flyToSurface(t.surface.body, t.surface.lat, t.surface.lon, t.surface.alt)
  const def = naturalDist(t)
  const tgt = { ...t, minDist: t.minDist ?? (t.body ? undefined : def * 0.02) }
  if (isAnchor(t)) return flyTo({ ...tgt, dist: def }, { keep: true })
  const d0 = cam.pos.distanceTo(anchorPos())
  flyTo({ ...tgt, dist: Math.max(d0, t.body ? def * 0.5 : def) }, { keep: true })
}
app.go = (what) => app.centerOn(what === 'galaxy' ? milkyWay() : { body: what })
app.flyToTarget = app.centerOn
app.selected = { body: 'earth' }
app.goItem = (it) => app.centerOn(it.go())
app.select = (t) => { if (t && (t.body || t.info)) app.selected = t }
app.roll = roll
app.flyToPin = (p) => { app.select({ body: p.body }); flyToSurface(p.body, p.lat, p.lon, 2500) }
// time scrubber: seconds per dragged pixel, by how far out we are (minutes near Earth, days across the system)
app.scrubRate = () => Math.min(864000, Math.max(1, 60 * (cam.pos.distanceTo(anchorPos()) / 2e7) ** 0.55))

const ui = createUI(app)

// ---------- input ----------
let dragging = null
// pan glide: drag velocity (px/s) carried on after release, decaying quickly
let glide = null
const mouse = { x: -1, y: -1, in: false }
window.addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.in = e.target === canvas || e.target.classList.contains('label') })
document.addEventListener('pointerleave', () => (mouse.in = false))
canvas.addEventListener('contextmenu', (e) => e.preventDefault())
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId)
  dragging = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, button: e.button, moved: 0, vx: 0, vy: 0, t: performance.now() }
  glide = null
})
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return
  const dx = e.clientX - dragging.x, dy = e.clientY - dragging.y
  dragging.x = e.clientX; dragging.y = e.clientY
  dragging.moved += Math.abs(dx) + Math.abs(dy)
  const now = performance.now(), ms = Math.max(1, now - dragging.t)
  dragging.t = now
  const k = Math.min(1, ms / 40) // smoothed velocity over ~40 ms
  dragging.vx += (dx / ms * 1000 - dragging.vx) * k
  dragging.vy += (dy / ms * 1000 - dragging.vy) * k
  if (app.pinMode && dragging.button === 0) return
  drag(dx, dy, dragging.button, e.shiftKey)
})
canvas.addEventListener('pointerup', (e) => {
  if (dragging && dragging.moved < 4 && dragging.button === 0) {
    if (app.pinMode) {
      const hit = pickSurface(e.clientX, e.clientY)
      if (hit) { addPin(hit.body, hit.lat, hit.lon); app.openPins(); app.setPinMode(false) }
    } else if (hovered) app.select(hovered) // click: keep showing it on the info screen
  } else if (dragging && !app.pinMode && performance.now() - dragging.t < 60 && Math.hypot(dragging.vx, dragging.vy) > 60) {
    const v = Math.hypot(dragging.vx, dragging.vy), c = Math.min(1, 2500 / v) // cap: a flick coasts ~400 px at most
    glide = { vx: dragging.vx * c, vy: dragging.vy * c, button: dragging.button }
  }
  dragging = null
})
const onWheel = (e) => {
  e.preventDefault()
  let d = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1)
  if (e.shiftKey) d *= 3
  glide = null
  wheel(Math.max(-400, Math.min(400, d)), e.clientX, e.clientY)
}
canvas.addEventListener('wheel', onWheel, { passive: false })
document.getElementById('labels').addEventListener('wheel', onWheel, { passive: false }) // zooming over a label
canvas.addEventListener('dblclick', (e) => { const t = itemAt(e.clientX, e.clientY); if (t) app.centerOn(t) })

// what is under the crosshair: a label, a body (disc or dot), or a galaxy
function itemAt(x, y) {
  if (app.hoverLabel?._target) return app.hoverLabel._target
  const hit = pickSurface(x, y)
  if (hit) return { body: hit.body }
  const b = pickBodyDot(x, y)
  if (b) return { body: b }
  return (galaxies && lastView && galaxies.pick(x, y, lastView)) || null
}
let hovered = null

// screen circle around a target, for the crosshair ring
function ringOf(t, view) {
  let pos, r = 6
  if (t.body) { const s = STATE[t.body]; pos = s.pos; r = s.dispPx || 0 }
  else if (t.surface) {
    const s = STATE[t.surface.body], { lat, lon } = t.surface
    pos = new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)).multiplyScalar(s.R).applyQuaternion(s.quat).add(s.pos)
    r = 4
  } else if (t.point) {
    pos = t.point
    if (t.info?.diam) r = (t.info.diam / 2 / Math.max(1, pos.distanceTo(view.camPos))) * view.pxPerRad
  }
  if (!pos) return null
  const sc = view.project(pos.clone().sub(view.camPos))
  if (sc.z <= 0 || r > 0.45 * Math.min(view.w, view.h)) return null
  return { x: sc.x, y: sc.y, r: Math.max(r, 5) }
}

function pickSurface(x, y) {
  const ray = rayFromScreen(x, y)
  let best = null
  for (const b of BODIES) {
    const s = STATE[b.id]
    if (s.vis < 0.5) continue
    const t = raySphere(cam.pos, ray, s.pos, s.dispR || s.R)
    if (t && (!best || t < best.t)) best = { t, id: b.id }
  }
  if (!best) return null
  const s = STATE[best.id]
  const hit = cam.pos.clone().addScaledVector(ray, best.t).sub(s.pos).divideScalar(s.k || 1).applyQuaternion(s.quat.clone().invert())
  const lat = Math.atan2(hit.z / s.radii[2], Math.hypot(hit.x / s.radii[0], hit.y / s.radii[1]))
  const lon = Math.atan2(hit.y / s.radii[1], hit.x / s.radii[0])
  return { body: best.id, lat, lon }
}

function pickBodyDot(x, y) {
  // nearest dot, but bigger bodies win over moons crowding around them
  let best = null, bd = 12
  for (const b of BODIES) {
    const st = STATE[b.id]
    if (st.vis < 0.5) continue
    const s = lastView.project(st.pos.clone().sub(cam.pos))
    if (s.z <= 0) continue
    const d = Math.hypot(s.x - x, s.y - y) - (st.dispPx || 0) - (b.kind === 'moon' ? 0 : 6)
    if (d < bd) { bd = d; best = b.id }
  }
  return best
}

// ---------- loop ----------
let lastView = null
let last = performance.now(), fpsAcc = 0, fpsN = 0, fps = 0
const frustum = new THREE.Frustum(), projView = new THREE.Matrix4()
let frameNo = 0

function resize() {
  const w = window.innerWidth, h = window.innerHeight
  renderer.setSize(w, h, false)
  rt.setSize(Math.floor(w * renderer.getPixelRatio()), Math.floor(h * renderer.getPixelRatio()))
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  setViewport(w, h)
}
window.addEventListener('resize', resize)
resize()

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  fpsAcc += dt; fpsN++
  if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0 }
  frameNo++

  if (!app.time.paused) app.time.jd += (dt * SPEEDS[app.time.speedIdx][0] * app.time.dir) / 86400
  updateBodies(app.time.jd)
  follow()
  if (glide) {
    if (cam.anim) glide = null
    else {
      drag(glide.vx * dt, glide.vy * dt, glide.button)
      const f = Math.exp(-dt * 6) // ~0.4 s to fade out
      glide.vx *= f; glide.vy *= f
      if (Math.hypot(glide.vx, glide.vy) < 8) glide = null
    }
  }
  stepAnim(dt)

  camera.position.set(0, 0, 0)
  camera.quaternion.copy(cam.quat)
  camera.updateMatrixWorld()
  projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  frustum.setFromProjectionMatrix(projView)
  const w = window.innerWidth, h = window.innerHeight
  const ppr = pxPerRad()
  const camQuatInv = cam.quat.clone().invert()
  const view = {
    camPos: cam.pos, camQuat: cam.quat, camQuatInv, frustum, pxPerRad: ppr, frame: frameNo, w, h, cx: w / 2, cy: h / 2,
    settings: app.settings, skyDim: 1, dpr: renderer.getPixelRatio(),
    project(rel) {
      const v = rel.clone().applyQuaternion(camQuatInv)
      if (v.z >= 0) return { x: 0, y: 0, z: -1 }
      return { x: w / 2 + (v.x / -v.z) * ppr, y: h / 2 - (v.y / -v.z) * ppr, z: -v.z }
    },
  }
  lastView = view

  // daytime sky near the ground on Earth
  const e = STATE.earth
  const camAltE = cam.pos.distanceTo(e.pos) - e.R
  let day = 0
  if (camAltE < 150e3) {
    const up = cam.pos.clone().sub(e.pos).normalize()
    const sunEl = up.dot(STATE.sun.pos.clone().sub(e.pos).normalize())
    day = smooth(-0.12, 0.1, sunEl) * (1 - smooth(15e3, 120e3, camAltE))
  }
  view.skyDim = 1 - day * 0.97
  renderer.setClearColor(new THREE.Color(0.32 * day, 0.5 * day, 0.85 * day), 1)

  const labels = []
  sky.update(view)
  labels.push(...planets.update(view))
  if (places) labels.push(...places.update(view))
  if (stars) labels.push(...stars.update(view))
  if (milky) labels.push(...milky.update(view))
  if (galaxies) labels.push(...galaxies.update(view))
  // hide labels whose anchor is behind a planet disc
  const occ = []
  for (const b of BODIES) {
    const s = STATE[b.id], rel = s.pos.clone().sub(cam.pos), d = rel.length()
    if (s.vis < 0.5) continue
    const r = ((s.dispR || s.R) / d) * ppr
    if (r < 3) continue
    const sc = view.project(rel)
    if (sc.z > 0) occ.push([sc.x, sc.y, r, d, b.id])
  }
  const visibleLabels = occ.length ? labels.filter((l) => l.d === undefined || !occ.some(([x, y, r, d, id]) => id !== l.self && l.d > d && Math.hypot(l.x - x, (l.ay ?? l.y) - y) < r)) : labels
  pumpTiles()
  renderer.setRenderTarget(rt)
  renderer.render(scene, camera)
  renderer.setRenderTarget(null)
  renderer.render(postScene, postCam)
  pinLayer.update(view)
  ui.drawLabels(visibleLabels, w, h)

  // crosshair: the body under it is drawn at enlarged scale (if Scale is on, a ring marks it instead)
  if (!dragging && frameNo % 3 === 0) hovered = mouse.in && !cam.anim ? itemAt(mouse.x, mouse.y) : null
  app.settings.lens = hovered?.body && !app.settings.enlarge ? hovered.body : null
  ui.setRing(hovered && !(hovered.body && !app.settings.enlarge) ? ringOf(hovered, view) : null)

  if (frameNo % 6 === 0) {
    const f = cam.mode === 'body' ? STATE[cam.focus] : null
    const dA = f ? cam.pos.distanceTo(f.pos) : cam.pos.distanceTo(cam.pivot)
    const altTxt = f && dA < 30 * f.R ? `Altitude ${fmtDist(dA - f.R)}` : `Distance ${fmtFar(dA)}`
    const d = new Date((app.time.jd - 2440587.5) * 86400000)
    const date = isNaN(d) ? '' : d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC'
    const cur = cam.anim ? cam.anim.target : cam.mode === 'body' ? { body: cam.focus } : { name: cam.name }
    ui.hud({
      focus: cam.anim ? 'Flying…' : `◎ ${cam.name}`,
      alt: altTxt,
      date,
      stats: `${fps.toFixed(0)} fps`,
      infoHTML: infoHTML(hovered || app.selected, cam.pos),
      hover: !!hovered,
      activeKey: ['earth', 'moon', 'sun'].includes(cur.body) ? cur.body : cur.name === 'Milky Way' ? 'galaxy' : null,
    })
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
window.__app = { app, cam, STATE, renderer, tileStats, scene, camApi }
