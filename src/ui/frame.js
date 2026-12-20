// Low-poly cockpit frame: dashboard, canopy pillars and overhead bar as flat-shaded triangles in one SVG.
// Each region is a stack of polylines with a fake height (z); facets are lit by a fixed light.

const LIGHT = norm([-0.35, -0.75, 0.55]) // from the top-left, towards the viewer (screen y down)
function norm(v) { const l = Math.hypot(...v); return v.map((x) => x / l) }

// deterministic jitter
let seed = 7
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)

function shade(rgb, f) { return `rgb(${rgb.map((c) => Math.round(Math.min(255, c * f))).join(',')})` }

function tri(a, b, c, rgb, out, amb = 0.38) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
  let n = norm([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]])
  if (n[2] < 0) n = n.map((x) => -x)
  const d = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2])
  const f = amb + (1 - amb) * d * 1.15
  const col = shade(rgb, f)
  out.push(`<polygon points="${a[0].toFixed(1)},${a[1].toFixed(1)} ${b[0].toFixed(1)},${b[1].toFixed(1)} ${c[0].toFixed(1)},${c[1].toFixed(1)}" fill="${col}" stroke="${col}" stroke-width="0.6"/>`)
}

// triangulate between consecutive polylines (each an array of [x, y, z], equal length)
function strip(lines, rgb, out, amb) {
  for (let l = 0; l < lines.length - 1; l++) {
    const A = lines[l], B = lines[l + 1]
    for (let i = 0; i < A.length - 1; i++) {
      if ((i + l) % 2) { tri(A[i], B[i], B[i + 1], rgb, out, amb); tri(A[i], B[i + 1], A[i + 1], rgb, out, amb) }
      else { tri(A[i], B[i], A[i + 1], rgb, out, amb); tri(A[i + 1], B[i], B[i + 1], rgb, out, amb) }
    }
  }
}

const HULL = [74, 84, 102]
const TRIM = [200, 120, 60]

// returns { svg, top(x) } for a w×h viewport; s = dashboard scale. Only the dashboard remains:
// a low-poly arch, highest in the middle, curving down towards the screen edges.
export function buildFrame(w, h, s) {
  seed = 7
  const out = []
  const Hc = 238 * s, Hs = 96 * s
  const top = (x) => { const u = 2 * x / w - 1; return h - (Hs + (Hc - Hs) * (1 - u * u)) }
  const N = 16
  const xs = []
  for (let i = 0; i <= N; i++) xs.push(i === 0 ? -2 : i === N ? w + 2 : (i / N) * w + (rnd() - 0.5) * (w / N) * 0.35)
  const J = () => (rnd() - 0.5) * 6
  // glare shield (far edge -> lip), under-lip shadow, panel face, bottom
  const far = xs.map((x) => [x, top(x), 0])
  const lip = xs.map((x) => [x, top(x) + 20 * s + J(), 34 + J()])
  const under = xs.map((x) => [x, top(x) + 30 * s, 6])
  const face = xs.map((x) => [x, top(x) + 90 * s + J() * 2, 14 + J()])
  const bottom = xs.map((x) => [x, h + 2, -4])
  strip([far, lip], HULL, out, 0.45)
  strip([lip, under], HULL, out, 0.22)
  strip([under, face, bottom], [52, 58, 70], out, 0.42)
  out.push(`<polyline points="${lip.map((p) => `${p[0].toFixed(1)},${(p[1] + 1).toFixed(1)}`).join(' ')}" fill="none" stroke="${shade(TRIM, 0.9)}" stroke-width="1.4" opacity="0.8" class="trim"/>`)
  return { svg: out.join(''), top }
}
