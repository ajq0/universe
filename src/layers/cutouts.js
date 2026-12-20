// On-demand image cutouts (CDS hips2fits) with a small concurrency limit and an LRU-ish cache.
import * as THREE from 'three'

const MAX = 3
let active = 0
const queue = []
const cache = new Map()

function pump() {
  while (active < MAX && queue.length) {
    const job = queue.shift()
    active++
    run(job.url, job.opts).then(job.resolve, job.reject).finally(() => { active--; pump() })
  }
}

// Star removal: morphological opening (min then max filter, separable, per channel) finds the
// smooth part; small features may only rise a little above it, so stars are clipped but galaxy
// texture survives. Otherwise foreground stars smear into streaks on a tilted disc.
function destar(img, r, keep = 14) {
  const { width: w, height: h, data } = img
  const orig = Uint8ClampedArray.from(data)
  const tmp = new Uint8ClampedArray(data.length)
  const pass = (src, dst, dx, dy, op) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
      let v = op === 0 ? 255 : 0
      for (let k = -r; k <= r; k++) {
        const xx = Math.min(w - 1, Math.max(0, x + k * dx)), yy = Math.min(h - 1, Math.max(0, y + k * dy))
        const s = src[(yy * w + xx) * 4 + c]
        v = op === 0 ? Math.min(v, s) : Math.max(v, s)
      }
      dst[(y * w + x) * 4 + c] = v
    }
  }
  pass(data, tmp, 1, 0, 0); pass(tmp, data, 0, 1, 0)
  pass(data, tmp, 1, 0, 1); pass(tmp, data, 0, 1, 1)
  for (let i = 0; i < data.length; i++) data[i] = (i & 3) === 3 ? 255 : data[i] + Math.min(orig[i] - data[i], keep)
}

// fill a disc with the mean colour of the ring just outside it
function maskOut(img, { x, y, r }) {
  const { width: w, height: h, data } = img
  const sum = [0, 0, 0]
  let n = 0
  for (let a = 0; a < 64; a++) {
    const px = Math.round(x + Math.cos(a / 10.19) * r * 1.2), py = Math.round(y + Math.sin(a / 10.19) * r * 1.2)
    if (px < 0 || py < 0 || px >= w || py >= h) continue
    const i = (py * w + px) * 4
    sum[0] += data[i]; sum[1] += data[i + 1]; sum[2] += data[i + 2]; n++
  }
  if (!n) return
  for (let yy = Math.max(0, Math.floor(y - r)); yy < Math.min(h, y + r); yy++)
    for (let xx = Math.max(0, Math.floor(x - r)); xx < Math.min(w, x + r); xx++) {
      const q = Math.hypot(xx - x, yy - y) / r
      if (q > 1) continue
      const t = Math.min(1, (1 - q) * 4) // soft edge
      const i = (yy * w + xx) * 4
      for (let c = 0; c < 3; c++) data[i + c] += (sum[c] / n - data[i + c]) * t
    }
}

async function run(url, opts) {
  const res = await fetch(url, { mode: 'cors' })
  if (!res.ok) throw new Error(res.status)
  let bmp = await createImageBitmap(await res.blob(), { imageOrientation: 'flipY' })
  if (opts.destar || opts.mask?.length) {
    const c = document.createElement('canvas')
    c.width = bmp.width; c.height = bmp.height
    const ctx = c.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(bmp, 0, 0)
    const img = ctx.getImageData(0, 0, c.width, c.height)
    destar(img, Math.max(1, Math.round(c.width / 256)))
    if (opts.mask) for (const m of opts.mask) maskOut(img, m)
    ctx.putImageData(img, 0, 0)
    bmp = c
  }
  // estimate sky background level from the border
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const ctx = c.getContext('2d')
  ctx.drawImage(bmp, 0, 0, 32, 32)
  const d = ctx.getImageData(0, 0, 32, 32).data
  const vals = []
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    if (x > 2 && x < 29 && y > 2 && y < 29) continue
    const i = (y * 32 + x) * 4
    vals.push((d[i] + d[i + 1] + d[i + 2]) / 3 / 255)
  }
  vals.sort((a, b) => a - b)
  const bgS = vals[Math.floor(vals.length * 0.6)]
  const bg = bgS <= 0.04045 ? bgS / 12.92 : ((bgS + 0.055) / 1.055) ** 2.4 // to linear
  const tex = new THREE.Texture(bmp)
  tex.flipY = false
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return { tex, bg }
}

export function loadCutout(url, opts = {}) {
  if (location.search.includes('cutouts')) return Promise.reject(new Error('disabled'))
  if (cache.has(url)) return cache.get(url)
  const p = new Promise((resolve, reject) => { queue.push({ url, opts, resolve, reject }); pump() })
  cache.set(url, p)
  p.catch(() => cache.delete(url))
  return p
}
