// Downloads, resizes and packs all local assets into public/assets.
// Raw downloads are cached in .cache/ so re-runs are cheap.
// Usage: node scripts/fetch-assets.mjs [only-name ...]
import fs from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

const ROOT = path.resolve(import.meta.dirname, '..')
const CACHE = path.join(ROOT, '.cache')
const TEX = path.join(ROOT, 'public/assets/tex')
const DATA = path.join(ROOT, 'public/assets/data')
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36'

const only = process.argv.slice(2)
const want = (name) => only.length === 0 || only.includes(name)

async function download(url, file, headers = {}) {
  const p = path.join(CACHE, file)
  try { await fs.access(p); return p } catch {}
  process.stdout.write(`  ↓ ${url.slice(0, 110)}\n`)
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, ...headers } })
      if (!res.ok) throw new Error(`${res.status} ${url}`)
      const buf = Buffer.from(await res.arrayBuffer())
      const ct = res.headers.get('content-type') || ''
      if (ct.includes('xml') || ct.includes('html')) throw new Error(`bad content-type ${ct} for ${url}: ${buf.toString().slice(0, 300)}`)
      await fs.mkdir(path.dirname(p), { recursive: true })
      await fs.writeFile(p, buf)
      return p
    } catch (e) {
      if (attempt === 2) throw e
      await new Promise((r) => setTimeout(r, 1500))
    }
  }
}

// ---------- texture sources ----------
const SSS = (f) => ({ url: `https://www.solarsystemscope.com/textures/download/${f}`, headers: { Referer: 'https://www.solarsystemscope.com/textures/' } })
const BJJ = (f) => ({ url: `https://bjj.mmedia.is/data/${f}` })
const NASA3D = (n) => ({ url: `https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/Images%20and%20Textures/${encodeURIComponent(n)}/${encodeURIComponent(n)}.jpg` })
const WMS = (body, layer, w = 4096) => ({
  url: `https://planetarymaps.usgs.gov/cgi-bin/mapserv?map=/maps/${body}_simp_cyl.map&SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=${layer}&STYLES=&SRS=EPSG:4326&BBOX=-180,-90,180,90&WIDTH=${w}&HEIGHT=${w / 2}&FORMAT=image/jpeg`,
})
const TREK = (body, layer, z) => ({ trek: { body, layer, z } })

