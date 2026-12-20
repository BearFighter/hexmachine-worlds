import * as THREE from 'three'

/**
 * The hall the war table stands in (docs/CRITIQUE-2.md, problems 1 and 7: "there is no room"). The table
 * gets an edge: a raised oak rim bound in brass. Beyond it the floor lies far below in the dark, and a ring
 * of stone pillars carries hanging lamps and long banners that are mostly lost in the gloom. Nothing here
 * is lit by the lamp over the table: each piece carries its own light, falling off from the lamps, so the
 * hall stays dark however bright the illusion is. Looks only.
 */

const LAMP_Y = 1.5
const FLOOR_DROP = 9

/** Stone and cloth lit only by the hall's lamps: brightest at lamp height on the side facing the table. */
function gloomMaterial(colour: THREE.Color, centre: THREE.Vector2, lampY: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColour: { value: colour }, uCentre: { value: centre }, uLampY: { value: lampY } },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
varying vec3 vW;
varying vec3 vN;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uColour;
uniform vec2 uCentre;
uniform float uLampY;
varying vec3 vW;
varying vec3 vN;
float h_hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
void main() {
  vec2 inward = normalize(uCentre - vW.xz);
  float facing = 0.25 + 0.75 * max(0.0, dot(normalize(vN.xz + 1e-4), inward));
  // the lamp's reach up and down the stone, and the far cooler glow of the illusion on its lower part
  float lamp = exp(-abs(vW.y - uLampY) * 0.22);
  float glow = exp(-max(vW.y, 0.0) * 0.10) * 0.18;
  float courses = 0.82 + 0.18 * h_hash(floor(vec2(vW.y * 0.9, atan(vN.z, vN.x) * 3.0)));
  vec3 c = uColour * courses * facing * (lamp * vec3(1.0, 0.72, 0.42) * 0.55 + glow * vec3(0.30, 0.55, 0.90));
  gl_FragColor = vec4(c, 1.0);
}`,
  })
}

/** The floor: stone flags, with a pool of light under each lamp and darkness between. */
function floorMaterial(lamps: THREE.Vector2[], centre: THREE.Vector2): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uLamps: { value: lamps }, uCentre: { value: centre } },
    vertexShader: /* glsl */ `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */ `
uniform vec2 uLamps[${lamps.length}];
uniform vec2 uCentre;
varying vec3 vW;
float f_hash(vec2 p) { return fract(sin(dot(p, vec2(12.7, 311.9))) * 43758.5453); }
void main() {
  vec2 p = vW.xz;
  vec2 flag = floor(p / 2.6);
  vec2 f = fract(p / 2.6);
  float joint = smoothstep(0.0, 0.035, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
  vec3 stone = vec3(0.060, 0.055, 0.050) * (0.7 + 0.5 * f_hash(flag)) * (0.55 + 0.45 * joint);
  float light = 0.0;
  for (int i = 0; i < ${lamps.length}; i++) {
    float d = length(p - uLamps[i]);
    light += 1.0 / (1.0 + d * d * 0.045);
  }
  gl_FragColor = vec4(stone * light * vec3(1.0, 0.74, 0.46) * 0.9, 1.0);
}`,
  })
}

/**
 * Build the hall about a table whose working is the ellipse with half-axes `a` and `b` (world x and z)
 * round `centre`; the table top lies at `tableY`. The caller owns the group and disposes of it.
 */
/**
 * `a`, `b`: the table's rim (ellipse radii). `ha`, `hb`: where the hall stands round it (pillars, lamps,
 * banners, floor); the table's edge can come in to its outer rune ring without the hall closing in on it.
 */
