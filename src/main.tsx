import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { storage } from './storage'
import { migrate, rolloverIfNeeded } from './week'
import { defaultData, useStore } from './store'

// Load saved data, upgrade its shape if needed, and run the weekly rollover
// (archive last week, carry unfinished items into Notes) before first render.
const stored = await storage.load()
const data = rolloverIfNeeded(migrate(stored ?? defaultData()))
useStore.setState({ data })
void storage.save(data)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
