// Name search over everything the viewer knows: bodies, stars, nebulae, galaxies, countries, cities.
// Items: { name, sub, w (importance), go() -> fly/select target }. Ranked by match quality, then importance.

const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
let items = [], keys = [], compact = []

export function setSearchItems(list) {
  items = list
  keys = list.map((it) => norm(it.name))
  compact = keys.map((k) => k.replace(/\s+/g, '')) // so "ngc 5253" finds "NGC5253" and vice versa
}

export function search(q, max = 40) {
  q = norm(q.trim())
  if (!q) return []
  const qc = q.replace(/\s+/g, '')
  const digits = /\d/.test(q) // space-insensitive matching only for catalogue ids
  const hits = []
  for (let i = 0; i < items.length; i++) {
    let k = keys[i], at = k.indexOf(q)
    if (at < 0) { if (!digits) continue; k = compact[i]; at = k.indexOf(qc); if (at < 0) continue }
    // match quality (exact > prefix > word start > anywhere) blended with importance (log weight)
    const miss = k === q || k === qc ? 0 : at === 0 ? 1.2 : /[\s\-'(]/.test(k[at - 1]) ? 2.5 : 4.5
    hits.push([Math.log10(items[i].w + 10) - miss, items[i]])
  }
  hits.sort((a, b) => b[0] - a[0])
  // drop exact duplicates (same name + subtitle)
  const seen = new Set(), out = []
  for (const [, it] of hits) {
    const key = it.id || it.name + '|' + it.sub // aliases of one place share an id
    if (seen.has(key)) continue
    seen.add(key)
    out.push(it)
    if (out.length >= max) break
  }
  return out
}
