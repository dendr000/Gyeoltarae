// Copyright (c) dendr000. MIT License.

// 글 입력칸에서 마우스 오른쪽 단추를 누르면 메뉴 없이 바로 클립보드 글을 붙여넣는다.
// 붙여넣기는 Ctrl+V 와 같은 길(메인 프로세스의 webContents.paste)로 한다. execCommand('insertText') 는 줄마다 화면을
// 다시 맞춰서 수천 줄이면 수십 초 멈춘다.

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email', 'password'])
// 누른 뒤 이만큼(px) 넘게 끌고 가서 다른 곳에서 떼면 붙여넣지 않는다.
const MOVE_LIMIT = 8

export function isPasteTarget(el) {
  if (!el || el.disabled || el.readOnly) return false
  if (el.tagName === 'TEXTAREA') return true
  return el.tagName === 'INPUT' && TEXT_INPUT_TYPES.has(el.type)
}

// getPaste() 는 포커스된 칸에 클립보드 글을 붙이는 함수 paste(singleLine) 를 돌려준다. 없으면(폰·브라우저) 아무것도
// 가로채지 않아 원래 메뉴가 뜬다. 돌려주는 값은 설치를 푸는 함수다.
export function installRightClickPaste(doc, getPaste) {
  // 붙일 칸은 단추를 "누른" 순간에 정한다. 누르면 화면이 밀릴 수 있어서(표 편집기에서 범위 선택이 풀릴 때), 뗀 자리에는
  // 다른 칸이 와 있을 수 있다.
  let pressed = null

  function onMouseDown(event) {
    pressed = event.button === 2 && isPasteTarget(event.target) ? event : null
  }

  async function onContextMenu(event) {
    // button 2 가 아니면 키보드(메뉴 키, Shift+F10)로 연 것이므로 붙여넣지 않는다.
    if (event.button !== 2 || !pressed) return
    const { target, clientX, clientY } = pressed
    const moved = Math.hypot(event.clientX - clientX, event.clientY - clientY) > MOVE_LIMIT
    if (moved && event.target !== target) return
    // 화면 쪽이 이 누름을 따로 처리했다(줄 번호 여백, 표에서 고른 범위 안).
    if (pressed.defaultPrevented) return
    const paste = getPaste()
    if (!paste) return
    event.preventDefault()
    // 파일 트리 이름 바꾸기 칸처럼 바깥에 우클릭 메뉴가 있는 곳에서 그 메뉴가 같이 뜨지 않게 한다.
    event.stopPropagation()
    target.focus()
    if (doc.activeElement !== target) return
    try {
      await paste(target.tagName !== 'TEXTAREA')
    } catch {
      // 클립보드를 읽지 못하면 아무것도 바꾸지 않는다.
    }
  }

  // 잡기(capture) 단계에서 받아야 화면 쪽 우클릭 처리보다 먼저 막을 수 있다.
  doc.addEventListener('mousedown', onMouseDown, true)
  doc.addEventListener('contextmenu', onContextMenu, true)
  return () => {
    doc.removeEventListener('mousedown', onMouseDown, true)
    doc.removeEventListener('contextmenu', onContextMenu, true)
  }
}
