// Quadtree tiled-ellipsoid LOD. One engine for every body: bodies without a tile source simply
// stay at the root tiles drawing their global map. Tiles stream from XYZ servers (EPSG:3857 'merc' or
// EPSG:4326 'geo'); while a tile loads it draws its nearest loaded ancestor (sub-rect UVs), and
// below that the body's global equirect map.
import * as THREE from 'three'
import { planetVert, planetFrag } from './shaders.js'

const TILE_PX = 256
const MAX_INFLIGHT = 10
const MAX_TEXTURES = 480
let texCount = 0
const QUALITY = 1.1 // texel-to-pixel ratio that triggers a split
const MERC_MAX_LAT = Math.atan(Math.sinh(Math.PI))

const tiles = new Map() // key -> tile
let frame = 0
let wanted = []
const inflight = new Map()
export const tileStats = { loaded: 0, inflight: 0, drawn: 0 }

function tileKey(srcId, z, x, y) { return `${srcId}/${z}/${x}/${y}` }

function boundsOf(scheme, z, x, y) {
  if (scheme === 'merc') {
    const n = 2 ** z
    const lon0 = (x / n) * 2 * Math.PI - Math.PI, lon1 = ((x + 1) / n) * 2 * Math.PI - Math.PI
    const my1 = Math.PI * (1 - (2 * y) / n), my0 = Math.PI * (1 - (2 * (y + 1)) / n)
    return { lon0, lon1, my0, my1, lat0: Math.atan(Math.sinh(my0)), lat1: Math.atan(Math.sinh(my1)), merc: true }
  }
  if (scheme === 'cap') {
    return y === 0 ? { lon0: -Math.PI, lon1: Math.PI, lat0: MERC_MAX_LAT, lat1: Math.PI / 2 } : { lon0: -Math.PI, lon1: Math.PI, lat0: -Math.PI / 2, lat1: -MERC_MAX_LAT }
  }
  const nx = 2 ** (z + 1), ny = 2 ** z
  const lon0 = (x / nx) * 2 * Math.PI - Math.PI, lon1 = ((x + 1) / nx) * 2 * Math.PI - Math.PI
  const lat1 = Math.PI / 2 - (y / ny) * Math.PI, lat0 = lat1 - Math.PI / ny
  return { lon0, lon1, lat0, lat1 }
}

function ellPoint(r, lat, lon, out) {
  const c = Math.cos(lat)
  return out.set(r[0] * c * Math.cos(lon), r[1] * c * Math.sin(lon), r[2] * Math.sin(lat))
}

function makeTile(src, srcId, z, x, y, radii) {
  const key = tileKey(srcId, z, x, y)
  let t = tiles.get(key)
  if (t) return t
  const scheme = srcId.startsWith('cap:') ? 'cap' : src.scheme
  const b = boundsOf(scheme, z, x, y)
  const latM = (b.lat0 + b.lat1) / 2, lonM = (b.lon0 + b.lon1) / 2
  const center = ellPoint(radii, latM, lonM, new THREE.Vector3())
  const dir = new THREE.Vector3(Math.cos(latM) * Math.cos(lonM), Math.cos(latM) * Math.sin(lonM), Math.sin(latM))
  // angular radius: max angle to corners
  let ang = 0
  for (const la of [b.lat0, b.lat1]) for (const lo of [b.lon0, b.lon1]) {
    const v = new THREE.Vector3(Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la))
    ang = Math.max(ang, dir.angleTo(v))
  }
  if (b.lon1 - b.lon0 > Math.PI * 0.99 || scheme === 'cap') ang = Math.max(ang, (b.lon1 - b.lon0) / 2 + 0.05)
  const Rm = Math.max(...radii)
  const sizeM = Math.max(b.lat1 - b.lat0, (b.lon1 - b.lon0) * Math.cos(latM)) * Rm
  t = {
    key, srcId, src, z, x, y, b, center, dir, ang, sizeM, radii,
    radius: 2 * Math.sin(Math.min(ang, Math.PI / 2)) * Rm + 1,
    state: src.url && scheme !== 'cap' ? 'none' : 'base', tex: null, geo: null, lastUsed: frame, wantedAt: 0,
  }
  tiles.set(key, t)
  return t
}

