import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { PwaPrompt } from './shared/components/PwaPrompt.tsx'
import { initPwa } from './shared/lib/pwa.ts'

initPwa()

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <PwaPrompt />
  </>
)
