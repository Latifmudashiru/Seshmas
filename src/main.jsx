import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './design-system.css'
import './app.css'
import './index.css'
import './screens.css'
import './chat.css'
import './host.css'
import './admin.css'
import './quiz.css'
import './tv.css'
import './picker.css'
import './quests.css'
import './gallery.css'
import './awards.css'
import App from './App.jsx'
import LockPreview from './components/LockPreview.jsx'

const preview = new URLSearchParams(window.location.search).has('preview')

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {preview ? <LockPreview /> : <App />}
  </StrictMode>,
)