// Each entry: name -> source + processing.
//  size: [w,h] output size; gray: convert to luminance; tint: multiply gray by rgb;
//  fill: synthesize missing (black) regions from the body's own imagery; haze: [rgb, detail] flat haze
const TEXTURES = {
  sun: { ...SSS('2k_sun.jpg'), size: [2048, 1024] },
  mercury: { ...TREK('Mercury', 'Mercury_MESSENGER_MDIS_Basemap_EnhancedColor_Mosaic_Global_665m', 3), size: [4096, 2048], gray: true, tint: [0.66, 0.62, 0.58] },
  venus: { ...SSS('4k_venus_atmosphere.jpg'), size: [2048, 1024] },
  earth_day: { url: 'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/april/world.topo.bathy.200404.3x5400x2700.jpg', size: [5400, 2700] },
  earth_night: { url: 'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144875/BlackMarble_2012_3km.jpg', size: [4096, 2048] },
  earth_clouds: { ...SSS('8k_earth_clouds.jpg'), size: [4096, 2048], gray: true },
  moon: { url: 'https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/lroc_color_poles_4k.tif', size: [4096, 2048] },
  mars: { ...WMS('mars/mars', 'MDIM21_color'), size: [4096, 2048] },
  phobos: { ...WMS('mars/phobos', 'VIKING', 2048), size: [2048, 1024], gray: true, tint: [0.55, 0.5, 0.46] },
  deimos: { ...WMS('mars/deimos', 'VIKING', 2048), size: [2048, 1024], gray: true, tint: [0.6, 0.55, 0.5] },
  ceres: { url: 'https://planetarymaps.usgs.gov/mosaic/Ceres_Dawn_FC_DLR_global_20ppd_Oct2015.tif', size: [4096, 2048], gray: true, tint: [0.62, 0.6, 0.58] },
  vesta: { ...TREK('Vesta', 'Vesta_Dawn_FC_HAMO_Mosaic_Global_74ppd', 3), size: [4096, 2048], gray: true, tint: [0.72, 0.68, 0.62] },
  jupiter: { ...BJJ('jupiter_css/jupiter_css.jpg'), size: [3600, 1800] },
  io: { ...BJJ('io/io.jpg'), size: [2048, 1024] },
  europa: { ...BJJ('europa/europa.jpg'), size: [2048, 1024] },
  ganymede: { ...BJJ('ganymede/ganymede.jpg'), size: [2048, 1024] },
  callisto: { ...BJJ('callisto/callisto.jpg'), size: [2048, 1024] },
  saturn: { ...BJJ('saturn/saturn.jpg'), size: [2880, 1440] },
  saturn_ring: { ...SSS('8k_saturn_ring_alpha.png'), png: true },
  mimas: { ...WMS('saturn/mimas', 'CASSINI_VOYAGER', 2048), size: [2048, 1024], gray: true, tint: [0.85, 0.85, 0.85] },
  enceladus: { ...WMS('saturn/enceladus', 'CASSINI', 2048), size: [2048, 1024], gray: true, tint: [0.97, 0.98, 1.0] },
  tethys: { ...WMS('saturn/tethys', 'CASSINI', 2048), size: [2048, 1024], gray: true, tint: [0.92, 0.92, 0.9], fill: true },
  dione: { ...WMS('saturn/dione', 'CASSINI_VOYAGER', 2048), size: [2048, 1024], gray: true, tint: [0.88, 0.87, 0.86] },
  rhea: { ...BJJ('rhea/rhea_a.jpg'), size: [2048, 1024] },
  titan: { ...WMS('saturn/titan', 'CASSINI', 2048), size: [2048, 1024], haze: [[0.85, 0.6, 0.3], 0.12] },
  iapetus: { ...WMS('saturn/iapetus', 'CASSINI_VOYAGER', 2048), size: [2048, 1024], gray: true, tint: [0.85, 0.78, 0.68] },
  uranus: { ...SSS('2k_uranus.jpg'), size: [2048, 1024] },
  miranda: { ...NASA3D('Uranus - Miranda'), size: [2048, 1024], fill: true, gray: true, tint: [0.8, 0.8, 0.8] },
  ariel: { ...NASA3D('Uranus - Ariel'), size: [2048, 1024], fill: true, gray: true, tint: [0.78, 0.78, 0.78] },
  umbriel: { ...NASA3D('Uranus - Umbriel'), size: [2048, 1024], fill: true, gray: true, tint: [0.6, 0.6, 0.6] },
  titania: { ...NASA3D('Uranus - Titania'), size: [2048, 1024], fill: true, gray: true, tint: [0.75, 0.73, 0.72] },
  oberon: { ...NASA3D('Uranus - Oberon'), size: [2048, 1024], fill: true, gray: true, tint: [0.72, 0.7, 0.68] },
  neptune: { ...BJJ('neptune/neptune.jpg'), size: [2048, 1024] },
  triton: { ...WMS('neptune/triton', 'TRITON_VOYAGER2', 2048), size: [2048, 1024], fill: true },
  pluto: { ...WMS('pluto/pluto', 'NEWHORIZONS_PLUTO_MOSAIC', 4096), size: [4096, 2048], gray: true, tint: [0.92, 0.78, 0.64], fill: true },
  charon: { ...WMS('pluto/charon', 'NEWHORIZONS_CHARON_MOSAIC', 2048), size: [2048, 1024], gray: true, tint: [0.78, 0.75, 0.72], fill: true },
  // sky & galaxy
  milkyway_pano: { url: 'https://cdn.eso.org/images/publicationjpg/eso0932a.jpg', size: [4000, 2000] },
  milkyway_top: { url: 'https://www.cosmos.esa.int/documents/29201/20118332/MilkyWay_25J14_40KPC_Top_D53_2K.jpg', size: [2000, 2000] },
}

async function trekStitch(body, layer, z) {
  const nx = 2 ** (z + 1), ny = 2 ** z
  const tiles = []
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) tiles.push({ x, y })
  const out = []
  let i = 0
  async function worker() {
    while (i < tiles.length) {
      const t = tiles[i++]
      const url = `https://trek.nasa.gov/tiles/${body}/EQ/${layer}/1.0.0/default/default028mm/${z}/${t.y}/${t.x}.jpg`
      const p = await download(url, `trek/${body}/${layer}/${z}_${t.y}_${t.x}.jpg`)
      out.push({ input: await sharp(p).resize(256, 256).toBuffer(), left: t.x * 256, top: t.y * 256 })
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker))
  return sharp({ create: { width: nx * 256, height: ny * 256, channels: 3, background: '#000' } }).composite(out).png().toBuffer()
}

// Fill no-data (near-black) regions by quilting patches copied from the body's own imaged terrain,
// then feathering the seam. Not real data, but statistically matching texture.
function synthFill(data, w, h, ch) {
  const lum = (i) => (data[i * ch] + data[i * ch + 1] + data[i * ch + 2]) / 3
  const missing = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) missing[i] = lum(i) < 3 ? 1 : 0
  // no-data can also be a perfectly flat fill colour (white, grey…): detect zero local variance
  const L = new Float64Array((w + 1) * (h + 1)), L2 = new Float64Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = lum(y * w + x), k = (y + 1) * (w + 1) + x + 1
    L[k] = v + L[k - 1] + L[k - w - 1] - L[k - w - 2]
    L2[k] = v * v + L2[k - 1] + L2[k - w - 1] - L2[k - w - 2]
  }
  const r = 3
  for (let y = r; y < h - r; y++) for (let x = r; x < w - r; x++) {
    const a = (y - r) * (w + 1) + x - r, b = (y - r) * (w + 1) + x + r + 1, c = (y + r + 1) * (w + 1) + x - r, d = (y + r + 1) * (w + 1) + x + r + 1
    const n = (2 * r + 1) ** 2
    const mean = (L[d] - L[b] - L[c] + L[a]) / n
    const vr = (L2[d] - L2[b] - L2[c] + L2[a]) / n - mean * mean
    if (vr < 0.5) missing[y * w + x] = 1
  }
  // dilate mask a few px to eat dark fringe
  let m = missing
  for (let k = 0; k < 6; k++) {
    const n = new Uint8Array(m)
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      if (!m[i] && (m[i - 1] || m[i + 1] || m[i - w] || m[i + w])) n[i] = 1
    }
    m = n
  }
  const missFrac = m.reduce((a, b) => a + b, 0) / (w * h)
  if (missFrac < 0.002) return { data, missFrac }
  // valid source block centers (well inside imaged area, avoid extreme latitudes)
  const B = Math.max(32, Math.round(w / 20))
  const srcs = []
  for (let y = Math.round(h * 0.2); y < h * 0.8 - B; y += 4) for (let x = 0; x < w - B; x += 4) {
    let ok = true
    for (let yy = 0; yy < B && ok; yy += 3) for (let xx = 0; xx < B && ok; xx += 3) if (m[(y + yy) * w + x + xx]) ok = false
    if (ok) srcs.push([x, y])
  }
  if (srcs.length === 0) return { data, missFrac }
  // mean colour of valid region for fallback
  const acc = new Float32Array(w * h * 3), wsum = new Float32Array(w * h)
  const step = B >> 1
  let seed = 12345
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
  for (let by = -step; by < h; by += step) for (let bx = -step; bx < w; bx += step) {
    // does this block touch missing?
    let touch = false
    for (let yy = 0; yy < B && !touch; yy += 2) for (let xx = 0; xx < B && !touch; xx += 2) {
      const X = bx + xx, Y = by + yy
      if (X >= 0 && Y >= 0 && X < w && Y < h && m[Y * w + X]) touch = true
    }
    if (!touch) continue
    const [sx, sy] = srcs[Math.floor(rnd() * srcs.length)]
    for (let yy = 0; yy < B; yy++) for (let xx = 0; xx < B; xx++) {
      const X = bx + xx, Y = by + yy
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue
      const wt = Math.sin(Math.PI * (xx + 0.5) / B) * Math.sin(Math.PI * (yy + 0.5) / B)
      const si = ((sy + yy) * w + sx + xx) * ch, di = Y * w + X
      acc[di * 3] += data[si] * wt; acc[di * 3 + 1] += data[si + 1] * wt; acc[di * 3 + 2] += data[si + 2] * wt
      wsum[di] += wt
    }
  }
  // soft mask: blur the binary mask so real data fades into synthesized data
  const R = 6
  const soft = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    let s = 0
    for (let x = -R; x < w + R; x++) {
      const add = x + R < w ? m[y * w + Math.min(w - 1, x + R)] : 0
      const sub = x - R - 1 >= 0 ? m[y * w + x - R - 1] : 0
      s += add - sub
      if (x >= 0 && x < w) soft[y * w + x] = s / (2 * R + 1)
    }
  }
  const out = Buffer.from(data)
  for (let i = 0; i < w * h; i++) {
    const a = m[i] ? 1 : Math.min(1, soft[i] * 1.5)
    if (a <= 0 || wsum[i] <= 0) continue
    for (let c = 0; c < 3; c++) out[i * ch + c] = Math.round(data[i * ch + c] * (1 - a) + (acc[i * 3 + c] / wsum[i]) * a)
  }
  return { data: out, missFrac }
}

