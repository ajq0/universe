import * as THREE from 'three'

export const AU = 1.495978707e11
export const PC = 3.0856775814913673e16
export const LY = 9.4607304725808e15
export const KPC = PC * 1e3
export const MPC = PC * 1e6
export const DEG = Math.PI / 180
export const J2000 = 2451545.0

// World frame: heliocentric ecliptic J2000, metres, z = ecliptic north.
const OBL = 23.4392911 * DEG
export const EQ_TO_ECL = new THREE.Matrix4().makeRotationX(-OBL)
export const eqToEcl = (v) => v.applyMatrix4(EQ_TO_ECL)

// galactic axes (x → galactic centre, y → l=90°, z → north galactic pole) in equatorial J2000
const GAL_ROWS = [
  [-0.0548755604, -0.873437090, -0.4838350155],
  [0.4941094279, -0.44482963, 0.7469822445],
  [-0.867666149, -0.1980763734, 0.4559837762],
]
export const GAL_X = eqToEcl(new THREE.Vector3(...GAL_ROWS[0]))
export const GAL_Y = eqToEcl(new THREE.Vector3(...GAL_ROWS[1]))
export const GAL_Z = eqToEcl(new THREE.Vector3(...GAL_ROWS[2]))
// galactic → world rotation (columns are galactic axes)
export const GAL_TO_WORLD = new THREE.Matrix4().makeBasis(GAL_X, GAL_Y, GAL_Z)
export const GC_DIST = 8178 * PC
export const GALACTIC_CENTER = GAL_X.clone().multiplyScalar(GC_DIST).addScaledVector(GAL_Z, -20 * PC)
export const ECL_NORTH = new THREE.Vector3(0, 0, 1)
export const CEL_NORTH = eqToEcl(new THREE.Vector3(0, 0, 1))

export function radecToVec(raDeg, decDeg) {
  const a = raDeg * DEG, d = decDeg * DEG
  return eqToEcl(new THREE.Vector3(Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)))
}

export function fmtDist(m) {
  const a = Math.abs(m)
  if (a < 1e4) return `${a.toFixed(a < 100 ? 1 : 0)} m`
  if (a < 0.05 * AU) return `${Math.round(a / 1000).toLocaleString()} km`
  if (a < 0.3 * LY) return `${(a / AU).toPrecision(3)} AU`
  if (a < 1e3 * LY) return `${(a / LY).toPrecision(3)} ly`
  if (a < 1e6 * LY) return `${(a / LY / 1e3).toPrecision(3)} kly`
  if (a < 1e9 * LY) return `${(a / LY / 1e6).toPrecision(3)} Mly`
  return `${(a / LY / 1e9).toPrecision(3)} Gly`
}
