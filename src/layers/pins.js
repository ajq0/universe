// Pins: stored in localStorage as { id, body, lat, lon, name } (radians). Drawn as DOM markers that are
// always visible: dimmed when behind the planet, clamped to the screen edge when off-screen.
import * as THREE from 'three'
import { STATE } from '../sim/orbits.js'

const KEY = 'universe.pins'
export let pins = []
try { pins = JSON.parse(localStorage.getItem(KEY) || '[]') } catch { pins = [] }
const listeners = []
export const onPinsChange = (fn) => listeners.push(fn)
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(pins)) } catch {} ; listeners.forEach((f) => f()) }

export function addPin(body, lat, lon) {
  const n = pins.filter((p) => p.body === body).length + 1
  const name = `${STATE[body].body.name} pin ${n}`
  pins.push({ id: Date.now().toString(36), body, lat, lon, name })
  save()
}
export function removePin(id) { pins = pins.filter((p) => p.id !== id); save() }
export function renamePin(id, name) { const p = pins.find((q) => q.id === id); if (p) { p.name = name; save() } }

export function pinWorld(p, k = 1) {
  const s = STATE[p.body]
  const local = new THREE.Vector3(Math.cos(p.lat) * Math.cos(p.lon), Math.cos(p.lat) * Math.sin(p.lon), Math.sin(p.lat))
  const n = local.clone().applyQuaternion(s.quat)
  const pos = new THREE.Vector3(local.x * s.radii[0], local.y * s.radii[1], local.z * s.radii[2]).multiplyScalar(k).applyQuaternion(s.quat).add(s.pos)
  return { pos, n }
}

// Zoomed out, pins merge: onto their body's centre once the body is small on screen, and onto the Sun once
// the body is no longer distinguishable from it (so they sit still instead of jittering with the planets).
export function createPinLayer(container) {
  const els = new Map()
  function update(view) {
    const groups = new Map()
    const relSun = STATE.sun.pos.clone().sub(view.camPos)
    for (const p of pins) {
      const s = STATE[p.body]
      const rel = s.pos.clone().sub(view.camPos)
      const sepSun = p.body === 'sun' ? 0 : rel.angleTo(relSun) * view.pxPerRad
      let key, pos, n = null
      if (p.body !== 'sun' && sepSun < 14) { key = 'sun'; pos = STATE.sun.pos.clone() }
      else if ((s.dispPx || 0) < 18) { key = 'b:' + p.body; pos = s.pos.clone() }
      else { key = p.id; ({ pos, n } = pinWorld(p, s.k || 1)) }
      const g = groups.get(key) || { pos, n, list: [] }
      g.list.push(p)
      groups.set(key, g)
    }
    for (const [key, g] of groups) {
      let el = els.get(key)
      if (!el) {
        el = document.createElement('div')
        el.className = 'pin'
        el.innerHTML = '<div class="pin-dot"></div><div class="pin-name"></div>'
        container.appendChild(el)
        els.set(key, el)
      }
      const txt = g.list.length === 1 ? g.list[0].name : `${g.list.length} pins`
      if (el._t !== txt) el.querySelector('.pin-name').textContent = el._t = txt
      const rel = g.pos.sub(view.camPos)
      const back = g.n ? g.n.dot(rel) > 0 : false // surface normal facing away from camera → far side
      let s = view.project(rel)
      let edge = false
      const m = 18
      if (s.z <= 0 || s.x < m || s.y < m || s.x > view.w - m || s.y > view.h - m) {
        // clamp to edge in the direction of the pin
        const v = rel.clone().applyQuaternion(view.camQuatInv)
        let dx = v.x, dy = -v.y
        if (v.z > 0) { dx = -dx; dy = -dy }
        const cx = view.w / 2, cy = view.h / 2
        const k = Math.min((cx - m) / Math.max(Math.abs(dx), 1e-9), (cy - m) / Math.max(Math.abs(dy), 1e-9))
        s = { x: cx + dx * k, y: cy + dy * k }
        edge = true
      }
      el.style.transform = `translate(${s.x}px, ${s.y}px)`
      el.classList.toggle('back', back && !edge)
      el.classList.toggle('edge', edge)
      el.classList.toggle('cluster', !g.n)
    }
    for (const [key, el] of els) if (!groups.has(key)) { el.remove(); els.delete(key) }
  }
  return { update }
}
