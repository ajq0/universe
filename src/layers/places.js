// Country and city names on Earth: Natural Earth country label points + GeoNames towns (>= 5000 people).
// Which ones show depends on altitude via a per-place map-zoom hint (minZ); the label declutter then
// picks among them by priority.
import * as THREE from 'three'
import { STATE } from '../sim/orbits.js'

const DEG = Math.PI / 180

// target for flying to / selecting a place on Earth
export const placeTarget = (p, kind, sub, alt) => ({
  surface: { body: 'earth', lat: p.lat * DEG, lon: p.lon * DEG, alt },
  info: { kind: 'place', name: p.name, sub, pop: p.pop, lat: p.lat, lon: p.lon, what: kind },
})

export async function createPlaces() {
  const { countries, cities, cc } = await (await fetch('assets/data/places.json')).json()
  const unit = (lat, lon) => new THREE.Vector3(Math.cos(lat * DEG) * Math.cos(lon * DEG), Math.cos(lat * DEG) * Math.sin(lon * DEG), Math.sin(lat * DEG))
  const C = countries.map(([name, lat, lon, minZ, pop]) => ({ name, lat, lon, minZ, pop, n: unit(lat, lon) }))
  const P = cities.map(([name, lat, lon, minZ, pop, cap, code, alt]) => ({ name, lat, lon, minZ, pop, cap, alt, country: cc[code] || code, n: unit(lat, lon) }))
  const camLocal = new THREE.Vector3(), q = new THREE.Quaternion(), w = new THREE.Vector3()
  const countryAlt = (alt) => Math.max(800e3, Math.min(3000e3, alt / 3))

  function update(view) {
    const e = STATE.earth
    if (!e.R) return []
    camLocal.copy(view.camPos).sub(e.pos).applyQuaternion(q.copy(e.quat).invert())
    const dist = camLocal.length(), alt = dist - e.R
    if (alt > 3 * e.R || (e.k || 1) > 1.01) return []
    const camDir = camLocal.divideScalar(dist)
    const horizon = e.R / dist + 0.015
    const z = Math.log2(4e7 / Math.max(alt, 100)) // ~ web-map zoom level for this altitude
    const labels = []
    const place = (p, cls, prio, target) => {
      const pos = w.set(p.n.x * e.radii[0], p.n.y * e.radii[1], p.n.z * e.radii[2]).applyQuaternion(e.quat).add(e.pos).sub(view.camPos)
      const s = view.project(pos)
      if (s.z <= 0 || s.x < -50 || s.y < -20 || s.x > view.w + 50 || s.y > view.h + 20) return
      labels.push({ text: p.name, x: s.x, y: cls.startsWith('city') ? s.y + 4 : s.y - 7, ay: s.y, d: s.z, prio, cls, self: 'earth', target: target() })
    }
    if (z < 7.5) for (const c of C) {
      if (c.minZ > z + 0.8 || c.n.dot(camDir) < horizon) continue
      place(c, 'country', (z < 5 ? 60 : 24) - c.minZ * 2 + Math.log10(c.pop + 1), () => placeTarget(c, 'Country', 'Country', countryAlt(alt)))
    }
    if (z > 2.5) for (const c of P) {
      if (c.minZ > z + 0.3 || c.n.dot(camDir) < horizon) continue
      place(c, c.cap ? 'city capital' : 'city', 26 + Math.log10(c.pop + 1) * 3 + c.cap * 4, () => placeTarget(c, c.cap ? 'Capital' : 'City', c.country, 40e3))
    }
    return labels
  }

  const searchItems = () => [
    ...C.map((c) => ({ name: c.name, sub: 'Country', w: c.pop, go: () => placeTarget(c, 'Country', 'Country', 2500e3) })),
    ...P.flatMap((c) => {
      const go = () => placeTarget(c, c.cap ? 'Capital' : 'City', c.country, 40e3)
      const sub = `${c.cap ? 'Capital' : 'City'} · ${c.country}`
      return [{ name: c.name, sub, w: c.pop, go, id: c }, ...(c.alt || []).map((a) => ({ name: a, sub: `= ${c.name} · ${c.country}`, w: c.pop, go, id: c }))]
    }),
  ]
  return { update, searchItems }
}
