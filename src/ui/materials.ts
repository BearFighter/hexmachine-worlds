/**
 * The war table's materials, drawn in code: no image files.
 *
 * Each texture is a small tiling SVG whose surface comes from feTurbulence lit by feDiffuseLighting (the
 * SVG lighting filters make a height field from noise and shade it, which is what gives cast iron its
 * pits, brass its brushing, leather its grain and walnut its figure). They are set as CSS variables once
 * at start-up and laid over colour gradients with background-blend-mode in index.css.
 */

const enc = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`

function texture(baseFrequency: string, octaves: number, surfaceScale: number, light: string, size = 220): string {
  return enc(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'>` +
      `<filter id='f' x='0' y='0' width='100%' height='100%'>` +
      `<feTurbulence type='fractalNoise' baseFrequency='${baseFrequency}' numOctaves='${octaves}' seed='7' stitchTiles='stitch'/>` +
      `<feDiffuseLighting surfaceScale='${surfaceScale}' diffuseConstant='1' lighting-color='${light}'>` +
      `<feDistantLight azimuth='235' elevation='48'/></feDiffuseLighting></filter>` +
      `<rect width='${size}' height='${size}' filter='url(#f)'/></svg>`,
  )
}

/** A gear outline as an SVG path, centred on the origin. `hole` > 0 cuts the hub (use fill-rule evenodd). */
export function gearPath(teeth: number, root: number, tip: number, hole = 0): string {
  let d = ''
  const p = (r: number, t: number) => `${(Math.cos(t) * r).toFixed(2)} ${(Math.sin(t) * r).toFixed(2)}`
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2
    const s = Math.PI / teeth
    d += `${i ? 'L' : 'M'}${p(root, a - s * 0.5)} L${p(tip, a - s * 0.28)} L${p(tip, a + s * 0.28)} L${p(root, a + s * 0.5)} `
  }
  d += 'Z'
  if (hole > 0) d += ` M${hole} 0 A${hole} ${hole} 0 1 0 ${-hole} 0 A${hole} ${hole} 0 1 0 ${hole} 0 Z`
  return d
}

/** A cast-iron frame with a brass bead and bolted brass corner brackets, as a nine-slice border image. */
function frame(): string {
  const corner = (tx: number, ty: number, sx: number, sy: number) =>
    `<g transform='translate(${tx},${ty}) scale(${sx},${sy})'>` +
    `<path d='M0 0 H40 V7 C30 7 27 11 24 16 C20 16 16 20 16 24 C11 27 7 30 7 40 H0 Z' fill='url(#br)' stroke='#2a1c08' stroke-width='1'/>` +
    `<path d='M3 3 H36 M3 3 V36' stroke='#fff3c4' stroke-opacity='.6' stroke-width='1' fill='none'/>` +
    `<path d='M9 9 C18 9 20 12 21 20 M9 9 C9 18 12 20 20 21' stroke='#3a2707' stroke-width='1.1' fill='none' opacity='.75'/>` +
    `<circle cx='11.5' cy='11.5' r='5.2' fill='#000' opacity='.55'/><circle cx='11' cy='11' r='4.4' fill='url(#bo)'/>` +
    `<path d='M8 13.6 L14 8.4' stroke='#2a1c08' stroke-width='1.2'/></g>`
  return enc(
    `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><defs>` +
      `<linearGradient id='br' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#f6e2a2'/><stop offset='.35' stop-color='#c39a4b'/><stop offset='.7' stop-color='#7d5b22'/><stop offset='1' stop-color='#b88f45'/></linearGradient>` +
      `<radialGradient id='bo' cx='.35' cy='.3' r='.8'><stop offset='0' stop-color='#fff3c4'/><stop offset='.45' stop-color='#b08638'/><stop offset='1' stop-color='#352306'/></radialGradient>` +
      `<linearGradient id='ir' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#6a6259'/><stop offset='.3' stop-color='#3a3530'/><stop offset='1' stop-color='#141210'/></linearGradient>` +
      `<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3'/><feDiffuseLighting surfaceScale='1.6' lighting-color='#fff'><feDistantLight azimuth='235' elevation='50'/></feDiffuseLighting><feComposite in2='SourceGraphic' operator='in'/><feBlend in2='SourceGraphic' mode='multiply'/></filter>` +
      `</defs>` +
      `<g filter='url(#n)'><path fill-rule='evenodd' fill='url(#ir)' d='M2 2 H118 V118 H2 Z M17 17 V103 H103 V17 Z'/></g>` +
      `<path fill='none' stroke='#000' stroke-width='2' d='M1 1 H119 V119 H1 Z'/>` +
      `<path fill='none' stroke='#8a8177' stroke-opacity='.7' stroke-width='1' d='M3.5 116 V3.5 H116'/>` +
      `<path fill='none' stroke='url(#br)' stroke-width='3' d='M15.5 15.5 H104.5 V104.5 H15.5 Z'/>` +
      `<path fill='none' stroke='#000' stroke-opacity='.8' stroke-width='1' d='M17.5 17.5 H102.5 V102.5 H17.5 Z'/>` +
      corner(0, 0, 1, 1) +
      corner(120, 0, -1, 1) +
      corner(0, 120, 1, -1) +
      corner(120, 120, -1, -1) +
      `</svg>`,
  )
}

