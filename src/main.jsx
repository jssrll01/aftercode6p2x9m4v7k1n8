import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import AppFallback from './AppFallback.jsx'
import { ThemeProvider } from './contexts/ThemeContext'

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThemeProvider>
      <AppFallback />
    </ThemeProvider>
  </StrictMode>,
)
