// Copyright (c) dendr000. MIT License.
// 이미지 이름 추천 팝업([[파일: 을 치는 중).
import { useState } from 'react'
import { replaceRange } from '../../lib/textareaEdit.js'
import { detectFileRefQuery } from './linkAssist.js'
import { getCaretCoordinates } from './caretPosition.js'

export function useFileSuggest({ getArea, emitChange, imageIndex }) {
  const [fileSuggest, setFileSuggest] = useState(null)

  // Recomputes (or closes) the [[파일: autocomplete popup from the
  // textarea's current cursor position — called after anything that could
  // have moved it into or out of a `[[파일:...` context (typing, clicking,
  // arrow keys).
  function updateFileSuggest() {
    const textarea = getArea()
    if (!textarea) return
    const ctx = detectFileRefQuery(textarea)
    if (!ctx) {
      setFileSuggest(null)
      return
    }
    const items = Object.keys(imageIndex)
      .filter((name) => name.toLowerCase().includes(ctx.query.toLowerCase()))
      .sort((a, b) => a.localeCompare(b, 'ko'))
      .slice(0, 8)
    const caret = getCaretCoordinates(textarea, ctx.end)
    setFileSuggest({ start: ctx.start, end: ctx.end, items, activeIndex: 0, top: caret.top + caret.height, left: caret.left })
  }

  function selectFileSuggestItem(name) {
    const textarea = getArea()
    if (!fileSuggest || !textarea) return
    const { start, end } = fileSuggest
    replaceRange(textarea, start, end, name, emitChange)
    setFileSuggest(null)
    requestAnimationFrame(() => {
      textarea.focus()
      const pos = start + name.length
      textarea.setSelectionRange(pos, pos)
    })
  }

  return {
    fileSuggest,
    setFileSuggest,
    updateFileSuggest,
    selectFileSuggestItem,
  }
}