async function buildTexture(name, t) {
  let input
  if (t.trek) input = await trekStitch(t.trek.body, t.trek.layer, t.trek.z)
  else input = await download(t.url, `tex/${name}${path.extname(new URL(t.url).pathname) || '.jpg'}`, t.headers)
  if (t.png) {
    await fs.copyFile(input, path.join(TEX, `${name}.png`))
    return
  }
  let img = sharp(input, { limitInputPixels: false }).removeAlpha()
  if (t.size) img = img.resize(t.size[0], t.size[1], { fit: 'fill' })
  let { data, info } = await img.toColourspace('srgb').raw().toBuffer({ resolveWithObject: true })
  const ch = info.channels
  if (ch < 3) {
    const rgb = Buffer.alloc(info.width * info.height * 3)
    for (let i = 0; i < info.width * info.height; i++) rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = data[i * ch]
    data = rgb
  }
  const C = 3
  if (t.fill) {
    const r = synthFill(data, info.width, info.height, C)
    data = r.data
    console.log(`    filled ${(r.missFrac * 100).toFixed(1)}% missing area`)
  }
  if (t.gray || t.tint) {
    const tint = t.tint || [1, 1, 1]
    for (let i = 0; i < data.length; i += 3) {
      const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
      data[i] = Math.min(255, l * tint[0]); data[i + 1] = Math.min(255, l * tint[1]); data[i + 2] = Math.min(255, l * tint[2])
    }
  }
  if (t.haze) {
    const [col, detail] = t.haze
    for (let i = 0; i < data.length; i += 3) {
      const l = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255
      const k = 1 - detail + detail * l * 1.6
      for (let c = 0; c < 3; c++) data[i + c] = Math.min(255, 255 * col[c] * k)
    }
  }
  await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }).jpeg({ quality: 88, mozjpeg: true }).toFile(path.join(TEX, `${name}.jpg`))
}

// ---------- catalogs ----------
const OBL = (23.4392911 * Math.PI) / 180
const eqToEcl = (x, y, z) => [x, y * Math.cos(OBL) + z * Math.sin(OBL), -y * Math.sin(OBL) + z * Math.cos(OBL)]
// galactic (x→GC, y→l=90, z→NGP) basis vectors expressed in equatorial J2000
const GAL = [
  [-0.0548755604, -0.8734370902, -0.4838350155],
  [0.4941094279, -0.444829630, 0.7469822445],
  [-0.867666149, -0.1980763734, 0.4559837762],
]
const galToEq = (x, y, z) => [
  GAL[0][0] * x + GAL[1][0] * y + GAL[2][0] * z,
  GAL[0][1] * x + GAL[1][1] * y + GAL[2][1] * z,
  GAL[0][2] * x + GAL[1][2] * y + GAL[2][2] * z,
]
const radecToVec = (ra, dec) => {
  const a = (ra * Math.PI) / 180, d = (dec * Math.PI) / 180
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]
}