/** Set the material textures as CSS variables. Call once before the first render. */
export function installMaterials(): void {
  const root = document.documentElement.style
  root.setProperty('--tx-iron', texture('0.75', 4, 2.2, '#b9b0a4'))
  root.setProperty('--tx-brass', texture('0.012 0.85', 3, 1.3, '#cfc6b0'))
  root.setProperty('--tx-leather', texture('0.42', 3, 2.6, '#b5a898'))
  root.setProperty('--tx-wood', texture('0.006 0.22', 4, 2.4, '#d8cfc0', 400))
  root.setProperty('--tx-paper', texture('0.04 0.06', 4, 0.9, '#f4efe2', 300))
  root.setProperty('--frame', frame())
}

/** Shared SVG gradients and filters, referenced by id from the rail's instruments. Render once. */
export const SVG_DEFS =
  `<linearGradient id="gBrass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6e2a2"/><stop offset=".25" stop-color="#c9a050"/><stop offset=".6" stop-color="#7d5b22"/><stop offset=".85" stop-color="#b88f45"/><stop offset="1" stop-color="#4f3811"/></linearGradient>` +
  `<linearGradient id="gIron" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a534b"/><stop offset=".4" stop-color="#2d2925"/><stop offset="1" stop-color="#151311"/></linearGradient>` +
  `<radialGradient id="gBolt" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff3c4"/><stop offset=".45" stop-color="#b08638"/><stop offset="1" stop-color="#352306"/></radialGradient>` +
  `<radialGradient id="gFire" cx=".5" cy=".78" r=".75"><stop offset="0" stop-color="#fffbe0"/><stop offset=".25" stop-color="#ffd070"/><stop offset=".55" stop-color="#f5802a"/><stop offset=".85" stop-color="#a5300f"/><stop offset="1" stop-color="#3a0d03"/></radialGradient>` +
  `<radialGradient id="gCold" cx=".5" cy=".7" r=".75"><stop offset="0" stop-color="#f4fbff"/><stop offset=".3" stop-color="#a9d8f0"/><stop offset=".65" stop-color="#4f7fa6"/><stop offset="1" stop-color="#0d1c2e"/></radialGradient>` +
  `<radialGradient id="gDark" cx=".5" cy=".78" r=".75"><stop offset="0" stop-color="#6a4a34"/><stop offset=".5" stop-color="#2c1a10"/><stop offset="1" stop-color="#0c0604"/></radialGradient>` +
  `<radialGradient id="gGlass" cx=".35" cy=".25" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".3" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient>` +
  `<filter id="fRough"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="3" seed="4"/><feDiffuseLighting surfaceScale="1.4" lighting-color="#fff"><feDistantLight azimuth="235" elevation="50"/></feDiffuseLighting><feComposite in2="SourceGraphic" operator="in"/><feBlend in2="SourceGraphic" mode="multiply"/></filter>`
