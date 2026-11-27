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
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
