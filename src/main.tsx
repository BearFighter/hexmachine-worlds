import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/oswald/400.css'
import '@fontsource/oswald/500.css'
import '@fontsource/oswald/600.css'
import '@fontsource/oswald/700.css'
import '@fontsource/eb-garamond/400.css'
import '@fontsource/eb-garamond/400-italic.css'
import '@fontsource/eb-garamond/600.css'
import '@fontsource/eb-garamond/700.css'
import App from './App'
import './index.css'

// The parchment texture lives in public/; fall back to CSS gradients when it
// is not deployed (the book art is intentionally not published).
document.documentElement.style.setProperty(
  '--parchment',
  `url(${import.meta.env.BASE_URL}art/parchment.png)`,
)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
