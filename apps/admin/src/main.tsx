import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './shared/components/ErrorBoundary.tsx'
import { PwaPrompt } from './shared/components/PwaPrompt.tsx'
import { initPwa } from './shared/lib/pwa.ts'
import { initViewport } from './shared/lib/viewport.ts'

// Após um deploy novo, chunks antigos podem retornar 404; recarrega uma única vez (trava de 15s contra loop).
window.addEventListener('vite:preloadError', (event) => {
  const key = 'kalidash.chunkReloadAt'
  const last = Number(sessionStorage.getItem(key) ?? '0')
  if (Date.now() - last > 15_000) {
    event.preventDefault()
    sessionStorage.setItem(key, String(Date.now()))
    window.location.reload()
  }
})

initPwa()
initViewport()

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
    <PwaPrompt />
  </ErrorBoundary>
)
