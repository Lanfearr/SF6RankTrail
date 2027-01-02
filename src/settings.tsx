import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { SettingsWindowApp } from './SettingsWindowApp'
import './styles.css'

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <SettingsWindowApp />
  </StrictMode>
)