function parseCSV(text, sep = ',') {
  const lines = text.split(/\r?\n/).filter((l) => l.length)
  const head = lines[0].split(sep).map((s) => s.replace(/"/g, '').trim())
  return lines.slice(1).map((l) => {
    const cols = l.split(sep)
    const o = {}
    head.forEach((h, i) => (o[h] = (cols[i] ?? '').replace(/"/g, '').trim()))
    return o
  })
}

// VizieR asu-tsv: comment lines (#), header, units line, dashes line, then data
function parseVizier(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.length && !l.startsWith('#'))
  const head = lines[0].split('\t').map((s) => s.trim())
  return lines.slice(3).map((l) => {
    const cols = l.split('\t')
    const o = {}
    head.forEach((h, i) => (o[h] = (cols[i] ?? '').trim()))
    return o
  })
}
const VIZ = (src, extra = '') => `https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?-source=${src}&-out.max=unlimited&-out.meta=hu&-out.all${extra}`

async function buildStars() {
  const p = await download('https://raw.githubusercontent.com/astronexus/HYG-Database/main/hyg/CURRENT/hygdata_v41.csv', 'cat/hygdata_v41.csv')
  const rows = parseCSV(await fs.readFile(p, 'utf8'))
  const out = []
  const names = []
  for (const r of rows) {
    const d = +r.dist
    if (!(d > 0) || d >= 100000 || r.id === '0') continue
    const [x, y, z] = eqToEcl(+r.x, +r.y, +r.z) // parsecs
    const ci = r.ci === '' ? 0.65 : +r.ci
    out.push(x, y, z, +r.absmag, ci)
    if (r.proper && +r.mag < 2.6) {
      const ids = [r.bayer && r.con ? `${r.bayer} ${r.con}` : '', r.hip ? `HIP ${r.hip}` : '', r.hd ? `HD ${r.hd}` : ''].filter(Boolean).join(' · ')
      names.push([r.proper, x, y, z, +r.absmag, ci, ids, r.spect, +r.lum])
    }
  }
  const f = new Float32Array(out)
  await fs.writeFile(path.join(DATA, 'stars.bin'), Buffer.from(f.buffer))
  await fs.writeFile(path.join(DATA, 'star_names.json'), JSON.stringify(names.map(([n, x, y, z, M, ci, ids, sp, L]) => [n, +x.toFixed(3), +y.toFixed(3), +z.toFixed(3), +M.toFixed(2), +ci.toFixed(3), ids, sp, +L.toPrecision(4)])))
  console.log(`    ${f.length / 5} stars, ${names.length} named`)
}

// Places for labels/search on Earth: country label points from Natural Earth (public domain) and every
// town with >= 5000 inhabitants from GeoNames (CC BY 4.0). minZ = web-map zoom at which a label may show.
async function buildPlaces() {
  const NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/'
  const cp = await download(NE + 'ne_50m_admin_0_countries.geojson', 'cat/ne_countries.json')
  const zp = await download('https://download.geonames.org/export/dump/cities5000.zip', 'cat/cities5000.zip')
  const ip = await download('https://download.geonames.org/export/dump/countryInfo.txt', 'cat/countryInfo.txt')
  const r3 = (x) => +x.toFixed(3)
  const countries = JSON.parse(await fs.readFile(cp, 'utf8')).features.map(({ properties: p }) => [p.NAME, r3(p.LABEL_Y), r3(p.LABEL_X), p.MIN_LABEL, p.POP_EST])
  const cc = {}
  for (const l of (await fs.readFile(ip, 'utf8')).split('\n')) {
    if (!l || l.startsWith('#')) continue
    const f = l.split('\t')
    cc[f[0]] = f[4]
  }
  const { execFileSync } = await import('node:child_process')
  const tsv = execFileSync('unzip', ['-p', zp, 'cities5000.txt'], { maxBuffer: 1 << 28 }).toString('utf8')
  const cities = []
  for (const l of tsv.split('\n')) {
    const f = l.split('\t')
    if (f.length < 15) continue
    const pop = +f[14], code = f[7]
    const cap = code === 'PPLC' ? 1 : 0
    const minZ = Math.max(2.5, 3 + (7 - Math.log10(Math.max(pop, 1000))) * 1.9 - (cap ? 1.5 : code === 'PPLA' ? 0.6 : 0))
    // a few Latin-script alternate names (München, Wien, Firenze…) for search, bigger cities only
    let alt = []
    if (pop >= 100000 && f[3]) {
      const nk = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      const seen = new Set([nk(f[1])])
      for (const a of f[3].split(',')) {
        if (a.length > 24 || !/^[\p{Script=Latin}\s\-'.]+$/u.test(a) || /^[A-Z]{2,4}$/.test(a) || /^(Lungsod|Dakbayan|Bayan|Kota|Syudad|Ciudad de|Gemeente|Stadt|Comune di|Municipio)\b/i.test(a)) continue
        const k = nk(a)
        if (seen.has(k)) continue
        seen.add(k)
        alt.push(a)
        if (alt.length >= (pop >= 500000 ? 40 : 10)) break
      }
    }
    cities.push([f[1], +(+f[4]).toFixed(3), +(+f[5]).toFixed(3), +minZ.toFixed(1), pop, cap, f[8], ...(alt.length ? [alt] : [])])
  }
  cities.sort((a, b) => b[4] - a[4])
  await fs.writeFile(path.join(DATA, 'places.json'), JSON.stringify({ countries, cities, cc }))
  console.log(`    ${countries.length} countries, ${cities.length} cities`)
}

const hms = (s) => { const [h, m, x] = s.split(':').map(Number); return 15 * (h + m / 60 + (x || 0) / 3600) }
const dms = (s) => { const sg = s.trim().startsWith('-') ? -1 : 1; const [d, m, x] = s.replace(/^[+-]/, '').split(':').map(Number); return sg * (d + m / 60 + (x || 0) / 3600) }

// type codes: 0 spiral, 1 elliptical/lenticular, 2 irregular/dwarf
function galType(t) {
  if (!t) return 0
  t = t.trim()
  if (/^(E|S0|dE|dS0|dSph|cE)/.test(t)) return 1
  if (/^(I|dIrr|Irr|BCD|Im|dI|Tdw)/i.test(t)) return 2
  return 0
}

async function buildGalaxies() {
  const C = 299792.458, H0 = 70
  const ngc = parseCSV(await fs.readFile(await download('https://raw.githubusercontent.com/mattiaverga/OpenNGC/master/database_files/NGC.csv', 'cat/NGC.csv'), 'utf8'), ';')
  const ungc = parseVizier(await fs.readFile(await download(VIZ('J/AJ/145/101/catalog', '&-out.add=_RA,_DE'), 'cat/ungc.tsv'), 'utf8'))
  const mcc = parseVizier(await fs.readFile(await download(VIZ('J/AJ/144/4/catalog', '&-out.add=_RA,_DE'), 'cat/mcconnachie.tsv'), 'utf8'))
  const tmrs = parseVizier(await fs.readFile(await download(VIZ('J/ApJS/199/26/table3', '&-out.add=_RA,_DE'), 'cat/2mrs.tsv'), 'utf8'))

  const gal = [] // {name, ra, dec, d(Mpc), maj(arcmin), min, pa, type}
  const near = [] // high-quality distances
  for (const r of mcc) {
    const ra = +(r._RAJ2000 ?? r._RA), dec = +(r._DEJ2000 ?? r._DE), d = +r.D / 1000
    if (!isFinite(ra) || !(d > 0)) continue
    if (r.Name && /Milky Way|^The Galaxy|Canis Major|Sagittarius dSph/i.test(r.Name)) continue
    const R = +r.R1 || 1
    const e = +r.Ell || 0
    near.push({ name: r.Name.trim(), ra, dec, d, maj: 2 * R * 2.5, min: 2 * R * 2.5 * (1 - e), pa: r.PA.trim() === '' ? NaN : +r.PA, type: galType(r.MType), q: 1 })
  }
  for (const r of ungc) {
    const ra = +(r._RAJ2000 ?? r._RA), dec = +(r._DEJ2000 ?? r._DE), d = +r.Dist
    if (!isFinite(ra) || !(d > 0)) continue
    const maj = +r.a26 || 1, i = +r.i
    const q = isFinite(i) && i > 0 ? Math.max(0.15, Math.cos((i * Math.PI) / 180)) : 0.8
    const tt = +r.TT
    near.push({ name: (r.Name || '').trim(), ra, dec, d, maj, min: maj * q, pa: NaN, type: tt <= -1 ? 1 : tt >= 9 ? 2 : 0 })
  }
  // dedupe near (McConnachie first)
  const close = (a, b) => Math.abs(a.dec - b.dec) < 0.05 && Math.abs((a.ra - b.ra) * Math.cos((a.dec * Math.PI) / 180)) < 0.05
  const nearU = []
  for (const g of near) if (!nearU.some((h) => close(g, h))) nearU.push(g)

  for (const r of ngc) {
    if (r.Type !== 'G' && r.Type !== 'GPair' && r.Type !== 'GGroup') continue
    if (!r.RA || !r.Dec) continue
    const ra = hms(r.RA), dec = dms(r.Dec)
    const name = r.M ? `M${+r.M}` : r['Common names'] ? r['Common names'].split(',')[0] : r.Name
    const g = { name, ra, dec, d: NaN, maj: +r.MajAx || 0.5, min: +r.MinAx || +r.MajAx || 0.5, pa: r.PosAng === '' ? NaN : +r.PosAng, type: galType(r.Hubble) }
    const nn = nearU.find((h) => Math.abs(h.dec - dec) < 0.08 && Math.abs((h.ra - ra) * Math.cos((dec * Math.PI) / 180)) < 0.08)
    if (nn) {
      nn.pa = isFinite(g.pa) ? g.pa : nn.pa
      if (g.maj > nn.maj * 0.3) { nn.maj = g.maj; nn.min = g.min }
      if (!/^[A-Z]/.test(nn.name) || nn.name.length > 14 || r.M || r['Common names']) nn.name = name
      nn.ngc = true
      continue
    }
    const z = +r.Redshift
    if (!(z > 0.0015)) continue
    g.d = (z * C) / H0
    gal.push(g)
  }
  // fix-ups: catalog sizes for the Magellanic Clouds are half-light radii; use visible extents
  const SIZE_FIX = { LMC: [645, 550, 170, 'Large Magellanic Cloud'], SMC: [320, 185, 45, 'Small Magellanic Cloud'] }
  for (const g of nearU) {
    const key = /^LMC|Large Magellanic/.test(g.name) ? 'LMC' : /^SMC|Small Magellanic/.test(g.name) ? 'SMC' : null
    if (key) { const f = SIZE_FIX[key]; g.maj = f[0]; g.min = f[1]; g.pa = f[2]; g.name = f[3]; g.type = 2 }
  }
  const all = [...nearU.filter((g) => !/Milky ?Way|^Galaxy$|^MW$/i.test(g.name)), ...gal]
  // pack: ecliptic unit vec * d (Mpc), maj (arcmin), min, pa, type
  const num = [], names = []
  for (const g of all) {
    const [x, y, z] = eqToEcl(...radecToVec(g.ra, g.dec))
    num.push(+(x * g.d).toFixed(5), +(y * g.d).toFixed(5), +(z * g.d).toFixed(5), +g.ra.toFixed(5), +g.dec.toFixed(5), +g.maj.toFixed(2), +g.min.toFixed(2), isFinite(g.pa) ? g.pa : -1, g.type)
    names.push(g.name)
  }
  await fs.writeFile(path.join(DATA, 'galaxies.json'), JSON.stringify({ stride: 9, num, names }))
  // 2MRS large-scale structure points (cz -> distance)
  const pts = []
  for (const r of tmrs) {
    const ra = +(r._RAJ2000 ?? r._RA), dec = +(r._DEJ2000 ?? r._DE), cz = +r.cz
    if (!isFinite(ra) || !(cz > 300)) continue
    const d = cz / H0
    const [x, y, z] = eqToEcl(...radecToVec(ra, dec))
    pts.push(x * d, y * d, z * d)
  }
  await fs.writeFile(path.join(DATA, 'lss.bin'), Buffer.from(new Float32Array(pts).buffer))
  console.log(`    ${all.length} galaxies (${nearU.length} with direct distances), ${pts.length / 3} 2MRS points`)
}

// Nebulae with hand-curated distances (pc) and angular size (arcmin)
const NEBULAE = [
  ['Orion Nebula (M42)', '05:35:17', '-05:23:28', 412, 85], ['Lagoon (M8)', '18:03:37', '-24:23:12', 1250, 90],
  ['Eagle (M16)', '18:18:48', '-13:49:00', 1740, 35], ['Omega (M17)', '18:20:26', '-16:10:36', 1600, 40],
  ['Trifid (M20)', '18:02:23', '-23:01:48', 1500, 28], ['Crab (M1)', '05:34:32', '+22:00:52', 2000, 7],
  ['Dumbbell (M27)', '19:59:36', '+22:43:16', 385, 8], ['Ring (M57)', '18:53:35', '+33:01:45', 790, 1.5],
  ['Helix', '22:29:38', '-20:50:14', 200, 25], ['Carina Nebula', '10:45:08', '-59:52:04', 2300, 120],
  ['Rosette', '06:33:45', '+04:59:54', 1600, 80], ['North America', '20:59:17', '+44:31:44', 800, 120],
  ['Pleiades (M45)', '03:47:00', '+24:07:00', 136, 110], ['Horsehead / Flame', '05:41:00', '-02:20:00', 420, 60],
  ['Owl (M97)', '11:14:48', '+55:01:08', 620, 3.4], ['Veil', '20:51:00', '+30:40:00', 735, 180],
  ['Tarantula', '05:38:38', '-69:05:42', 49970, 40], ['Heart', '02:33:22', '+61:26:36', 2300, 150],
  ['Cat\'s Eye', '17:58:33', '+66:37:59', 1000, 0.6], ['Pelican', '20:50:48', '+44:20:59', 800, 60],
  ['Soul', '02:51:00', '+60:25:00', 2000, 150], ['Pillars (Cone, NGC 2264)', '06:41:06', '+09:53:00', 760, 40],
  ['Rho Ophiuchi', '16:25:35', '-23:26:50', 140, 240], ['Witch Head', '05:02:00', '-07:54:00', 270, 180],
  ['Bubble (NGC 7635)', '23:20:48', '+61:12:06', 2400, 15], ['Eta Carinae / Keyhole', '10:44:19', '-59:53:21', 2300, 20],
]

async function buildNebulae() {
  const out = NEBULAE.map(([name, ra, dec, d, size]) => {
    const r = hms(ra), de = dms(dec)
    const [x, y, z] = eqToEcl(...radecToVec(r, de))
    return { name, ra: r, dec: de, x: x * d, y: y * d, z: z * d, size }
  })
  // open clusters (Cantat-Gaudin 2020): galactic XYZ in pc, heliocentric
  const cg = parseVizier(await fs.readFile(await download(VIZ('J/A+A/640/A1/table1'), 'cat/cantat.tsv'), 'utf8'))
  const cl = []
  for (const r of cg) {
    const X = +r.X, Y = +r.Y, Z = +r.Z
    if (!isFinite(X)) continue
    const [ex, ey, ez] = eqToEcl(...galToEq(X, Y, Z))
    cl.push(+ex.toFixed(1), +ey.toFixed(1), +ez.toFixed(1), +(+r.nbstars07 || 20))
  }
  await fs.writeFile(path.join(DATA, 'nebulae.json'), JSON.stringify({ nebulae: out, clusters: cl }))
  console.log(`    ${out.length} nebulae, ${cl.length / 4} clusters`)
}

// ---------- main ----------
await fs.mkdir(TEX, { recursive: true })
await fs.mkdir(DATA, { recursive: true })
await fs.mkdir(CACHE, { recursive: true })
const failures = []
for (const [name, t] of Object.entries(TEXTURES)) {
  if (!want(name)) continue
  console.log(`tex ${name}`)
  try { await buildTexture(name, t) } catch (e) { failures.push(name); console.error(`  ✗ ${name}: ${e.message}`) }
}
for (const [name, fn] of [['stars', buildStars], ['galaxies', buildGalaxies], ['nebulae', buildNebulae], ['places', buildPlaces]]) {
  if (!want(name)) continue
  console.log(`data ${name}`)
  try { await fn() } catch (e) { failures.push(name); console.error(`  ✗ ${name}: ${e.stack}`) }
}
console.log(failures.length ? `\nFAILED: ${failures.join(', ')}` : '\nall assets ok')
