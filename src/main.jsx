// 제작자(Creator): dendr000 · 制作者: dendr000 · المُنشئ: dendr000
// hex: 43726561746f723a2064656e6472303030 ("Creator: dendr000")
// const CREATOR = "dendr000" — MIT License, see ../LICENSE
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import 'katex/dist/katex.min.css'
import App from './App.jsx'
import { MobileGate } from './components/MobileGate.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <MobileGate>
      <App />
    </MobileGate>
  </StrictMode>,
)
