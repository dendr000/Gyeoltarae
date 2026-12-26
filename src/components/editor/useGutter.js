// Copyright (c) dendr000. MIT License.
// 줄 왼쪽 여백: 줄 번호 표시, 점을 눌러 줄 강조하기.
import { useState } from 'react'
import { useAppStore } from '../../store/useAppStore.js'
import { lineIndexAt } from '../../lib/lineMarks.js'

const NO_MARKS = []

// 줄 여백(점·줄 번호)이 차지하는 왼쪽 폭(px) — 이 안을 누르면 글 커서 대신 줄 강조를 켜고 끈다. styles/editor-text.css 의 --editor-pad-left 보다 작아야 한다.
const GUTTER_WIDTH = 56

export function useGutter({ textareaRef, backdropRef }) {
  // 줄 여백: 줄 번호 표시 여부, 이 문서에서 점을 눌러 강조해 둔 줄(lib/lineMarks.js 규칙, 스토어가 줄 수 변화를 따라 옮겨 줌).
  const editorLineNumbers = useAppStore((s) => s.editorLineNumbers)
  const setEditorLineNumbers = useAppStore((s) => s.setEditorLineNumbers)
  const toggleLineMark = useAppStore((s) => s.toggleLineMark)
  const lineMarks = useAppStore((s) => (s.openPath ? s.lineMarks[s.openPath] : undefined) ?? NO_MARKS)
  const [gutterHover, setGutterHover] = useState(null) // { line, top, on } — 점이 보일 줄

  // 마우스가 줄 여백 위에 있으면 그 줄의 { line, top, heading, on }, 아니면 null. 줄 위치는 배경판의 줄 block 에서 읽는다.
  function gutterHit(event) {
    const textarea = textareaRef.current
    const backdrop = backdropRef.current
    if (!editorLineNumbers || !textarea || !backdrop) return null
    const rect = textarea.getBoundingClientRect()
    const x = event.clientX - rect.left
    if (x < 0 || x >= GUTTER_WIDTH) return null
    const y = event.clientY - rect.top + textarea.scrollTop
    const blocks = backdrop.children
    const line = lineIndexAt(blocks.length, (i) => blocks[i].offsetTop, y)
    if (line === null) return null
    const block = blocks[line]
    if (y >= block.offsetTop + block.offsetHeight) return null // 마지막 줄 아래의 빈 곳
    return {
      line,
      top: block.offsetTop - textarea.scrollTop,
      heading: block.classList.contains('eline-heading'),
      on: block.classList.contains('eline-on'),
    }
  }

  return {
    editorLineNumbers,
    setEditorLineNumbers,
    toggleLineMark,
    lineMarks,
    gutterHover,
    setGutterHover,
    gutterHit,
  }
}