export function buildHall(centre: THREE.Vector2, a: number, b: number, tableY: number, ha = a, hb = b): THREE.Group {
  const hall = new THREE.Group()
  hall.name = 'hall'
  const c2 = centre.clone()

  // The table's edge: a raised rim, its skirt, and a brass binding. One profile turned about the centre
  // and stretched to the table's ellipse.
  const rimProfile = [
    [1.0, 0.0], [1.0, 0.1], [1.01, 0.145], [1.05, 0.145], [1.062, 0.1], [1.062, -1.0], [1.045, -1.25], [0.9, -1.25],
  ].map(([r, y]) => new THREE.Vector2(r, y))
  const oak = new THREE.MeshStandardMaterial({ color: 0x2b1a10, roughness: 0.55, metalness: 0.0 })
  const rim = new THREE.Mesh(new THREE.LatheGeometry(rimProfile, 128), oak)
  rim.scale.set(a, 1, b)
  rim.position.set(centre.x, tableY, centre.y)
  rim.receiveShadow = true
  hall.add(rim)
  const brass = new THREE.MeshStandardMaterial({ color: 0x9a7430, roughness: 0.32, metalness: 1.0 })
  for (const [y0, y1] of [[-0.12, -0.02], [-0.98, -0.88]]) {
    const band = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(1.0655, y0), new THREE.Vector2(1.0655, y1)], 128), brass)
    band.scale.copy(rim.scale)
    band.position.copy(rim.position)
    hall.add(band)
  }
  // studs round the binding
  const stud = new THREE.SphereGeometry(0.07, 10, 8)
  const studs = new THREE.InstancedMesh(stud, brass, 48)
  const m = new THREE.Matrix4()
  for (let i = 0; i < 48; i++) {
    const t = (i / 48) * Math.PI * 2
    m.makeTranslation(centre.x + Math.cos(t) * a * 1.068, tableY - 0.07, centre.y + Math.sin(t) * b * 1.068)
    studs.setMatrixAt(i, m)
  }
  hall.add(studs)

  // Pillars round the hall, a lamp hanging by each, and banners between every other pair.
  const PILLARS = 10
  const lampAt: THREE.Vector2[] = []
  const stone = gloomMaterial(new THREE.Color(0.30, 0.28, 0.26), c2, LAMP_Y + tableY)
  const cloth = [new THREE.Color(0.42, 0.06, 0.05), new THREE.Color(0.06, 0.13, 0.36)].map((k) => gloomMaterial(k, c2, LAMP_Y + tableY + 5))
  const lampGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.9, 0.75), fog: false })
  const iron = new THREE.MeshBasicMaterial({ color: 0x050403, fog: false })
  const floorY = tableY - FLOOR_DROP
  for (let i = 0; i < PILLARS; i++) {
    const t = ((i + 0.5) / PILLARS) * Math.PI * 2
    const dir = new THREE.Vector2(Math.cos(t), Math.sin(t))
    const px = centre.x + dir.x * ha * 1.42
    const pz = centre.y + dir.y * hb * 1.42
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 60, 14, 1, true), stone)
    pillar.position.set(px, floorY + 30, pz)
    hall.add(pillar)
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.9, 1.6, 14), stone)
    base.position.set(px, floorY + 0.8, pz)
    hall.add(base)
    // the lamp hangs out from the pillar toward the table
    const lx = centre.x + dir.x * ha * 1.27
    const lz = centre.y + dir.y * hb * 1.27
    lampAt.push(new THREE.Vector2(lx, lz))
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), lampGlow)
    lamp.position.set(lx, tableY + LAMP_Y, lz)
    hall.add(lamp)
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 14, 5), iron)
    chain.position.set(lx, tableY + LAMP_Y + 7.2, lz)
    hall.add(chain)
    if (i % 2 === 0) {
      const t2 = ((i + 1) / PILLARS) * Math.PI * 2
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 13), cloth[(i / 2) % 2])
      banner.position.set(centre.x + Math.cos(t2) * ha * 1.5, tableY + 9.5, centre.y + Math.sin(t2) * hb * 1.5)
      banner.lookAt(centre.x, tableY + 9.5, centre.y)
      hall.add(banner)
    }
  }
  const floor = new THREE.Mesh(new THREE.CircleGeometry(Math.max(ha, hb) * 5, 64).rotateX(-Math.PI / 2), floorMaterial(lampAt, c2))
  floor.position.set(centre.x, floorY, centre.y)
  hall.add(floor)
  return hall
}

/** Free everything `buildHall` made. */
export function disposeHall(hall: THREE.Group): void {
  hall.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (mesh.geometry) mesh.geometry.dispose()
    const mat = mesh.material as THREE.Material | undefined
    if (mat) mat.dispose()
  })
}
