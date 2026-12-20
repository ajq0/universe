// Navigation. Camera state lives in world space (float64). There is always an anchor the view revolves around:
//  a body ('body' mode) or a fixed point such as a galaxy or star ('point' mode). Drag is a free trackball around
//  it, wheel zooms straight towards / away from it. No free panning.
import * as THREE from 'three'
import { STATE } from '../sim/orbits.js'
import { ECL_NORTH, GAL_Z, PC, KPC } from '../consts.js'

export const cam = {
  pos: new THREE.Vector3(),
  quat: new THREE.Quaternion(),
  mode: 'body',
  focus: 'earth', // anchor body ('body' mode)
  pivot: new THREE.Vector3(), // anchor point ('point' mode)
  pivotMin: 1e9, // closest approach to the anchor point
  name: 'Earth',
  anim: null,
  fov: 50,
}

const V = () => new THREE.Vector3()
const tmpQ = new THREE.Quaternion()
let viewport = { w: 1, h: 1 }
export const setViewport = (w, h) => (viewport = { w, h })
export const pxPerRad = () => viewport.h / (2 * Math.tan((cam.fov * Math.PI) / 360))
const radPerPx = () => 1 / pxPerRad()

export const forward = () => V().set(0, 0, -1).applyQuaternion(cam.quat)
export const upVec = () => V().set(0, 1, 0).applyQuaternion(cam.quat)
export const rightVec = () => V().set(1, 0, 0).applyQuaternion(cam.quat)

export function rayFromScreen(x, y) {
  const t = Math.tan((cam.fov * Math.PI) / 360)
  const nx = ((x / viewport.w) * 2 - 1) * t * (viewport.w / viewport.h)
  const ny = (1 - (y / viewport.h) * 2) * t
  return V().set(nx, ny, -1).normalize().applyQuaternion(cam.quat)
}

export function raySphere(origin, dir, center, r) {
  const oc = V().subVectors(origin, center)
  const b = oc.dot(dir), c = oc.lengthSq() - r * r
  const h = b * b - c
  if (h < 0) return null
  const t = -b - Math.sqrt(h)
  return t > 0 ? t : null
}

function lookAtQuat(eye, target, up) {
  const m = new THREE.Matrix4().lookAt(eye, target, up)
  return new THREE.Quaternion().setFromRotationMatrix(m)
}

// rotate camera position around `center` and orientation by quaternion q
function rotateAbout(center, q) {
  cam.pos.sub(center).applyQuaternion(q).add(center)
  cam.quat.premultiply(q)
}

const focusState = () => STATE[cam.focus]
export const anchorPos = () => (cam.mode === 'body' ? focusState().pos : cam.pivot)
const MAX_DIST = 3e26

// frame-to-frame: ride along with the focused body (translation always, spin when close)
export function follow() {
  if (cam.mode !== 'body' || cam.anim) return
  const s = focusState()
  cam.pos.add(V().subVectors(s.pos, s.prevPos))
  const alt = cam.pos.distanceTo(s.pos) - s.R
  if (alt < 4 * s.R && s.prevQuat.lengthSq() > 0) {
    const dq = s.quat.clone().multiply(tmpQ.copy(s.prevQuat).invert())
    rotateAbout(s.pos, dq)
  }
}

// up axis for free-mode orbiting depends on scale
function freeUp() {
  const dSun = cam.pos.distanceTo(STATE.sun.pos)
  if (dSun < 0.5 * PC) return ECL_NORTH
  if (dSun < 200 * KPC) return GAL_Z
  return null // fully free
}

