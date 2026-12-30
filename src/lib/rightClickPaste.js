// Copyright (c) dendr000. MIT License.

// 글 입력칸에서 마우스 오른쪽 단추를 누르면 메뉴 없이 바로 클립보드 글을 붙여넣는다.
// execCommand('insertText') 로 넣어서 직접 친 것처럼 선택한 글을 바꾸고 Ctrl+Z 로 되돌릴 수 있다.

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email', 'password'])

export function isPasteTarget(el) {
  if (!el || el.disabled || el.readOnly) return false
  if (el.tagName === 'TEXTAREA') return true
  return el.tagName === 'INPUT' && TEXT_INPUT_TYPES.has(el.type)
}

// 입력칸에 넣을 모양으로 고친다. 윈도우 줄바꿈은 \n 하나로, 한 줄 칸은 줄바꿈을 공백으로 바꾼다(끝의 줄바꿈은 버린다).
export function textForTarget(el, text) {
  const normalized = text.replace(/\r\n?/g, '\n')
  if (el.tagName === 'TEXTAREA') return normalized
  return normalized.replace(/\n+$/, '').replace(/\n+/g, ' ')
}

// getReader() 는 클립보드를 읽는 함수를 돌려준다. 없으면(폰·브라우저) 아무것도 가로채지 않아 원래 메뉴가 뜬다.
// 돌려주는 값은 설치를 푸는 함수다.
export function installRightClickPaste(doc, getReader) {
  async function onContextMenu(event) {
    const target = event.target
    // button 2 가 아니면 키보드(메뉴 키, Shift+F10)로 연 것이므로 붙여넣지 않는다.
    if (event.button !== 2 || !isPasteTarget(target)) return
    const read = getReader()
    if (!read) return
    event.preventDefault()
    // 파일 트리 이름 바꾸기 칸처럼 바깥에 우클릭 메뉴가 있는 곳에서 그 메뉴가 같이 뜨지 않게 한다.
    event.stopPropagation()
    target.focus()
    let text = ''
    try {
      text = await read()
    } catch {
      return
    }
    if (!text || doc.activeElement !== target) return
    doc.execCommand('insertText', false, textForTarget(target, text))
  }
  // 잡기(capture) 단계에서 받아야 화면 쪽 우클릭 처리보다 먼저 막을 수 있다.
  doc.addEventListener('contextmenu', onContextMenu, true)
  return () => doc.removeEventListener('contextmenu', onContextMenu, true)
}
