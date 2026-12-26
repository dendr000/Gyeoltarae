// Copyright (c) dendr000. MIT License.
// ||표|| 의 줄을 칸으로 읽기
import { matchCodeFenceOpen, isCodeFenceClose } from '../codeFence.js'
import { CLASS_NAME_RE, safeColor, safeLength } from './style.js'

// [\s\S] (not .) so a merged multi-line row (see mergeMultilineTableRows)
// still matches across its embedded newlines.
const TABLE_ROW_RE = /^\|\|([\s\S]+)\|\|$/
const CELL_WIKI_STYLE_RE = /^\{\{\{#!wiki([^\n]*)\n([\s\S]*)\}\}\}$/

function countOccurrences(str, needle) {
  let count = 0
  let idx = 0
  while ((idx = str.indexOf(needle, idx)) !== -1) {
    count += 1
    idx += needle.length
  }
  return count
}

// Real namu wiki lets a {{{#!wiki style="..."}}} block (used for gradients,
// shadows, etc.) live INSIDE a table cell, spanning multiple physical lines
// before the row's closing `||` ever appears — e.g.
//   ||<nopad> {{{#!wiki style="background: linear-gradient(...)"
//   내용
//   }}} ||
// This collapses such a row's physical lines into one logical line (embedded
// \n and all) so the rest of the line-based parser can treat it as usual.
export function mergeMultilineTableRows(lines) {
  const out = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    // ``` 코드블록은 안쪽 줄을 건드리지 않고 닫는 줄까지 그대로 통과시킨다 —
    // 안에 `||`로 시작하는 줄(SQL 문자열 연결 등)이 있어도 표 행으로 묶이지 않게.
    const fenceOpen = matchCodeFenceOpen(line)
    if (fenceOpen) {
      let end = i + 1
      while (end < lines.length && !isCodeFenceClose(lines[end], fenceOpen.ticks)) end += 1
      out.push(...lines.slice(i, end + 1))
      i = end + 1
      continue
    }
    if (/^\s*\|\|/.test(line)) {
      let buffer = line
      let balance = countOccurrences(buffer, '{{{') - countOccurrences(buffer, '}}}')
      let j = i
      while (balance > 0 && j + 1 < lines.length) {
        j += 1
        buffer += `\n${lines[j]}`
        balance += countOccurrences(lines[j], '{{{') - countOccurrences(lines[j], '}}}')
      }
      out.push(buffer)
      i = j + 1
    } else {
      out.push(line)
      i += 1
    }
  }
  return out
}

// 표 칸 앞의 <...> 중 지원하는 표시인지. parseTableCell 의 처리 목록과 같아야 한다.
const KNOWN_CELL_ATTR_RE = new RegExp(
  `^(?:${[
    String.raw`-\d+`, // <-2> 가로 병합
    String.raw`[\^v]?\|\d+`, // <|2> <^|2> <v|2> 세로 병합
    '[:()]', // 가운데·왼쪽·오른쪽 정렬
    'nopad',
    String.raw`(?:bgcolor|rowbgcolor|colbgcolor|color|rowcolor|colcolor|width|height|rowclass)=.+`,
    String.raw`table\s*(?:bordercolor|bgcolor|width|color|class)=.+`,
    String.raw`table\s*align=(?:left|center|right)`,
  ].join('|')})$`,
)

function isKnownCellAttr(attrStr) {
  return KNOWN_CELL_ATTR_RE.test(attrStr)
}

function parseTableCell(raw) {
  let content = raw.trim()
  const attrs = {
    header: false,
    colspan: 1,
    rowspan: 1,
    align: null,
    valign: null,
    color: null,
    rowcolor: null,
    colcolor: null,
    bgcolor: null,
    rowbgcolor: null,
    colbgcolor: null,
    width: null,
    height: null,
    nopad: false,
    rowclass: null,
    styleBlock: null,
    tableAttrs: null,
  }

  const headerMatch = content.match(/^=([\s\S]*)=$/)
  if (headerMatch) {
    attrs.header = true
    content = headerMatch[1].trim()
  }

  // Namu wiki allows stacking multiple <...> attribute tags per cell, e.g.
  // <bgcolor=#eee><:>text — keep peeling them off until none remain.
  // table*=... tokens are conventionally written on one cell (usually the
  // first) but apply to the whole <table>, not just that cell.
  // 아는 표시만 벗겨 낸다. 모르는 <...>(<중요>, <b>글</b> 등)를 만나면 거기서 멈추고 그 뒤는 칸의 글자로 둔다 — 예전에는 모르는 표시도
  // 지워서 칸 글자가 사라지거나 `</b>` 만 남았다.
  let attrMatch = content.match(/^<([^>]*)>([\s\S]*)$/)
  while (attrMatch) {
    const attrStr = attrMatch[1]
    if (!isKnownCellAttr(attrStr)) break
    content = attrMatch[2].trim()
    const colspan = attrStr.match(/^-(\d+)$/)
    const rowspan = attrStr.match(/^([\^v]?)\|(\d+)$/)
    const bg = attrStr.match(/^bgcolor=(.+)$/)
    const rowbg = attrStr.match(/^rowbgcolor=(.+)$/)
    const colbg = attrStr.match(/^colbgcolor=(.+)$/)
    const textColor = attrStr.match(/^color=(.+)$/)
    const rowTextColor = attrStr.match(/^rowcolor=(.+)$/)
    const colTextColor = attrStr.match(/^colcolor=(.+)$/)
    const width = attrStr.match(/^width=(.+)$/)
    const height = attrStr.match(/^height=(.+)$/)
    const tableBorder = attrStr.match(/^table\s*bordercolor=(.+)$/)
    const tableBg = attrStr.match(/^table\s*bgcolor=(.+)$/)
    const tableWidth = attrStr.match(/^table\s*width=(.+)$/)
    const tableAlign = attrStr.match(/^table\s*align=(left|center|right)$/)
    const tableColor = attrStr.match(/^table\s*color=(.+)$/)
    const rowClass = attrStr.match(/^rowclass=(.+)$/)
    const tableClass = attrStr.match(/^table\s*class=(.+)$/)

    if (colspan) attrs.colspan = Number(colspan[1])
    else if (rowspan) {
      attrs.rowspan = Number(rowspan[2])
      // <^|2> 는 위쪽, <v|2> 는 아래쪽 맞춤으로 세로 병합한다(<|2> 는 기본 맞춤).
      if (rowspan[1] === '^') attrs.valign = 'top'
      else if (rowspan[1] === 'v') attrs.valign = 'bottom'
    } else if (attrStr === ':') attrs.align = 'center'
    else if (attrStr === '(') attrs.align = 'left'
    else if (attrStr === ')') attrs.align = 'right'
    else if (attrStr === 'nopad') attrs.nopad = true
    else if (tableBorder) attrs.tableAttrs = { ...attrs.tableAttrs, borderColor: safeColor(tableBorder[1]) }
    else if (tableBg) attrs.tableAttrs = { ...attrs.tableAttrs, bgColor: safeColor(tableBg[1]) }
    else if (tableWidth) attrs.tableAttrs = { ...attrs.tableAttrs, width: safeLength(tableWidth[1]) }
    else if (tableAlign) attrs.tableAttrs = { ...attrs.tableAttrs, align: tableAlign[1] }
    else if (tableColor) attrs.tableAttrs = { ...attrs.tableAttrs, color: safeColor(tableColor[1]) }
    else if (rowClass && CLASS_NAME_RE.test(rowClass[1])) attrs.rowclass = rowClass[1]
    else if (tableClass && CLASS_NAME_RE.test(tableClass[1])) attrs.tableAttrs = { ...attrs.tableAttrs, class: tableClass[1] }
    else if (rowbg) attrs.rowbgcolor = safeColor(rowbg[1])
    else if (colbg) attrs.colbgcolor = safeColor(colbg[1])
    else if (textColor) attrs.color = safeColor(textColor[1])
    else if (rowTextColor) attrs.rowcolor = safeColor(rowTextColor[1])
    else if (colTextColor) attrs.colcolor = safeColor(colTextColor[1])
    else if (bg) attrs.bgcolor = safeColor(bg[1])
    else if (width) attrs.width = safeLength(width[1])
    else if (height) attrs.height = safeLength(height[1])
    attrMatch = content.match(/^<([^>]*)>([\s\S]*)$/)
  }

  // A {{{#!wiki ...}}} block that fills the whole cell (gradients etc.) is
  // rendered as its own recursively-parsed block instead of running through
  // the normal inline formatter.
  const styleMatch = content.match(CELL_WIKI_STYLE_RE)
  if (styleMatch) {
    attrs.styleBlock = { header: styleMatch[1] || '', body: styleMatch[2] }
    content = ''
  }

  return { ...attrs, content }
}

export function parseTableRow(line) {
  const match = line.match(TABLE_ROW_RE)
  if (!match) return null
  return match[1].split('||').map(parseTableCell)
}