// free trackball: horizontal drag turns around the screen's up axis, vertical around its right axis
export function drag(dx, dy, button) {
  if (cam.anim) return
  if (cam.mode === 'body') {
    const s = focusState()
    const dist = cam.pos.distanceTo(s.pos), alt = Math.max(1, dist - s.R)
    if (button === 0 || dist > s.body.soi) {
      const k = dist > s.body.soi ? 0.005 : (radPerPx() * Math.min(alt, 2.5 * s.R)) / s.R
      rotateAbout(s.pos, tmpQ.setFromAxisAngle(upVec(), -dx * k))
      rotateAbout(s.pos, tmpQ.setFromAxisAngle(rightVec(), -dy * k))
    } else {
      // tilt / heading around the surface point at screen centre (or nadir)
      const f = forward()
      const t = raySphere(cam.pos, f, s.pos, s.R)
      const T = t ? cam.pos.clone().addScaledVector(f, t) : s.pos.clone().add(V().subVectors(cam.pos, s.pos).setLength(s.R))
      const n = V().subVectors(T, s.pos).normalize()
      const before = cam.pos.clone(), beforeQ = cam.quat.clone()
      rotateAbout(T, tmpQ.setFromAxisAngle(n, -dx * 0.005))
      rotateAbout(T, tmpQ.setFromAxisAngle(rightVec(), -dy * 0.005))
      const tilt = V().subVectors(cam.pos, T).normalize().angleTo(n)
      if (tilt > 1.5 || cam.pos.distanceTo(s.pos) - s.R < 1) { cam.pos.copy(before); cam.quat.copy(beforeQ) }
    }
    return
  }
  // point anchor: same free trackball (any button)
  rotateAbout(cam.pivot, tmpQ.setFromAxisAngle(upVec(), -dx * 0.005))
  rotateAbout(cam.pivot, tmpQ.setFromAxisAngle(rightVec(), -dy * 0.005))
}

// roll: turn the view around the axis through the middle of the screen
export function roll(rad) {
  if (cam.anim) return
  cam.quat.premultiply(tmpQ.setFromAxisAngle(forward(), rad))
}

export function wheel(delta, x, y) {
  if (cam.anim) return
  const zin = delta < 0
  const f = Math.min(0.6, Math.abs(delta) * 0.0035)
  if (cam.mode === 'body') {
    const s = focusState()
    const off = V().subVectors(cam.pos, s.pos)
    const dist = off.length(), alt = dist - s.R
    if (zin) {
      // always straight down towards the body centre; cursor position is ignored
      cam.pos.copy(s.pos).add(off.setLength(s.R + Math.max(alt / (1 + f), Math.min(alt, 30))))
    } else {
      const newAlt = Math.min(alt * (1 + f), MAX_DIST)
      cam.pos.copy(s.pos).add(off.setLength(s.R + newAlt))
      // ease back towards looking at the body centre when zooming out
      if (newAlt > 0.3 * s.R) {
        // shortest turn only, so the roll the user dragged into stays
        const q = new THREE.Quaternion().setFromUnitVectors(forward(), V().subVectors(s.pos, cam.pos).normalize())
        cam.quat.premultiply(new THREE.Quaternion().slerp(q, Math.min(1, 0.25 * (newAlt / s.R))))
      }
    }
    return
  }
  // point anchor: straight towards / away from it
  const off = V().subVectors(cam.pos, cam.pivot)
  const d = Math.max(cam.pivotMin, Math.min(MAX_DIST, off.length() * (zin ? 1 / (1 + f) : 1 + f)))
  cam.pos.copy(cam.pivot).add(off.setLength(d))
}

