/**
 * Cloth flags in a realm's heraldry: the field in the primary colour, the game-icons.net icon (CC BY 3.0)
 * in the secondary. The cloth ripples in the wind in the vertex shader.
 */
import * as THREE from 'three'
import { asset } from '../campaign/assets'
import type { Heraldry } from '../campaign/types'

/** Shared by every flag: seconds, for the ripple. */
export const flagTime = { value: 0 }

const iconPaths = new Map<string, Promise<Path2D | null>>()

/** The icon's path, from its SVG (the importer leaves one path, numbers and commands only). */
function iconPath(icon: string): Promise<Path2D | null> {
  let p = iconPaths.get(icon)
  if (!p) {
    p = fetch(asset(`game-icons/${icon}.svg`))
      .then((r) => (r.ok ? r.text() : ''))
      .then((svg) => {
        const d = /\sd="([^"]+)"/.exec(svg)?.[1]
        return d ? new Path2D(d) : null
      })
      .catch(() => null)
    iconPaths.set(icon, p)
  }
  return p
}

const textures = new Map<string, THREE.CanvasTexture>()

/** The flag's face, drawn once per heraldry and shared. */
export function flagTexture(h: Heraldry): THREE.CanvasTexture {
  const k = `${h.primary}|${h.secondary}|${h.icon}`
  let tex = textures.get(k)
  if (tex) return tex
  const canvas = document.createElement('canvas')
  canvas.width = 384
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const paintField = () => {
    ctx.fillStyle = h.primary
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    // a band of the secondary colour along the hoist, as on a painted standard
    ctx.fillStyle = h.secondary
    ctx.fillRect(0, 0, 18, canvas.height)
  }
  paintField()
  tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.userData.shared = true
  textures.set(k, tex)
  const t = tex
  void iconPath(h.icon).then((path) => {
    if (!path) return
    paintField()
    const size = 200
    ctx.save()
    ctx.translate((canvas.width + 18 - size) / 2, (canvas.height - size) / 2)
    ctx.scale(size / 512, size / 512)
    ctx.fillStyle = h.secondary
    ctx.fill(path)
    ctx.restore()
    t.needsUpdate = true
  })
  return tex
}

/** Flag cloth: width w, height h, hoisted at x = 0. Shared geometry per size. */
function clothGeometry(w: number, h: number): THREE.PlaneGeometry {
  const g = new THREE.PlaneGeometry(w, h, 18, 8)
  g.translate(w / 2, 0, 0)
  return g
}

function clothMaterial(tex: THREE.Texture, width: number, phase: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, side: THREE.DoubleSide })
  m.customProgramCacheKey = () => 'hexton-flag-v1'
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uFlagTime = flagTime
    shader.uniforms.uFlagW = { value: width }
    shader.uniforms.uFlagPhase = { value: phase }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uFlagTime;
uniform float uFlagW;
uniform float uFlagPhase;
float hxWave(float x, float y) {
  float k = x / uFlagW;                        // 0 at the pole, 1 at the fly
  float t = uFlagTime * 3.2 + uFlagPhase;
  return k * (0.11 * sin(k * 7.0 - t) + 0.04 * sin(k * 13.0 + y * 9.0 - t * 1.7)) * uFlagW;
}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
{
  float e = uFlagW * 0.02;
  float dzdx = (hxWave(position.x + e, position.y) - hxWave(position.x - e, position.y)) / (2.0 * e);
  float dzdy = (hxWave(position.x, position.y + e) - hxWave(position.x, position.y - e)) / (2.0 * e);
  objectNormal = normalize(vec3(-dzdx, -dzdy, 1.0));
}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
transformed.z += hxWave(position.x, position.y);
transformed.y -= (position.x / uFlagW) * (position.x / uFlagW) * uFlagW * 0.08;   // the fly sags`,
      )
  }
  return m
}

const poleMaterial = new THREE.MeshStandardMaterial({ color: 0x2b2118, roughness: 0.7, metalness: 0.2 })
const finialMaterial = new THREE.MeshStandardMaterial({ color: 0xb08a3e, roughness: 0.35, metalness: 0.8 })
poleMaterial.userData.shared = true
finialMaterial.userData.shared = true

/**
 * A flag on a pole, `height` tall, cloth in the heraldry. The cloth faces the wind (+x, westerly);
 * `phase` keeps neighbouring flags from waving in step.
 */
export function makeClothFlag(h: Heraldry, height: number, phase: number): THREE.Group {
  const g = new THREE.Group()
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, height, 6).translate(0, height / 2, 0), poleMaterial)
  pole.castShadow = true
  g.add(pole)
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), finialMaterial)
  finial.position.y = height + 0.01
  g.add(finial)
  const w = height * 0.62
  const ht = height * 0.4
  const cloth = new THREE.Mesh(clothGeometry(w, ht), clothMaterial(flagTexture(h), w, phase))
  cloth.position.set(0.008, height - ht / 2 - 0.01, 0)
  cloth.castShadow = true
  g.add(cloth)
  return g
}
