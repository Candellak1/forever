import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/base.css'
import { App } from './app/App'
import { Gallery } from './gallery/Gallery'

// /?gallery (#gallery), /?sheet=… и /?screen=… — листы вариантов дизайна. Остальное — приложение.
const p = new URLSearchParams(location.search)
const isGallery = p.has('gallery') || p.has('sheet') || p.has('screen') || location.hash === '#gallery'

createRoot(document.getElementById('root')!).render(<StrictMode>{isGallery ? <Gallery /> : <App />}</StrictMode>)