// ---------- fly-to ----------
// target: { body, dist? } or { point: Vector3, dist, name, minDist? }; the target becomes the anchor.
// opts.keep: slide the anchor over without turning the camera (same view direction and roll)
export function flyTo(target, opts = {}) {
  const from = { pos: cam.pos.clone(), quat: cam.quat.clone() }
  const pivot0 = anchorPos().clone()
  const d0 = cam.pos.distanceTo(pivot0)
  const dir0 = V().subVectors(cam.pos, pivot0).normalize()
  const getPivot = () => (target.body ? STATE[target.body].pos.clone() : target.point.clone())
  const p1 = getPivot()
  let d1 = target.dist
  if (target.body && !d1) d1 = STATE[target.body].R * (target.body === 'sun' ? 12 : 3.2)
  // end direction: keep roughly current viewing direction, but prefer the lit side for bodies
  // keep: end exactly behind the new anchor along the current view direction, so it lands dead centre
  let dir1 = opts.keep ? forward().negate() : opts.dir ? opts.dir.clone() : target.dir ? target.dir.clone() : V().subVectors(cam.pos, p1).normalize()
  if (target.body && target.body !== 'sun' && !opts.dir && !opts.keep) {
    const toSun = V().subVectors(STATE.sun.pos, p1).normalize()
    dir1 = dir1.lerp(toSun, 0.6).normalize()
    const pole = STATE[target.body].pole
    dir1.addScaledVector(pole, 0.25 - dir1.dot(pole) * 0.5).normalize()
  }
  const span = p1.distanceTo(pivot0)
  const dm = Math.max(d0, d1, span * 0.7)
  const decades = Math.abs(Math.log10(Math.max(dm, 1) / Math.max(Math.min(d0, d1), 1)))
  const dur = opts.duration ?? Math.min(2.8, 0.8 + 0.13 * decades + 0.25 * Math.min(1, dir0.angleTo(dir1)))
  cam.anim = { t: 0, dur, from, pivot0, d0, d1, dm, dir0, dir1, getPivot, target, up0: upVec(), keep: !!opts.keep }
}

const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10)

export function stepAnim(dt) {
  const a = cam.anim
  if (!a) return
  a.t = Math.min(1, a.t + dt / a.dur)
  const s = smooth(a.t)
  const p1 = a.getPivot()
  const pivot = a.pivot0.clone().lerp(p1, s)
  const l0 = Math.log(a.d0), l1 = Math.log(a.d1), lm = Math.log(a.dm)
  const ld = (1 - s) * (1 - s) * l0 + 2 * (1 - s) * s * lm + s * s * l1
  if (!a.dq) a.dq = new THREE.Quaternion().setFromUnitVectors(a.dir0, a.dir1) // handles opposite directions
  const dir = a.dir0.clone().applyQuaternion(new THREE.Quaternion().slerp(a.dq, s))
  cam.pos.copy(pivot).addScaledVector(dir, Math.exp(ld))
  if (a.keep) cam.quat.copy(a.from.quat)
  else {
  const up = a.target.body && a.d1 < STATE[a.target.body].body.soi ? STATE[a.target.body].pole : (freeUp() || a.up0)
  const look = lookAtQuat(cam.pos, pivot, a.up0.clone().lerp(up, s).normalize())
  cam.quat.copy(a.from.quat).slerp(look, Math.min(1, s * 3))
  }
  if (a.t >= 1) {
    cam.anim = null
    if (a.target.body) {
      cam.mode = 'body'
      cam.focus = a.target.body
      const st = STATE[a.target.body]
      st.prevPos.copy(st.pos); st.prevQuat.copy(st.quat)
      cam.name = st.body.name
    } else {
      cam.mode = 'point'
      cam.pivot.copy(p1)
      cam.pivotMin = a.target.minDist ?? a.d1 * 0.02
      cam.name = a.target.name || ''
    }
  }
}

// fly to a point on a body's surface (lat/lon radians) at altitude alt.
// Already near that body: keep the current altitude, so hopping between pins/places doesn't zoom.
export function flyToSurface(bodyId, lat, lon, alt) {
  const s = STATE[bodyId]
  const curAlt = cam.pos.distanceTo(s.pos) - s.R
  if (!cam.anim && cam.mode === 'body' && cam.focus === bodyId && curAlt < alt * 4) alt = curAlt
  const local = new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat))
  const dir = local.applyQuaternion(s.quat)
  flyTo({ body: bodyId }, { dir })
  cam.anim.d1 = s.R + alt
}
