// Copyright (c) dendr000. MIT License.
// 각주 편집 단추와 여러 줄 편집 상자.
import { useState } from 'react'
import { replaceRange } from '../../lib/textareaEdit.js'
import { bodyToEditable, editableToBody, footnoteAt, footnoteBodyEdit } from '../../lib/footnoteEdit.js'
import { getCaretCoordinates } from './caretPosition.js'

export function useFootnoteBox({ textareaRef, disabled, onChange }) {
  // 각주 편집: 커서가 각주([* ...]) 안에 있으면 그 옆에 "각주 편집" 단추(footnoteChip)가 뜨고, Alt+E 나 단추로 여러 줄 편집 상자(footnoteBox)를 연다.
  const [footnoteChip, setFootnoteChip] = useState(null) // { top, left }
  const [footnoteBox, setFootnoteBox] = useState(null) // { fn, value, top, left }

  // 커서가 각주 안(글을 고르지 않은 상태)이면 "각주 편집" 단추를 커서 아래에 띄우고, 아니면 숨긴다. 글자·커서가 움직일 때마다 부른다.
  function updateFootnoteChip() {
    const textarea = textareaRef.current
    if (!textarea || disabled || footnoteBox || textarea.selectionStart !== textarea.selectionEnd) {
      setFootnoteChip((prev) => (prev === null ? prev : null))
      return
    }
    if (!footnoteAt(textarea.value, textarea.selectionStart)) {
      setFootnoteChip((prev) => (prev === null ? prev : null))
      return
    }
    const caret = getCaretCoordinates(textarea, textarea.selectionStart)
    const next = { top: caret.top + caret.height + 2, left: Math.max(8, Math.min(caret.left, window.innerWidth - 150)) }
    setFootnoteChip((prev) => (prev && prev.top === next.top && prev.left === next.left ? prev : next))
  }

  // 커서가 있는 각주를 여러 줄 편집 상자로 연다. 각주 안이 아니면 아무것도 하지 않는다.
  function openFootnoteBox() {
    const textarea = textareaRef.current
    if (!textarea || disabled) return false
    const fn = footnoteAt(textarea.value, textarea.selectionStart)
    if (!fn) return false
    const caret = getCaretCoordinates(textarea, textarea.selectionStart)
    const width = 440
    const height = 230
    const left = Math.max(8, Math.min(caret.left, window.innerWidth - width - 8))
    let top = caret.top + caret.height + 4
    if (top + height > window.innerHeight - 8) top = Math.max(8, caret.top - height - 4)
    setFootnoteChip(null)
    setFootnoteBox({ fn, value: bodyToEditable(fn.body), top, left, caret: textarea.selectionStart })
    return true
  }

  // 편집 상자의 글을 각주 내용으로 반영한다. 그사이 글이 달라졌으면(다른 문서로 옮겼거나 고쳤으면) 아무것도 바꾸지 않는다.
  function applyFootnoteBox(value) {
    const box = footnoteBox
    const textarea = textareaRef.current
    setFootnoteBox(null)
    if (!box || !textarea) return
    const body = editableToBody(value)
    const { fn } = box
    const focusAt = (pos) =>
      requestAnimationFrame(() => {
        textarea.focus()
        textarea.setSelectionRange(pos, pos)
      })
    if (body === fn.body || textarea.value.slice(fn.bodyStart, fn.end - 1) !== fn.body) {
      focusAt(Math.min(box.caret, textarea.value.length))
      return
    }
    const { from, to, insert } = footnoteBodyEdit(fn, body)
    replaceRange(textarea, from, to, insert, onChange)
    focusAt(from + insert.length) // 각주 내용의 끝(] 바로 앞) — 이어서 Alt+E 로 다시 열 수 있다
  }

  function cancelFootnoteBox() {
    const box = footnoteBox
    const textarea = textareaRef.current
    setFootnoteBox(null)
    if (!box || !textarea) return
    requestAnimationFrame(() => {
      textarea.focus()
      const pos = Math.min(box.caret, textarea.value.length)
      textarea.setSelectionRange(pos, pos)
    })
  }

  return {
    footnoteChip,
    setFootnoteChip,
    footnoteBox,
    setFootnoteBox,
    updateFootnoteChip,
    openFootnoteBox,
    applyFootnoteBox,
    cancelFootnoteBox,
  }
}
