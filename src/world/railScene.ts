import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

/**
 * The near rim of the war table, modelled (docs/CRITIQUE-2.md, problem 6): the oak board, the season dial
 * with a needle that swings, the round lamps, the realms' shields, the toggle switches, the gazette
 * printer and the furnace are real objects under real lights: the illusion's glow falling from the far
 * side, the furnace, and the lamps that mark the round and whose turn it is, which light the wood.
 *
 * It is a second small scene drawn behind the rail's DOM. The DOM keeps every word, hit target, tooltip
 * and focus ring; its painted instruments are made invisible (index.css, `.rail.modelled`) and this scene
 * reads where each one lies, and its state, from the DOM itself, so the two cannot drift apart. Looks only.
 */

/** How far the camera leans from straight down: enough to see the near side of each instrument. */
const TILT = THREE.MathUtils.degToRad(15)
/** The scene is drawn this far above the rail too: the furnace stands proud of it. */
export const RAIL_OVERHANG = 44

function roundedRect(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape()
  const x = -w / 2
  const y = -h / 2
  r = Math.min(r, w / 2, h / 2)
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r)
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r)
  s.quadraticCurveTo(x, y, x + r, y)
  return s
}

/** A toothed wheel, as a shape to extrude. */
function gearShape(teeth: number, root: number, tip: number, hole: number): THREE.Shape {
  const s = new THREE.Shape()
  const step = (Math.PI * 2) / teeth
  for (let i = 0; i < teeth; i++) {
    const a = i * step
    const pts: [number, number][] = [
      [root, a],
      [root, a + step * 0.22],
      [tip, a + step * 0.34],
      [tip, a + step * 0.66],
      [root, a + step * 0.78],
    ]
    for (const [r, t] of pts) {
      const x = Math.cos(t) * r
      const y = Math.sin(t) * r
      if (i === 0 && r === root && t === a) s.moveTo(x, y)
      else s.lineTo(x, y)
    }
  }
  s.closePath()
  if (hole > 0) s.holes.push(new THREE.Path().absarc(0, 0, hole, 0, Math.PI * 2, true))
  return s
}

function ring(outer: number, inner: number): THREE.Shape {
  const s = new THREE.Shape().absarc(0, 0, outer, 0, Math.PI * 2, false)
  s.holes.push(new THREE.Path().absarc(0, 0, inner, 0, Math.PI * 2, true))
  return s
}

const extrude = (shape: THREE.Shape, depth: number, bevel = 0.8) =>
  new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 24 })

