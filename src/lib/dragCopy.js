// Copyright (c) dendr000. MIT License.

// 마우스로 글을 고르고 단추를 놓으면 바로 복사한다. 복사는 Ctrl+C 와 같은 길(execCommand('copy'))로 한다.

// 이만큼(px)도 안 움직였으면 드래그가 아니라 클릭으로 본다.
const DRAG_MIN = 3

// 누른 곳이 드래그 복사를 하는 화면인지: 'viewer' | 'editor' | null
export function copyArea(target, mode) {
  if (mode === 'off' || !target?.closest) return null
  if (mode === 'all' && target.classList.contains('editor-textarea')) return 'editor'
  // 뷰어 안에 있더라도 입력칸에서 고른 글은 문서의 글이 아니다.
  return target.closest('.viewer-scroll') && !target.closest('input, textarea') ? 'viewer' : null
}

function selectedText(doc, area, target) {
  if (area === 'editor') return doc.activeElement === target ? target.value.slice(target.selectionStart, target.selectionEnd) : ''
  const selection = doc.getSelection()
  if (!selection || selection.isCollapsed) return ''
  const node = selection.anchorNode
  const element = node?.closest ? node : node?.parentElement
  return element?.closest('.viewer-scroll') ? selection.toString() : ''
}

// getMode() 는 설정 값(shared/dragCopy.js), onCopied({ x, y }) 는 복사한 뒤 마우스 자리와 함께 불린다. 돌려주는 값은 설치를 푸는 함수다.
export function installDragCopy(doc, getMode, onCopied) {
  let pressed = null

  function onMouseDown(event) {
    // Shift 는 다른 기능(Shift+더블클릭으로 편집창에 가기)이 쓴다. isTrusted 가 아닌 것은 확대창이 전달한 흉내 클릭이다.
    pressed = event.button === 0 && !event.shiftKey && event.isTrusted ? event : null
  }

  function onMouseUp(event) {
    const start = pressed
    if (event.button !== 0 || !start) return
    pressed = null
    if (start.defaultPrevented) return // 화면이 누름을 따로 처리했다(줄 번호 여백 등). 새로 고른 글이 없다.
    // 그냥 클릭이면 전에 골라 둔 글이 남아 있어도 다시 복사하지 않는다. 더블클릭(낱말)·세 번 클릭(문단)은 고른 것이다.
    const dragged = Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) >= DRAG_MIN
    if (!dragged && event.detail < 2) return
    const area = copyArea(start.target, getMode())
    if (!area) return
    const { clientX: x, clientY: y } = event
    // 고른 범위는 이 신호가 끝난 뒤에 확정된다.
    setTimeout(() => {
      if (selectedText(doc, area, start.target).trim() === '') return
      if (doc.execCommand('copy')) onCopied({ x, y })
    }, 0)
  }

  doc.addEventListener('mousedown', onMouseDown, true)
  doc.addEventListener('mouseup', onMouseUp, true)
  return () => {
    doc.removeEventListener('mousedown', onMouseDown, true)
    doc.removeEventListener('mouseup', onMouseUp, true)
  }
}
