import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { loadLang, savedLang } from './lib/i18n'
import { reloadForNewVersion } from './lib/lazyPage'

// Saves the app on the device so it still opens with no signal (the stadium).
// Only in the real build; `npm run dev` stays as it is.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}

// A page's files failed to download because a deploy replaced them since
// this tab opened (see lib/lazyPage.js): reload once to get the new version.
window.addEventListener('vite:preloadError', (event) => {
  if (reloadForNewVersion()) event.preventDefault()
})

// The saved language's dictionary first (a no-op for English), so the first
// screen already shows in it. If it can't load, the app opens in English.
loadLang(savedLang())
  .catch(() => {})
  .finally(() => {
    createRoot(document.getElementById('root')).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })
