import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/oswald/400.css'
import '@fontsource/oswald/500.css'
import '@fontsource/oswald/600.css'
import '@fontsource/eb-garamond/400.css'
import '@fontsource/eb-garamond/400-italic.css'
import '@fontsource/eb-garamond/600.css'
import '@fontsource/grenze-gotisch/700.css'
import '@fontsource/grenze-gotisch/900.css'
import '@fontsource/im-fell-english/400.css'
import '@fontsource/im-fell-english/400-italic.css'
import '@fontsource/special-elite/400.css'
import App from './App'
import { installMaterials, SVG_DEFS } from './ui/materials'
import './index.css'
import { audio } from './audio'

// Browsers only let sound start from a touch or a key press (docs/AUDIO.md).
// The War Room display stays silent: it runs beside the table on the same device.
if (!new URLSearchParams(location.search).has('display')) audio.attachUnlock()

// Paper objects (the gazette, battle orders, the rules) are printed on the parchment texture in public/.
// Resolve against the document (not the bundled CSS file) so it works under a GitHub Pages subpath.
document.documentElement.style.setProperty('--parchment', `url(${new URL('art/parchment.png', document.baseURI).href})`)
installMaterials()

// Gradients and filters the rail's instruments share, referenced by id from their SVGs.
const defs = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
defs.setAttribute('width', '0')
defs.setAttribute('height', '0')
defs.setAttribute('aria-hidden', 'true')
defs.style.position = 'absolute'
defs.innerHTML = `<defs>${SVG_DEFS}</defs>`
document.body.prepend(defs)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)