/** Oiled oak for the board: long grain along the rail. */
function woodTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 256
  const g = c.getContext('2d')!
  const grad = g.createLinearGradient(0, 0, 0, 256)
  grad.addColorStop(0, '#70391a')
  grad.addColorStop(0.2, '#5e2e14')
  grad.addColorStop(0.7, '#4c230e')
  grad.addColorStop(1, '#3a190a')
  g.fillStyle = grad
  g.fillRect(0, 0, 1024, 256)
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  for (let i = 0; i < 1500; i++) {
    const y = rnd() * 256
    const len = 160 + rnd() * 900
    const x = rnd() * 1024
    const dark = rnd() < 0.62
    g.strokeStyle = dark ? `rgba(18,8,2,${0.03 + rnd() * 0.08})` : `rgba(236,170,104,${0.02 + rnd() * 0.05})`
    g.lineWidth = 0.5 + rnd() * 1.6
    const wave = (rnd() - 0.5) * 7
    for (const dx of [0, -1024]) {
      g.beginPath()
      g.moveTo(x + dx, y)
      g.bezierCurveTo(x + dx + len * 0.3, y + wave, x + dx + len * 0.7, y - wave, x + dx + len, y + wave * 0.4)
      g.stroke()
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  return t
}

/** The dial's enamel face: four seasons, twelve month marks. */
function dialTexture(): THREE.CanvasTexture {
  const n = 256
  const c = document.createElement('canvas')
  c.width = c.height = n
  const g = c.getContext('2d')!
  g.translate(n / 2, n / 2)
  const R = n / 2 - 2
  const seasons: [string, string][] = [
    ['#263f1e', 'Spr'],
    ['#5a4512', 'Sum'],
    ['#57200e', 'Aut'],
    ['#1c2e44', 'Win'],
  ]
  seasons.forEach(([colour, label], i) => {
    const a0 = ((i * 90 - 90) * Math.PI) / 180
    const a1 = (i * 90 * Math.PI) / 180
    g.beginPath()
    g.moveTo(0, 0)
    g.arc(0, 0, R, a0, a1)
    g.closePath()
    g.fillStyle = colour
    g.fill()
    g.strokeStyle = '#b8944c'
    g.lineWidth = 2
    g.stroke()
    const am = (a0 + a1) / 2
    g.fillStyle = '#e9d195'
    g.font = '700 30px "Grenze Gotisch", Oswald, serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(label, Math.cos(am) * R * 0.62, Math.sin(am) * R * 0.62)
  })
  for (let i = 0; i < 12; i++) {
    const a = ((i * 30 - 90) * Math.PI) / 180
    g.beginPath()
    g.moveTo(Math.cos(a) * R * 0.85, Math.sin(a) * R * 0.85)
    g.lineTo(Math.cos(a) * R, Math.sin(a) * R)
    g.strokeStyle = '#d6b566'
    g.lineWidth = i % 3 ? 2 : 5
    g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

/** Tarnish for the cast pieces: blotches of dark and a little verdigris, so brass reads as old metal. */
function patinaTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#c4b08a'
  g.fillRect(0, 0, 256, 256)
  let seed = 11
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  for (let i = 0; i < 520; i++) {
    const x = rnd() * 256
    const y = rnd() * 256
    const r = 3 + rnd() * 26
    const green = rnd() < 0.16
    const light = rnd() < 0.3
    const grad = g.createRadialGradient(x, y, 0, x, y, r)
    const a = 0.05 + rnd() * 0.16
    grad.addColorStop(0, green ? `rgba(70,120,96,${a})` : light ? `rgba(255,240,200,${a})` : `rgba(20,12,4,${a * 1.5})`)
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = grad
    for (const dx of [0, -256, 256]) for (const dy of [0, -256, 256]) g.fillRect(x - r + dx, y - r + dy, r * 2, r * 2)
  }
  for (let i = 0; i < 900; i++) {
    g.strokeStyle = `rgba(15,8,2,${0.03 + rnd() * 0.07})`
    g.lineWidth = 0.6
    const x = rnd() * 256
    const y = rnd() * 256
    const a = rnd() * 6.283
    const l = 4 + rnd() * 22
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l)
    g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(1 / 70, 1 / 70)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

const FIRE = {
  fire: [new THREE.Color(1.5, 0.92, 0.34), new THREE.Color(0.95, 0.3, 0.04), new THREE.Color(0.16, 0.02, 0.0)],
  cold: [new THREE.Color(1.2, 1.35, 1.5), new THREE.Color(0.5, 0.8, 1.15), new THREE.Color(0.08, 0.2, 0.4)],
  dark: [new THREE.Color(0.2, 0.15, 0.11), new THREE.Color(0.09, 0.07, 0.05), new THREE.Color(0.02, 0.015, 0.01)],
} as const
type Mood = keyof typeof FIRE

interface Item {
  obj: THREE.Object3D
  /** anything the kind keeps between frames */
  state: Record<string, unknown>
}

interface Kind {
  selector: string
  make: (el: Element) => Item
  /** `at` is the element's box in the scene: centre x, centre y, width, height */
  update: (item: Item, el: Element, at: { x: number; y: number; w: number; h: number }, dt: number, t: number) => void
}

export class RailScene {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 4000)
  private readonly key = new THREE.DirectionalLight(0xffe2b8, 2.2)
  private readonly furnaceLight = new THREE.PointLight(0xff8a30, 0, 520, 1.5)
  private readonly turnLight = new THREE.PointLight(0xffa050, 0, 160, 1.4)
  private readonly roundLight = new THREE.PointLight(0xffa050, 0, 110, 1.4)
  private readonly board: THREE.Mesh
  private readonly strip: THREE.Mesh
  private readonly wood = woodTexture()
  private readonly patina = patinaTexture()
  private readonly brass = new THREE.MeshStandardMaterial({ color: 0xb07a2c, metalness: 0.9, roughness: 0.36 })
  /** Cast bronze, tarnished: the bezels, frames and gears. */
  private readonly aged = new THREE.MeshStandardMaterial({ color: 0x9a6a22, map: this.patina, roughnessMap: this.patina, bumpMap: this.patina, bumpScale: 0.5, metalness: 0.92, roughness: 0.62 })
  private readonly darkBrass = new THREE.MeshStandardMaterial({ color: 0x5e4520, metalness: 0.9, roughness: 0.5 })
  private readonly iron = new THREE.MeshStandardMaterial({ color: 0x2a2724, map: this.patina, bumpMap: this.patina, bumpScale: 0.7, metalness: 0.8, roughness: 0.66 })
  private readonly pit = new THREE.MeshStandardMaterial({ color: 0x0a0806, metalness: 0, roughness: 0.95 })
  private readonly glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.06, roughness: 0.04, metalness: 0, clearcoat: 1, depthWrite: false })
  private readonly items = new Map<Element, { kind: Kind; item: Item }>()
  private readonly kinds: Kind[]
  private readonly tmp = new THREE.Color()
  private raf = 0
  private last = 0
  private frame = 0
  private w = 0
  private h = 0
  private disposed = false
  private turnOn = false
  private lastSet = 0
  private roundOn = false

  constructor(
    private readonly canvas: HTMLCanvasElement,
    /** the rail's DOM: where everything lies and what state it is in */
    private readonly rail: HTMLElement,
    /** the illusion's light on the rim: fills `out` with its colour, returns a lightning flash 0..1 */
    private readonly illusion: (out: THREE.Color) => number,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.0
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environmentIntensity = 0.3
    pmrem.dispose()

    this.scene.add(new THREE.HemisphereLight(0xffb878, 0x1a0c04, 0.16))
    this.key.castShadow = true
    this.key.shadow.mapSize.set(2048, 1024)
    this.key.shadow.bias = -0.0008
    this.key.shadow.normalBias = 0.6
    this.key.shadow.radius = 5
    this.scene.add(this.key, this.key.target, this.furnaceLight, this.turnLight, this.roundLight)

    this.board = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xa8744a, map: this.wood, bumpMap: this.wood, bumpScale: 0.6, roughness: 0.92, metalness: 0, envMapIntensity: 0 }))
    this.board.receiveShadow = true
    // the brass edge where the rim meets the table top
    this.strip = new THREE.Mesh(new THREE.BoxGeometry(1, 5, 4), this.brass)
    this.strip.castShadow = true
    this.scene.add(this.board, this.strip)

    this.kinds = [this.wells(), this.dial(), this.bulbs(), this.shields(), this.switches(), this.printer(), this.furnace()]
    this.rail.classList.add('modelled')
    this.raf = requestAnimationFrame(this.loop)
  }

  // ------------------------------------------------------------------ the instruments

  /** The recesses the lamps and shields sit in: a dark floor in a brass frame. */
  private wells(): Kind {
    return {
      selector: '.track.well, .realms.well',
      make: () => ({ obj: new THREE.Group(), state: { size: '' } }),
      update: (item, _el, at) => {
        const size = `${Math.round(at.w)}x${Math.round(at.h)}`
        if (item.state.size !== size) {
          item.state.size = size
          for (const o of [...item.obj.children]) {
            item.obj.remove(o)
            ;(o as THREE.Mesh).geometry.dispose()
          }
          const r = Math.min(12, at.h / 2)
          const floor = new THREE.Mesh(new THREE.ShapeGeometry(roundedRect(at.w, at.h, r)), this.pit)
          floor.position.z = 0.4
          floor.receiveShadow = true
          const outer = roundedRect(at.w + 6, at.h + 6, r + 3)
          outer.holes.push(roundedRect(at.w, at.h, r))
          const frame = new THREE.Mesh(extrude(outer, 3.2, 0.7), this.aged)
          frame.castShadow = true
          frame.receiveShadow = true
          item.obj.add(floor, frame)
        }
        item.obj.position.set(at.x, at.y, 0)
      },
    }
  }

  private dial(): Kind {
    const face = dialTexture()
    void document.fonts?.ready.then(() => {
      face.image = dialTexture().image
      face.needsUpdate = true
    })
    return {
      selector: '.dial',
      make: () => {
        const g = new THREE.Group()
        const bezel = new THREE.Mesh(extrude(gearShape(60, 46, 48.5, 38), 7, 1), this.aged)
        bezel.castShadow = true
        bezel.receiveShadow = true
        const enamel = new THREE.Mesh(new THREE.CircleGeometry(38.5, 64), new THREE.MeshStandardMaterial({ map: face, roughness: 0.5, metalness: 0 }))
        enamel.position.z = 2.5
        enamel.receiveShadow = true
        const needle = new THREE.Group()
        const blade = new THREE.Shape()
        blade.moveTo(-2.4, -6)
        blade.lineTo(0, 33)
        blade.lineTo(2.4, -6)
        blade.closePath()
        const hand = new THREE.Mesh(extrude(blade, 1, 0.3), new THREE.MeshStandardMaterial({ color: 0xf0dca4, metalness: 0.9, roughness: 0.22, emissive: 0x6a4a14, emissiveIntensity: 0.5 }))
        hand.castShadow = true
        const hub = new THREE.Mesh(new THREE.SphereGeometry(5, 20, 14), this.brass)
        hub.scale.z = 0.6
        hub.position.z = 1.5
        hub.castShadow = true
        needle.add(hand, hub)
        needle.position.z = 5
        const dome = new THREE.Mesh(new THREE.SphereGeometry(38, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), this.glass)
        dome.scale.z = 0.24
        dome.position.z = 5
        g.add(bezel, enamel, needle, dome)
        return { obj: g, state: { needle, angle: null as number | null, vel: 0 } }
      },
      update: (item, el, at, dt) => {
        item.obj.position.set(at.x, at.y, 0)
        item.obj.scale.setScalar(at.w / 100)
        // the needle swings to the calendar's phase on a spring, and overshoots a little
        const want = -Number((el as HTMLElement).dataset.phase ?? 0) * Math.PI * 2
        const s = item.state as { needle: THREE.Group; angle: number | null; vel: number }
        if (s.angle === null) s.angle = want
        // go the short way round the year's end
        let d = want - s.angle
        d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2
        s.vel += (d * 26 - s.vel * 4.2) * dt
        s.angle += s.vel * dt
        s.needle.rotation.z = s.angle
      },
    }
  }

  private bulbs(): Kind {
    const globe = new THREE.SphereGeometry(4.2, 18, 12)
    const collar = new THREE.TorusGeometry(5, 1.2, 8, 24)
    return {
      selector: '.bulb',
      make: () => {
        const g = new THREE.Group()
        const c = new THREE.Mesh(collar, this.brass)
        c.position.z = 1
        c.castShadow = true
        const mat = new THREE.MeshStandardMaterial({ color: 0x2a221a, roughness: 0.25, metalness: 0, emissive: new THREE.Color(1, 0.55, 0.18), emissiveIntensity: 0 })
        const b = new THREE.Mesh(globe, mat)
        b.position.z = 2.6
        g.add(c, b)
        return { obj: g, state: { mat, glow: 0 } }
      },
      update: (item, el, at, dt, t) => {
        item.obj.position.set(at.x, at.y, 0.4)
        item.obj.scale.setScalar(at.w / 10)
        const now = el.classList.contains('now')
        const want = now ? 3.2 + 0.4 * Math.sin(t * 3.1) : el.classList.contains('on') ? 1.5 : 0
        const s = item.state as { mat: THREE.MeshStandardMaterial; glow: number }
        s.glow += (want - s.glow) * Math.min(1, dt * 5)
        s.mat.emissiveIntensity = s.glow
        if (now) {
          this.roundLight.position.set(at.x, at.y, 16)
          this.roundOn = true
        }
      },
    }
  }

  /** A realm's shield: its colours and charge on a brass-bound heater, and a lamp over the one to move. */
  private shields(): Kind {
    const heater = (inset: number) => {
      // the shield of Heraldry.tsx (34 x 40, y down), about its centre, y up
      const s = new THREE.Shape()
      const k = (34 - inset * 2) / 34
      const p = (x: number, y: number): [number, number] => [(x - 17) * k, (20 - y) * k]
      s.moveTo(...p(2, 2))
      s.lineTo(...p(32, 2))
      s.lineTo(...p(32, 20))
      s.bezierCurveTo(...p(32, 30), ...p(24, 36), ...p(17, 39))
      s.bezierCurveTo(...p(10, 36), ...p(2, 30), ...p(2, 20))
      s.closePath()
      return s
    }
    const backGeo = extrude(heater(0), 2.4, 0.9)
    const faceGeo = new THREE.ShapeGeometry(heater(2.6), 20)
    // the face's texture is laid over the shield's whole box
    const uv = faceGeo.getAttribute('uv')
    const pos = faceGeo.getAttribute('position')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 34 + 0.5, pos.getY(i) / 40 + 0.5)
    const lampGeo = new THREE.SphereGeometry(3.4, 14, 10)
    const paint = (canvas: HTMLCanvasElement, primary: string, secondary: string, icon: HTMLImageElement | null) => {
      const g = canvas.getContext('2d')!
      g.globalCompositeOperation = 'source-over'
      g.fillStyle = primary
      g.fillRect(0, 0, 136, 160)
      const sheen = g.createLinearGradient(0, 0, 0, 160)
      sheen.addColorStop(0, 'rgba(255,255,255,0.20)')
      sheen.addColorStop(0.35, 'rgba(255,255,255,0)')
      sheen.addColorStop(1, 'rgba(0,0,0,0.28)')
      g.fillStyle = sheen
      g.fillRect(0, 0, 136, 160)
      if (icon) {
        const tint = document.createElement('canvas')
        tint.width = tint.height = 84
        const tg = tint.getContext('2d')!
        tg.drawImage(icon, 0, 0, 84, 84)
        tg.globalCompositeOperation = 'source-in'
        tg.fillStyle = secondary
        tg.fillRect(0, 0, 84, 84)
        g.drawImage(tint, 26, 26)
      }
    }
    return {
      selector: '.rs',
      make: () => {
        const g = new THREE.Group()
        const back = new THREE.Mesh(backGeo, this.brass)
        back.castShadow = true
        const canvas = document.createElement('canvas')
        canvas.width = 136
        canvas.height = 160
        const tex = new THREE.CanvasTexture(canvas)
        tex.colorSpace = THREE.SRGBColorSpace
        const face = new THREE.Mesh(faceGeo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0 }))
        face.position.z = 3.5
        const lampMat = new THREE.MeshStandardMaterial({ color: 0x2a221a, roughness: 0.3, emissive: new THREE.Color(1, 0.55, 0.2), emissiveIntensity: 0 })
        const lamp = new THREE.Mesh(lampGeo, lampMat)
        g.add(back, face, lamp)
        // it is set down on the rim: each a moment after the one before it
        return { obj: g, state: { canvas, tex, lamp, lampMat, key: '', glow: 0, lift: 0, born: -1 } }
      },
      update: (item, el, at, dt, t) => {
        const s = item.state as { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; lamp: THREE.Mesh; lampMat: THREE.MeshStandardMaterial; key: string; glow: number; lift: number; born: number }
        if (s.born < 0) s.born = Math.max(t, this.lastSet + 0.22)
        this.lastSet = Math.max(this.lastSet, s.born)
        const u = THREE.MathUtils.clamp((t - s.born) / 0.38, 0, 1)
        const fall = (1 - u * u) * 70
        const d = (el as HTMLElement).dataset
        const key = `${d.primary}|${d.secondary}|${d.icon}`
        if (key !== s.key) {
          s.key = key
          paint(s.canvas, d.primary ?? '#888', d.secondary ?? '#fff', null)
          s.tex.needsUpdate = true
          if (d.icon) {
            const img = new Image()
            img.onload = () => {
              if (s.key !== key) return
              paint(s.canvas, d.primary ?? '#888', d.secondary ?? '#fff', img)
              s.tex.needsUpdate = true
            }
            img.src = d.icon
          }
        }
        // the shield lies where the DOM's does: the top of the button, above its count
        const sw = Math.min(at.w - 4, 30)
        const k = sw / 34
        const active = el.classList.contains('active')
        s.lift += ((active ? 1 : 0) - s.lift) * Math.min(1, dt * 4)
        item.obj.position.set(at.x, at.y + at.h / 2 - (40 * k) / 2 - 1, 0.6 + s.lift * 2.2 + fall)
        item.obj.scale.setScalar(k)
        item.obj.visible = t >= s.born
        // whose turn it is: a lamp burning over the shield, lighting it and the wood
        s.glow += ((active ? 3 + 0.4 * Math.sin(t * 2.6) : 0) - s.glow) * Math.min(1, dt * 4)
        s.lampMat.emissiveIntensity = s.glow
        s.lamp.position.set(0, 20 + 7 / k, 2)
        s.lamp.scale.setScalar(1 / k)
        s.lamp.visible = s.glow > 0.05
        if (active) {
          this.turnLight.position.set(at.x, at.y + at.h / 2 + 4, 26)
          this.turnOn = true
        }
      },
    }
  }

  private switches(): Kind {
    const slot = roundedRect(24, 40, 12)
    slot.holes.push(roundedRect(14, 30, 7))
    const plate = extrude(slot, 2, 0.7)
    const floor = new THREE.ShapeGeometry(roundedRect(14, 30, 7))
    const stem = new THREE.CylinderGeometry(2.6, 3.2, 15, 12).rotateX(Math.PI / 2).translate(0, 0, 7.5)
    const knob = new THREE.SphereGeometry(6.8, 20, 14).translate(0, 0, 16)
    return {
      selector: '.sw',
      make: () => {
        const g = new THREE.Group()
        const p = new THREE.Mesh(plate, this.aged)
        p.castShadow = true
        p.receiveShadow = true
        const f = new THREE.Mesh(floor, this.pit)
        f.position.z = 0.3
        const lever = new THREE.Group()
        const a = new THREE.Mesh(stem, this.darkBrass)
        const b = new THREE.Mesh(knob, this.brass)
        a.castShadow = b.castShadow = true
        lever.add(a, b)
        lever.position.z = 1
        g.add(p, f, lever)
        return { obj: g, state: { lever, angle: null as number | null } }
      },
      update: (item, el, at, dt) => {
        item.obj.position.set(at.x, at.y, 0.3)
        item.obj.scale.setScalar(at.w / 22)
        // thrown up for on, down for off
        const want = el.classList.contains('off') ? 0.62 : -0.62
        const s = item.state as { lever: THREE.Group; angle: number | null }
        s.angle = s.angle === null ? want : s.angle + (want - s.angle) * Math.min(1, dt * 16)
        s.lever.rotation.x = s.angle
      },
    }
  }

  /** The gazette printer: a brass case the paper tape feeds out of, its wheel turning as a line is printed. */
  private printer(): Kind {
    const body = extrude(roundedRect(56, 42, 6), 12, 1.6)
    const wheel = extrude(gearShape(12, 9, 12.5, 3.2), 2.4, 0.4)
    const mouth = new THREE.BoxGeometry(7, 26, 9)
    return {
      selector: '.printer',
      make: () => {
        const g = new THREE.Group()
        const b = new THREE.Mesh(body, this.aged)
        b.castShadow = true
        b.receiveShadow = true
        const w = new THREE.Mesh(wheel, this.darkBrass)
        w.position.set(-7, 0, 13.8)
        w.castShadow = true
        const m = new THREE.Mesh(mouth, this.pit)
        m.position.set(26, 0, 7)
        g.add(b, w, m)
        return { obj: g, state: { wheel: w, spin: 0, tape: null as Element | null } }
      },
      update: (item, el, at, dt) => {
        item.obj.position.set(at.x, at.y, 0)
        item.obj.scale.set(at.w / 58, at.h / 44, 1)
        const s = item.state as { wheel: THREE.Mesh; spin: number; tape: Element | null }
        const tape = el.parentElement?.querySelector('.tape') ?? null
        if (tape !== s.tape) {
          if (s.tape) s.spin = 14
          s.tape = tape
        }
        s.spin *= Math.exp(-dt * 1.6)
        s.wheel.rotation.z -= (0.15 + s.spin) * dt
      },
    }
  }

  /** The furnace door that ends the turn: a turning toothed ring, a bolted iron door, fire behind glass. */
  private furnace(): Kind {
    const toothed = extrude(gearShape(40, 75, 81, 62), 8, 1.2)
    const door = extrude(ring(69, 53.5), 11, 1.2)
    const lip = new THREE.TorusGeometry(52, 3.4, 12, 64)
    const bolt = new THREE.SphereGeometry(3.6, 12, 8)
    const pane = new THREE.CircleGeometry(50, 64)
    const dome = new THREE.SphereGeometry(50, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2)
    return {
      selector: '.furnace',
      make: () => {
        const g = new THREE.Group()
        const gear = new THREE.Mesh(toothed, this.aged)
        gear.castShadow = true
        gear.receiveShadow = true
        const d = new THREE.Mesh(door, this.iron)
        d.castShadow = true
        d.receiveShadow = true
        const bolts = new THREE.InstancedMesh(bolt, this.darkBrass, 12)
        const m = new THREE.Matrix4()
        for (let i = 0; i < 12; i++) {
          const a = ((i * 30 + 15) * Math.PI) / 180
          m.makeTranslation(Math.cos(a) * 61.5, Math.sin(a) * 61.5, 12)
          bolts.setMatrixAt(i, m)
        }
        const l = new THREE.Mesh(lip, this.brass)
        l.position.z = 11
        l.castShadow = true
        const fire = new THREE.ShaderMaterial({
          uniforms: { uTime: { value: 0 }, uA: { value: FIRE.fire[0].clone() }, uB: { value: FIRE.fire[1].clone() }, uC: { value: FIRE.fire[2].clone() }, uHot: { value: 0 } },
          vertexShader: /* glsl */ `
varying vec2 vP;
void main() {
  vP = position.xy / 50.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
          fragmentShader: /* glsl */ `
uniform float uTime;
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uC;
uniform float uHot;
varying vec2 vP;
float f_h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float f_n(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(f_h(i), f_h(i + vec2(1.0, 0.0)), f.x), mix(f_h(i + vec2(0.0, 1.0)), f_h(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  // the fire: hottest low in the door, tongues climbing and breaking up
  float r = length(vP);
  vec2 q = vP * 2.6 + vec2(0.0, -uTime * 0.9);
  float n = f_n(q) * 0.6 + f_n(q * 2.1 + 3.7) * 0.3 + f_n(q * 4.3 - 1.9) * 0.1;
  float heat = clamp(1.05 - r * 0.85 - vP.y * 0.22 + (n - 0.5) * 0.55, 0.0, 1.0);
  vec3 c = mix(uC, uB, smoothstep(0.0, 0.55, heat));
  c = mix(c, uA, smoothstep(0.45, 1.0, heat));
  c *= 0.92 + 0.14 * f_n(vec2(uTime * 3.3, 1.0)) + uHot * 0.22;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`,
        })
        const p = new THREE.Mesh(pane, fire)
        p.position.z = 6
        const glass = new THREE.Mesh(dome, this.glass)
        glass.scale.z = 0.16
        glass.position.z = 9
        const press = new THREE.Group()
        press.add(d, bolts, l, p, glass)
        g.add(gear, press)
        return { obj: g, state: { gear, press, fire, mood: 'fire' as Mood, hot: 0, push: 0 } }
      },
      update: (item, el, at, dt, t) => {
        const k = at.w / 164
        item.obj.position.set(at.x, at.y, 0)
        item.obj.scale.setScalar(k)
        const s = item.state as { gear: THREE.Mesh; press: THREE.Group; fire: THREE.ShaderMaterial; mood: Mood; hot: number; push: number }
        s.gear.rotation.z -= dt * 0.1
        const mood: Mood = el.classList.contains('mood-cold') ? 'cold' : el.classList.contains('mood-dark') ? 'dark' : 'fire'
        const u = s.fire.uniforms
        const ease = Math.min(1, dt * 3)
        u.uA.value.lerp(FIRE[mood][0], ease)
        u.uB.value.lerp(FIRE[mood][1], ease)
        u.uC.value.lerp(FIRE[mood][2], ease)
        u.uTime.value = t
        const live = !(el as HTMLButtonElement).disabled
        s.hot += ((live && el.matches(':hover') ? 1 : 0) - s.hot) * Math.min(1, dt * 8)
        s.push += ((live && el.matches(':active') ? 1 : 0) - s.push) * Math.min(1, dt * 22)
        u.uHot.value = s.hot + s.push
        // the door gives under the hand
        s.press.position.z = -s.push * 3
        s.press.scale.setScalar(1 - s.push * 0.025)
        // and the fire lights the rim round it
        const flick = 0.82 + 0.18 * Math.sin(t * 9.1) * Math.sin(t * 3.7 + 1.0) + 0.1 * Math.sin(t * 23.0)
        this.furnaceLight.color.copy(u.uB.value)
        this.furnaceLight.intensity = (mood === 'dark' ? 0 : 1500) * flick * (1 + s.hot * 0.3)
        this.furnaceLight.position.set(at.x - 30 * k, at.y - 10 * k, 46)
      },
    }
  }

  // ------------------------------------------------------------------ the frame

  private layout(): void {
    const w = this.canvas.clientWidth
    const h = this.canvas.clientHeight
    if (!w || !h) return
    if (w !== this.w || h !== this.h) {
      this.w = w
      this.h = h
      this.renderer.setSize(w, h, false)
      // looking down on the rim, leaning from the near side: the board itself stays true to the pixel
      const cam = this.camera
      cam.left = -w / 2
      cam.right = w / 2
      cam.top = (h / 2) * Math.cos(TILT)
      cam.bottom = (-h / 2) * Math.cos(TILT)
      cam.position.set(0, -Math.sin(TILT) * 1500, Math.cos(TILT) * 1500)
      cam.up.set(0, 1, 0)
      cam.lookAt(0, 0, 0)
      cam.updateProjectionMatrix()
      const sc = this.key.shadow.camera
      sc.left = -w / 2 - 40
      sc.right = w / 2 + 40
      sc.top = h
      sc.bottom = -h
      sc.near = 10
      sc.far = 3000
      sc.updateProjectionMatrix()
      // the illusion stands beyond the far edge of the rim: its light comes down over that edge
      this.key.position.set(-w * 0.12, 620, 760)
      this.key.target.position.set(0, 0, 0)
    }
  }

  private place(): void {
    const box = this.canvas.getBoundingClientRect()
    const at = (r: DOMRect) => ({ x: r.left + r.width / 2 - box.left - this.w / 2, y: this.h / 2 - (r.top + r.height / 2 - box.top), w: r.width, h: r.height })
    // the board lies under the whole rail
    const rail = at(this.rail.getBoundingClientRect())
    this.board.position.set(rail.x, rail.y, 0)
    this.board.scale.set(rail.w, rail.h, 1)
    this.wood.repeat.set(rail.w / 900, rail.h / 230)
    this.strip.position.set(rail.x, rail.y + rail.h / 2 - 2.5, 2)
    this.strip.scale.set(rail.w, 1, 1)
    const seen = new Set<Element>()
    for (const kind of this.kinds) {
      for (const el of this.rail.querySelectorAll(kind.selector)) {
        const r = el.getBoundingClientRect()
        if (!r.width || !r.height) continue
        // a shield scrolled out of its well is not on the rim
        const well = el.closest('.realms')
        if (well && well !== el) {
          const wr = well.getBoundingClientRect()
          const mid = r.left + r.width / 2
          if (mid < wr.left + 4 || mid > wr.right - 4) continue
        }
        seen.add(el)
        let held = this.items.get(el)
        if (!held) {
          held = { kind, item: kind.make(el) }
          this.items.set(el, held)
          this.scene.add(held.item.obj)
        }
        held.item.state.at = at(r)
      }
    }
    for (const [el, held] of this.items) {
      if (seen.has(el)) continue
      this.scene.remove(held.item.obj)
      this.items.delete(el)
    }
  }

  private loop = (ms: number) => {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.loop)
    const t = ms / 1000
    const dt = Math.min(0.1, Math.max(0, t - this.last))
    this.last = t
    this.layout()
    if (!this.w) return
    if (this.frame++ % 3 === 0) this.place()
    this.turnOn = false
    this.roundOn = false
    for (const [el, held] of this.items) {
      const at = held.item.state.at as { x: number; y: number; w: number; h: number } | undefined
      if (at) held.kind.update(held.item, el, at, dt, t)
    }
    this.turnLight.intensity += ((this.turnOn ? 60 : 0) - this.turnLight.intensity) * Math.min(1, dt * 4)
    this.roundLight.intensity += ((this.roundOn ? 16 : 0) - this.roundLight.intensity) * Math.min(1, dt * 4)
    // the illusion's light on the rim follows the season and the storm
    const flash = this.illusion(this.tmp)
    this.key.color.copy(this.tmp)
    this.key.intensity = 0.95 + flash * 2.5
    this.renderer.render(this.scene, this.camera)
  }

  dispose(): void {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.rail.classList.remove('modelled')
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      const mat = m.material as THREE.Material | THREE.Material[] | undefined
      for (const x of Array.isArray(mat) ? mat : mat ? [mat] : []) {
        const map = (x as THREE.MeshStandardMaterial).map
        map?.dispose()
        x.dispose()
      }
    })
    this.scene.environment?.dispose()
    this.renderer.dispose()
  }
}