function buildGeometry(t, segs) {
  const { b, radii, center } = t
  const n = segs + 1
  const pos = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), buv = new Float32Array(n * n * 2)
  const p = new THREE.Vector3(), nn = new THREE.Vector3()
  for (let j = 0; j < n; j++) {
    const fy = j / segs
    const lat = b.merc ? Math.atan(Math.sinh(b.my0 + (b.my1 - b.my0) * fy)) : b.lat0 + (b.lat1 - b.lat0) * fy
    for (let i = 0; i < n; i++) {
      const fx = i / segs
      const lon = b.lon0 + (b.lon1 - b.lon0) * fx
      ellPoint(radii, lat, lon, p)
      nn.set(p.x / radii[0] ** 2, p.y / radii[1] ** 2, p.z / radii[2] ** 2).normalize()
      p.sub(center)
      const k = j * n + i
      pos[k * 3] = p.x; pos[k * 3 + 1] = p.y; pos[k * 3 + 2] = p.z
      nor[k * 3] = nn.x; nor[k * 3 + 1] = nn.y; nor[k * 3 + 2] = nn.z
      uv[k * 2] = fx; uv[k * 2 + 1] = fy
      buv[k * 2] = (lon + Math.PI) / (2 * Math.PI); buv[k * 2 + 1] = (lat + Math.PI / 2) / Math.PI
    }
  }
  const idx = []
  for (let j = 0; j < segs; j++) for (let i = 0; i < segs; i++) {
    const a = j * n + i, b2 = a + 1, c = a + n, d = c + 1
    idx.push(a, b2, d, a, d, c)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setAttribute('baseUv', new THREE.BufferAttribute(buv, 2))
  g.setIndex(idx)
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), t.radius * 1.5)
  return g
}

function children(t) {
  const out = []
  for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) out.push(makeTile(t.src, t.srcId, t.z + 1, t.x * 2 + dx, t.y * 2 + dy, t.radii))
  return out
}

async function load(t) {
  const ctrl = new AbortController()
  inflight.set(t.key, { t, ctrl })
  t.state = 'loading'
  try {
    const res = await fetch(t.src.url(t.z, t.x, t.y), { signal: ctrl.signal, mode: 'cors' })
    if (!res.ok) throw new Error(res.status)
    const blob = await res.blob()
    const bmp = await createImageBitmap(blob, { imageOrientation: 'flipY' })
    const tex = new THREE.Texture(bmp)
    tex.flipY = false
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 8
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.generateMipmaps = true
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
    tex.needsUpdate = true
    t.tex = tex
    texCount++
    t.state = 'ready'
    tileStats.loaded++
  } catch (e) {
    t.state = ctrl.signal.aborted ? 'none' : 'error'
  } finally {
    inflight.delete(t.key)
  }
}

// ---- per body ----
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), sphere = new THREE.Sphere()

