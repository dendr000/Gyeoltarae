// Copyright (c) dendr000. MIT License.

// 마우스 옆 단추: 뒤로 = 실행 취소(Ctrl+Z), 앞으로 = 다시 실행(Ctrl+Y). 커서가 있는 칸에서 그 키를 누른 것과 똑같이 한다.

const KEYS = {
  3: { command: 'undo', opposite: 'redo', key: 'z', code: 'KeyZ' },
  4: { command: 'redo', opposite: 'undo', key: 'y', code: 'KeyY' },
}

function isTextField(el) {
  return el?.tagName === 'TEXTAREA' || (el?.tagName === 'INPUT' && typeof el.selectionStart === 'number')
}

// 브라우저의 되돌리기 기록은 화면 전체가 함께 쓴다. 커서가 있는 칸에 되돌릴 것이 없으면 다른 칸(표 편집기 뒤의 본문 등)이
// 바뀌므로, 그때는 앱에 알리지 않고 바로 제자리로 돌려놓는다.
function runInField(doc, target, command, opposite) {
  let strayed = false
  const watch = (event) => {
    if (event.target === target) return
    strayed = true
    event.stopImmediatePropagation()
  }
  doc.addEventListener('input', watch, true)
  try {
    doc.execCommand(command)
    if (strayed) doc.execCommand(opposite)
  } finally {
    doc.removeEventListener('input', watch, true)
  }
  if (strayed) target.focus()
}

function run(doc, { command, opposite, key, code }) {
  const target = doc.activeElement
  if (!target || target === doc.body) return
  // 표 편집기처럼 자체 되돌리기가 있는 화면은 이 키를 받아 처리하고 기본 동작을 막는다.
  const passed = target.dispatchEvent(new KeyboardEvent('keydown', { key, code, ctrlKey: true, bubbles: true, cancelable: true }))
  if (passed && isTextField(target)) runInField(doc, target, command, opposite)
}

// isEnabled() 가 거짓이면 단추를 그대로 둔다. 돌려주는 값은 설치를 푸는 함수다.
export function installMouseUndo(doc, isEnabled) {
  function onButton(event) {
    const action = KEYS[event.button]
    if (!action || !event.isTrusted || !isEnabled()) return
    // 누름은 포커스를 옮기지 않게, 뗌은 브라우저의 앞뒤 이동이 일어나지 않게 막는다.
    event.preventDefault()
    event.stopPropagation()
    if (event.type === 'mousedown') run(doc, action)
  }

  const types = ['mousedown', 'mouseup', 'auxclick']
  for (const type of types) doc.addEventListener(type, onButton, true)
  return () => {
    for (const type of types) doc.removeEventListener(type, onButton, true)
  }
}
