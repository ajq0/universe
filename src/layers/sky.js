// Real all-sky photo (ESO/S. Brunier, galactic equirect) as background at infinity. Only valid
// near the Sun, so it fades out as you travel into the galaxy.
import * as THREE from 'three'
import { GAL_X, GAL_Y, GAL_Z, PC } from '../consts.js'
import { STATE } from '../sim/orbits.js'
import { smooth } from './planets.js'

const vert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
}`
const frag = /* glsl */ `
uniform sampler2D tex;
uniform mat3 toGal;
uniform float gain;
varying vec3 vDir;
void main() {
  vec3 g = toGal * normalize(vDir);
  float l = atan(g.y, g.x);
  float b = asin(clamp(g.z, -1.0, 1.0));
  vec2 uv = vec2(fract(0.5 - l / 6.28318530718), 0.5 + b / 3.14159265359);
  vec3 c = texture2D(tex, uv).rgb;
  c = max(c - 0.035, 0.0) * 0.6;
  gl_FragColor = vec4(c * gain, 1.0);
  #include <colorspace_fragment>
}`

export function createSky(scene) {
  const tex = new THREE.TextureLoader().load('assets/tex/milkyway_pano.jpg')
  tex.colorSpace = THREE.SRGBColorSpace
  tex.generateMipmaps = false
  tex.minFilter = THREE.LinearFilter
  // world → galactic: rows are galactic axes
  const toGal = new THREE.Matrix3().set(GAL_X.x, GAL_X.y, GAL_X.z, GAL_Y.x, GAL_Y.y, GAL_Y.z, GAL_Z.x, GAL_Z.y, GAL_Z.z)
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, side: THREE.BackSide, depthWrite: false, depthTest: false,
    uniforms: { tex: { value: tex }, toGal: { value: toGal }, gain: { value: 1 } },
  }))
  mesh.frustumCulled = false
  mesh.renderOrder = -1000
  scene.add(mesh)
  function update(view) {
    const d = view.camPos.distanceTo(STATE.sun.pos)
    const g = (1 - smooth(20 * PC, 800 * PC, d)) * view.skyDim * view.settings.gain.sky
    mesh.material.uniforms.gain.value = g
    mesh.visible = g > 0.002
  }
  return { update }
}
