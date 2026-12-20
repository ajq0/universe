import * as THREE from 'three'
import { AU, DEG, J2000, EQ_TO_ECL } from '../consts.js'
import { BODIES, BODY } from '../data/bodies.js'

export const jdFromDate = (ms) => ms / 86400000 + 2440587.5

function solveKepler(M, e) {
  let E = M + e * Math.sin(M)
  for (let i = 0; i < 8; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E))
  return E
}

// position in the orbit's reference plane (x towards ascending node reference, z normal), metres
function keplerPos(a, e, iDeg, nodeDeg, periArgDeg, Mdeg, out) {
  const E = solveKepler(((Mdeg % 360) + 360) % 360 * DEG, e)
  const xp = a * (Math.cos(E) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E)
  const O = nodeDeg * DEG, w = periArgDeg * DEG, I = iDeg * DEG
  const cO = Math.cos(O), sO = Math.sin(O), cw = Math.cos(w), sw = Math.sin(w), cI = Math.cos(I), sI = Math.sin(I)
  return out.set(
    (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp,
    (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp,
    sw * sI * xp + cw * sI * yp,
  )
}

function orbitNormal(iDeg, nodeDeg, out) {
  const O = nodeDeg * DEG, I = iDeg * DEG
  return out.set(Math.sin(O) * Math.sin(I), -Math.cos(O) * Math.sin(I), Math.cos(I))
}

// pole orientation (body equator frame → world) without spin
function poleQuat(ra, dec, out) {
  const m = new THREE.Matrix4()
  const r1 = new THREE.Matrix4().makeRotationZ((ra + 90) * DEG)
  const r2 = new THREE.Matrix4().makeRotationX((90 - dec) * DEG)
  m.copy(EQ_TO_ECL).multiply(r1).multiply(r2)
  return out.setFromRotationMatrix(m)
}

// Per-body runtime state
export const STATE = {}
for (const b of BODIES) {
  const r = b.radii ? b.radii.map((v) => v * 1000) : [b.radius * 1000, b.radius * 1000, b.radius * 1000 * (1 - (b.flat || 0))]
  STATE[b.id] = {
    body: b,
    R: b.radius * 1000,
    radii: r,
    pos: new THREE.Vector3(),
    prevPos: new THREE.Vector3(),
    quat: new THREE.Quaternion(), // body-fixed → world (includes spin)
    prevQuat: new THREE.Quaternion(),
    equatorQuat: new THREE.Quaternion(), // equator frame → world (no spin), used for moons/rings
    pole: new THREE.Vector3(0, 0, 1),
    orbitElems: null, // for orbit line drawing
  }
  if (b.pole) poleQuat(b.pole[0], b.pole[1], STATE[b.id].equatorQuat)
}

const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), qz = new THREE.Quaternion(), m4 = new THREE.Matrix4()
const Z = new THREE.Vector3(0, 0, 1)

// Planet heliocentric position (JPL approx elements) at T centuries; also returns elements used.
export function planetElements(b, T) {
  const [a, e, I, L, w, O] = b.orbit.el.map((v, i) => v + b.orbit.rate[i] * T)
  return { a: a * AU, e, i: I, node: O, peri: w - O, M: L - w }
}

export function moonElements(b, d) {
  const m = b.moon
  const node = m.node + (m.nodeRate || 0) * d
  const lonPeri = (m.plane === 'ecl' ? m.peri + node : m.peri) + (m.periRate || 0) * d
  const L = m.L0 + (360 / m.P) * d
  return { a: m.a * 1000, e: m.e, i: m.i, node, peri: lonPeri - node, M: L - lonPeri }
}

export function updateBodies(jd) {
  const d = jd - J2000, T = d / 36525
  for (const b of BODIES) {
    const s = STATE[b.id]
    s.prevPos.copy(s.pos)
    s.prevQuat.copy(s.quat)
    if (b.orbit) {
      const el = planetElements(b, T)
      s.orbitElems = el
      keplerPos(el.a, el.e, el.i, el.node, el.peri, el.M, s.pos)
    } else if (b.moon) {
      const el = moonElements(b, d)
      s.orbitElems = el
      keplerPos(el.a, el.e, el.i, el.node, el.peri, el.M, tmp)
      const ps = STATE[b.parent]
      if (b.moon.plane === 'eq') tmp.applyQuaternion(ps.equatorQuat)
      s.rel = s.rel || new THREE.Vector3()
      s.rel.copy(tmp)
      s.pos.copy(ps.pos).add(tmp)
    } else s.pos.set(0, 0, 0)
  }
  // Earth sits off the Earth–Moon barycentre
  const moon = STATE.moon
  STATE.earth.pos.addScaledVector(moon.rel, -0.0121505)
  moon.pos.copy(STATE.earth.pos).add(moon.rel)

  // orientation
  for (const b of BODIES) {
    const s = STATE[b.id]
    if (b.rot) {
      const W = (b.rot[0] + b.rot[1] * d) % 360
      qz.setFromAxisAngle(Z, W * DEG)
      s.quat.copy(s.equatorQuat).multiply(qz)
    } else {
      // tidally locked: x axis (lon 0) faces the parent, z along the orbit normal
      const ps = STATE[b.parent]
      const el = s.orbitElems
      orbitNormal(el.i, el.node, tmp2)
      if (b.moon.plane === 'eq') tmp2.applyQuaternion(ps.equatorQuat)
      const x = tmp.copy(ps.pos).sub(s.pos).normalize()
      const z = tmp2.sub(x.clone().multiplyScalar(tmp2.dot(x))).normalize()
      const y = new THREE.Vector3().crossVectors(z, x)
      m4.makeBasis(x, y, z)
      s.quat.setFromRotationMatrix(m4)
      s.equatorQuat.copy(s.quat)
    }
    s.pole.set(0, 0, 1).applyQuaternion(s.quat)
  }
}

// sample the current orbit as a closed polyline relative to the parent, in metres (Float32)
export function orbitPoints(id, n = 360) {
  const s = STATE[id], b = s.body, el = s.orbitElems
  const out = new Float32Array((n + 1) * 3)
  const v = new THREE.Vector3()
  for (let k = 0; k <= n; k++) {
    keplerPos(el.a, el.e, el.i, el.node, el.peri, (k / n) * 360, v)
    if (b.moon && b.moon.plane === 'eq') v.applyQuaternion(STATE[b.parent].equatorQuat)
    out[k * 3] = v.x; out[k * 3 + 1] = v.y; out[k * 3 + 2] = v.z
  }
  return out
}

export const bodyState = (id) => STATE[id]
export { BODY }
