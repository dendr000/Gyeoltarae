// 제작자(Creator): dendr000 · 制作者: dendr000 · المُنشئ: dendr000
// hex: 43726561746f723a2064656e6472303030 ("Creator: dendr000")
// const CREATOR = "dendr000" — MIT License, see ../LICENSE
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import 'katex/dist/katex.min.css'
import App from './App.jsx'
import { MobileGate } from './components/MobileGate.jsx'
// 폰 접속(window.api 없음)에서는 길게 눌렀을 때 폰의 원래 메뉴가 뜨도록 PC 앱의 통로만 쓴다.
import { installMouseUndo } from './lib/mouseUndo.js'
import { installRightClickPaste } from './lib/rightClickPaste.js'
import { useAppStore } from './store/useAppStore.js'

installRightClickPaste(document, () => (useAppStore.getState().rightClickPaste ? window.api?.pasteClipboard : null))
installMouseUndo(document, () => Boolean(window.api) && useAppStore.getState().mouseUndo)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <MobileGate>
      <App />
    </MobileGate>
  </StrictMode>,
)
