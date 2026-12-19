// Copyright (c) dendr000. MIT License.

// ```yml / ```yaml 코드블록 안의 편집 규칙(순수 함수). YAML 은 들여쓰기가 문법이고 탭 문자를 쓸 수 없어서,
// 이 블록 안에서만 들여쓰기 한 칸을 공백 2칸으로 하고 Enter·Backspace 도 거기에 맞춘다.
// Tab / Shift+Tab 의 줄 들여쓰기·내어쓰기는 lineIndent.js 의 indentLinesEdit 에 unit 으로 2 를 넘겨 쓴다.
import { openCodeFenceAt } from './codeFence.js'

export const YAML_INDENT_UNIT = 2

const YAML_LANGS = new Set(['yml', 'yaml'])

// 커서(pos)가 있는 줄이 ```yml / ```yaml 코드블록 안인가. 여는 줄·닫는 줄 자신은 아니다.
export function isInYamlFenceAt(value, pos) {
  const lineStart = pos === 0 ? 0 : value.lastIndexOf('\n', pos - 1) + 1
  const lines = value.slice(0, lineStart).split('\n')
  lines.pop()
  const open = openCodeFenceAt(lines, lines.length)
  if (open === null || !YAML_LANGS.has(open.lang.toLowerCase())) return false
  const idx = value.indexOf('\n', pos)
  const lineText = value.slice(lineStart, idx === -1 ? value.length : idx)
  return !/^\s*`{3,}\s*$/.test(lineText)
}

function lineBounds(value, pos) {
  const lineStart = pos === 0 ? 0 : value.lastIndexOf('\n', pos - 1) + 1
  const idx = value.indexOf('\n', pos)
  const rawEnd = idx === -1 ? value.length : idx
  const lineEnd = value[rawEnd - 1] === '\r' && rawEnd > lineStart ? rawEnd - 1 : rawEnd
  return { lineStart, lineEnd }
}

// Enter. 돌려주는 값: { from, to, insert, caret } 또는 null(평소 Enter 로 둔다).
//   `key:` 로 끝나는 줄 끝에서 -> 윗줄 들여쓰기 + 2칸
//   `- 항목` 줄 -> 다음 줄도 `- ` (들여쓰기 유지), 내용 없는 `- ` 줄에서는 그 줄을 비워 목록을 끝낸다
//   `- key:` 로 끝나는 줄 끝에서 -> 항목 내용 정렬(+2) 에 2칸을 더 들여쓴다
// 들여쓰기만 있는 줄 같은 나머지는 null 이라 기존 들여쓰기 이어쓰기가 처리한다.
export function yamlEnterEdit(value, selStart, selEnd) {
  if (selStart !== selEnd || !isInYamlFenceAt(value, selStart)) return null
  const { lineStart, lineEnd } = lineBounds(value, selStart)
  const text = value.slice(lineStart, lineEnd)
  const dash = /^([ ]*)-([ ]+)(.*)$/.exec(text)
  const dashOnly = /^([ ]*)-[ ]*$/.exec(text)
  if (dashOnly && selStart >= lineStart + dashOnly[1].length + 1) {
    return { from: lineStart, to: lineEnd, insert: '', caret: lineStart }
  }
  if (dash) {
    const [, indent, gap, content] = dash
    const markerEnd = indent.length + 1 + gap.length
    if (selStart < lineStart + markerEnd) return null
    const atEnd = value.slice(selStart, lineEnd).trim() === ''
    const opensMap = atEnd && /:\s*$/.test(content) && !/^#/.test(content.trim())
    const next = opensMap ? `${indent}${' '.repeat(2 + YAML_INDENT_UNIT)}` : `${indent}- `
    const insert = `\n${next}`
    return { from: selStart, to: selStart, insert, caret: selStart + insert.length }
  }
  const indent = /^[ ]*/.exec(text)[0]
  const trimmed = text.trim()
  if (trimmed !== '' && !trimmed.startsWith('#') && /:$/.test(trimmed) && value.slice(selStart, lineEnd).trim() === '' && selStart > lineStart + indent.length) {
    const insert = `\n${indent}${' '.repeat(YAML_INDENT_UNIT)}`
    return { from: selStart, to: selStart, insert, caret: selStart + insert.length }
  }
  return null
}

// Backspace. 커서가 줄 맨 앞 공백 구간(앞에 공백뿐, 1칸 이상)이면 2칸 단위 칸 경계까지 지운다. 돌려주는 값: { from, to } 또는 null.
export function yamlBackspaceEdit(value, selStart, selEnd) {
  if (selStart !== selEnd || !isInYamlFenceAt(value, selStart)) return null
  const lineStart = selStart === 0 ? 0 : value.lastIndexOf('\n', selStart - 1) + 1
  const col = selStart - lineStart
  if (col === 0 || !/^ +$/.test(value.slice(lineStart, selStart))) return null
  const remove = col % YAML_INDENT_UNIT === 0 ? YAML_INDENT_UNIT : col % YAML_INDENT_UNIT
  return { from: selStart - remove, to: selStart }
}