export function createTiledBody(bodyState, shared) {
  const group = new THREE.Group()
  const pool = []
  const R = bodyState.R

  function mesh(i) {
    if (!pool[i]) {
      const u = {
        ...shared, // shared uniform objects (baseTex, nightTex, sunDir, ring…)
        tileTex: { value: null }, tileXform: { value: new THREE.Vector4(0, 0, 1, 1) }, useTile: { value: 0 },
      }
      const m = new THREE.Mesh(undefined, new THREE.ShaderMaterial({ uniforms: u, vertexShader: planetVert, fragmentShader: planetFrag }))
      m.frustumCulled = false
      m.matrixAutoUpdate = true
      group.add(m)
      pool[i] = m
    }
    return pool[i]
  }

  // view: { camPos, frustum, pxPerRad, cx, cy, project(vec)->screen }
  function update(view, srcId, src) {
    frame = view.frame
    const leaves = []
    const camLocal = tmpV.copy(view.camPos).sub(bodyState.pos).applyQuaternion(tmpQ.copy(bodyState.quat).invert())
    const camDist = camLocal.length()
    const camDir = camLocal.clone().divideScalar(camDist)
    const alt = Math.max(1, camDist - R)
    const horizon = Math.acos(Math.min(1, R * 0.995 / camDist))
    const q = bodyState.quat

    const visible = (t) => {
      if (t.z <= 0 && t.srcId.indexOf('cap:') < 0) { /* roots: still horizon-test */ }
      const a = Math.acos(Math.max(-1, Math.min(1, t.dir.dot(camDir))))
      if (a - t.ang > horizon + 0.01) return false
      tmpV2.copy(t.center).applyQuaternion(q).add(bodyState.pos).sub(view.camPos)
      sphere.center.copy(tmpV2); sphere.radius = t.radius
      return view.frustum.intersectsSphere(sphere)
    }
    const needsSplit = (t) => {
      tmpV2.copy(t.center).applyQuaternion(q).add(bodyState.pos).sub(view.camPos)
      const D = Math.max(tmpV2.length() - t.radius, alt, 1)
      return (t.sizeM / TILE_PX) * (view.pxPerRad / D) > QUALITY
    }
    const priority = (t) => {
      tmpV2.copy(t.center).applyQuaternion(q).add(bodyState.pos).sub(view.camPos)
      const s = view.project(tmpV2)
      return t.z * 4000 + Math.hypot(s.x - view.cx, s.y - view.cy)
    }

    const traverse = (t, anc) => {
      t.lastUsed = frame
      if (!visible(t)) return
      const ready = t.state === 'ready'
      const a = ready ? t : anc
      const ancZ = a ? a.z : -1
      const canSplit = src && t.z < src.maxZ && t.state !== 'error' && (ready || t.z < 2 || t.z - ancZ < 3)
      if (canSplit && needsSplit(t)) {
        for (const c of children(t)) traverse(c, a)
      } else {
        leaves.push([t, a])
        if (t.state === 'none') wanted.push([priority(t), t])
      }
    }

    const roots = []
    if (src && src.scheme === 'merc') {
      roots.push(makeTile(src, srcId, 0, 0, 0, bodyState.radii))
      const capSrc = { scheme: 'cap' }
      roots.push(makeTile(capSrc, `cap:${bodyState.body.id}`, 0, 0, 0, bodyState.radii), makeTile(capSrc, `cap:${bodyState.body.id}`, 0, 0, 1, bodyState.radii))
    } else {
      const s = src || { scheme: 'geo', maxZ: 0 }
      const id = src ? srcId : `base:${bodyState.body.id}`
      roots.push(makeTile(s, id, 0, 0, 0, bodyState.radii), makeTile(s, id, 0, 1, 0, bodyState.radii))
    }
    for (const r of roots) traverse(r, null)

    let i = 0
    for (const [t, a] of leaves) {
      if (!t.geo) t.geo = buildGeometry(t, t.z === 0 ? 64 : t.z < 4 ? 24 : 12)
      const m = mesh(i++)
      m.visible = true
      m.geometry = t.geo
      m.position.copy(t.center).applyQuaternion(q).add(bodyState.pos).sub(view.camPos)
      m.quaternion.copy(q)
      const u = m.material.uniforms
      if (a && a.tex) {
        a.lastUsed = frame
        const dz = t.z - a.z, s = 1 / 2 ** dz
        const ox = (t.x - a.x * 2 ** dz) * s, row = t.y - a.y * 2 ** dz
        u.tileXform.value.set(ox, 1 - (row + 1) * s, s, s)
        u.tileTex.value = a.tex
        u.useTile.value = 1
      } else u.useTile.value = 0
    }
    for (; i < pool.length; i++) pool[i].visible = false
    tileStats.drawn += leaves.length
  }

  function hide() { for (const m of pool) m.visible = false }

  return { group, update, hide }
}

// Called once per frame after all bodies updated: issue loads, abort stale ones, evict.
export function pumpTiles() {
  wanted.sort((a, b) => a[0] - b[0])
  const wantedKeys = new Set()
  for (const [, t] of wanted) { wantedKeys.add(t.key); t.wantedAt = frame }
  for (const [key, { t, ctrl }] of inflight) if (frame - t.wantedAt > 20 && !wantedKeys.has(key)) ctrl.abort()
  for (const [, t] of wanted) {
    if (inflight.size >= MAX_INFLIGHT) break
    if (t.state === 'none') load(t)
  }
  wanted = []
  tileStats.inflight = inflight.size
  // eviction: least recently drawn first, once over the texture budget (~MAX_TEXTURES * 350 KB of GPU memory)
  if (texCount > MAX_TEXTURES || tiles.size > MAX_TEXTURES * 4) {
    const arr = [...tiles.values()].filter((t) => t.lastUsed < frame - 2 && t.z > 0 && t.state !== 'loading').sort((a, b) => a.lastUsed - b.lastUsed)
    for (const t of arr) {
      if (texCount <= MAX_TEXTURES * 0.85 && tiles.size <= MAX_TEXTURES * 3) break
      if (t.tex) { t.tex.image?.close?.(); t.tex.dispose(); texCount-- }
      if (t.geo) t.geo.dispose()
      tiles.delete(t.key)
    }
  }
  tileStats.textures = texCount
  tileStats.drawn = 0
}
