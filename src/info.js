// Stats for the selected object: name, ids, size relative to Moon/Earth/Sun/solar system, distances.
import { AU, LY, KPC } from './consts.js'
import { STATE } from './sim/orbits.js'

const NAIF = {
  sun: 10, mercury: 199, venus: 299, earth: 399, moon: 301, mars: 499, phobos: 401, deimos: 402, ceres: 2000001, vesta: 2000004,
  jupiter: 599, io: 501, europa: 502, ganymede: 503, callisto: 504, saturn: 699, mimas: 601, enceladus: 602, tethys: 603, dione: 604,
  rhea: 605, titan: 606, iapetus: 608, uranus: 799, miranda: 705, ariel: 701, umbriel: 702, titania: 703, oberon: 704,
  neptune: 899, triton: 801, pluto: 999, charon: 901,
}
const R_MOON = 1737.4e3, R_EARTH = 6371e3, R_SUN = 695700e3
const R_SYS = 30.07 * AU // Neptune's orbit
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹'

export function fmtNum(x, digits = 3) {
  if (x === 0) return '0'
  const e = Math.floor(Math.log10(Math.abs(x)))
  if (e >= 5 || e <= -3) {
    const m = x / 10 ** e
    const exp = String(Math.abs(e)).split('').map((c) => SUP[+c]).join('')
    return `${m.toFixed(1)}×10${e < 0 ? '⁻' : ''}${exp}`
  }
  return e >= digits - 1 ? Math.round(x).toLocaleString('en-US') : x.toPrecision(digits)
}

export function fmtFar(m) {
  if (m < 0.1 * AU) return `${Math.round(m / 1000).toLocaleString('en-US')} km`
  if (m < 0.3 * LY) return `${fmtNum(m / AU)} AU`
  if (m < 1e4 * LY) return `${fmtNum(m / LY)} ly`
  if (m < 1e6 * LY) return `${fmtNum(m / LY / 1000)} kly`
  if (m < 1e9 * LY) return `${fmtNum(m / LY / 1e6)} Mly`
  return `${fmtNum(m / LY / 1e9)} Gly`
}

function lightTime(m) {
  const s = m / 299792458
  if (s < 120) return `${s.toFixed(1)} light-seconds`
  if (s < 7200) return `${(s / 60).toFixed(1)} light-minutes`
  if (s < 86400 * 2) return `${(s / 3600).toFixed(1)} light-hours`
  if (s < 86400 * 365.25) return `${(s / 86400).toFixed(0)} light-days`
  return null
}

const sizes = (R) => [
  ['Moon', R / R_MOON], ['Earth', R / R_EARTH], ['Sun', R / R_SUN], ['Solar sys', R / R_SYS],
].map(([n, x]) => `<span class="k">×${n}</span> ${fmtNum(x)}`)

// star radius from luminosity and B−V colour (Ballesteros 2012 temperature)
function starPhys(L, ci) {
  const T = 4600 * (1 / (0.92 * ci + 1.7) + 1 / (0.92 * ci + 0.62))
  return { T, R: Math.sqrt(L) * (5772 / T) ** 2 * R_SUN }
}

const KIND = { star: 'Star', planet: 'Planet', dwarf: 'Dwarf planet' }

// sel: { body } | { info: {kind, ...}, point } ; returns HTML for the info screen
export function infoHTML(sel, camPos) {
  if (!sel) return '<div class="dim">Nothing selected.<br>Click a label or double-click an object.</div>'
  const earth = STATE.earth.pos
  let name, sub, R, pos, rows = []
  if (sel.body) {
    const s = STATE[sel.body], b = s.body
    name = b.name
    sub = `NAIF ${NAIF[b.id] ?? '—'} · ${b.kind === 'moon' ? `Moon of ${STATE[b.parent].body.name}` : KIND[b.kind]}`
    R = s.R
    pos = s.pos
    rows.push(['Radius', `${fmtNum(R / 1000)} km`])
  } else if (sel.info) {
    const i = sel.info
    name = i.name
    pos = sel.point
    if (i.kind === 'star') {
      const { T, R: r } = starPhys(i.L, i.ci)
      R = r
      sub = i.ids || 'Star'
      rows.push(['Type', `${i.spect || '?'} · ${Math.round(T / 100) * 100} K`], ['Luminosity', `${fmtNum(i.L)} × Sun`])
    } else if (i.kind === 'galaxy') {
      R = i.diam / 2
      sub = `${['Spiral', 'Elliptical', 'Irregular'][i.type] || 'Galaxy'} galaxy`
      rows.push(['Diameter', `${fmtNum(i.diam / LY / 1000)} thousand ly`])
    } else if (i.kind === 'nebula') {
      R = i.diam / 2
      sub = 'Nebula / star cluster'
      rows.push(['Diameter', `${fmtNum(i.diam / LY)} ly`])
    } else if (i.kind === 'place') {
      sub = i.what === 'Country' ? 'Country on Earth' : `${i.what} · ${i.sub}`
      const e = STATE.earth, la = i.lat * Math.PI / 180, lo = i.lon * Math.PI / 180
      pos = e.pos.clone().add(new e.pos.constructor(Math.cos(la) * Math.cos(lo) * e.radii[0], Math.cos(la) * Math.sin(lo) * e.radii[1], Math.sin(la) * e.radii[2]).applyQuaternion(e.quat))
      rows.push(['Population', i.pop ? i.pop.toLocaleString('en-US') : '—'], ['Location', `${Math.abs(i.lat).toFixed(2)}°${i.lat >= 0 ? 'N' : 'S'} ${Math.abs(i.lon).toFixed(2)}°${i.lon >= 0 ? 'E' : 'W'}`])
    } else if (i.kind === 'milkyway') {
      R = 15 * KPC
      sub = 'Our galaxy · barred spiral'
      rows.push(['Diameter', '≈ 100 thousand ly'])
    }
  } else return ''
  const dE = pos.distanceTo(earth), dC = pos.distanceTo(camPos)
  const lt = lightTime(dE)
  const isEarth = sel.body === 'earth' || sel.info?.kind === 'place'
  return `<div class="nm">${name}</div><div class="sub">${sub}</div>
    <table>${rows.map(([k, v]) => `<tr><td class="k">${k}</td><td>${v}</td></tr>`).join('')}</table>
    ${R ? `<div class="k hd">Size compared to</div><div class="grid">${sizes(R).map((x) => `<div>${x}</div>`).join('')}</div>` : ''}
    <table>
      ${isEarth ? '' : `<tr><td class="k">From Earth</td><td>${fmtFar(Math.max(0, dE))}</td></tr>`}
      ${lt && !isEarth ? `<tr><td class="k"></td><td class="dim">${lt}</td></tr>` : ''}
      <tr><td class="k">From you</td><td>${fmtFar(Math.max(0, dC - (sel.body ? R : 0)))}</td></tr>
    </table>`
}
