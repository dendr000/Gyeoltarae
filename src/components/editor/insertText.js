// Copyright (c) dendr000. MIT License.
// 커서 자리나 줄 앞에 글을 넣는 함수.
import { replaceRange } from '../../lib/textareaEdit.js'

export const FOLDING_TEMPLATE = `{{{#!folding 더 보기
숨겨진 내용
}}}`

// Inserts `prefix` at the start of the line the cursor is currently on
// (목록/인용 등 줄 앞에 붙이는 문법용).
export function insertLinePrefix(textarea, prefix, onChange) {
  const pos = textarea.selectionStart
  const lineStart = textarea.value.lastIndexOf('\n', pos - 1) + 1
  replaceRange(textarea, lineStart, lineStart, prefix, onChange)
  requestAnimationFrame(() => {
    textarea.focus()
    const newPos = pos + prefix.length
    textarea.setSelectionRange(newPos, newPos)
  })
}

// Inserts a standalone block on its own line(s) at the cursor.
export function insertBlockText(textarea, onChange, block) {
  const pos = textarea.selectionStart
  const needsLeadingBreak = pos > 0 && textarea.value[pos - 1] !== '\n'
  const insertion = `${needsLeadingBreak ? '\n' : ''}${block}\n`
  replaceRange(textarea, pos, pos, insertion, onChange)
  requestAnimationFrame(() => {
    textarea.focus()
    const newPos = pos + insertion.length
    textarea.setSelectionRange(newPos, newPos)
  })
}
