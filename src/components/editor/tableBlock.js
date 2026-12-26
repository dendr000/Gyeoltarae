// Copyright (c) dendr000. MIT License.
// 커서가 있는 표를 글에서 찾아 표 편집기의 칸 모양으로 바꾸는 함수.

function lineRangeAt(text, pos) {
  const start = text.lastIndexOf('\n', pos - 1) + 1
  let end = text.indexOf('\n', pos)
  if (end === -1) end = text.length
  return [start, end]
}

function isTableLine(text, start, end) {
  return /^\|\|(.+)\|\|$/.test(text.slice(start, end).trim())
}

// Parses namu cell attributes (<-N>/<|N> span, <...> align/bgcolor, =header=,
// {{{#color ...}}}) back into the table editor's cell shape. Each line only
// yields the cells actually written on it — a row entirely covered by
// rowspans from above has none — so placeCellsIntoGrid (below) is what
// figures out real column positions and reconstructs the merged/covered
// cells a plain per-line parse can't see.
function extractPlainCells(line) {
  const match = line.trim().match(/^\|\|(.+)\|\|$/)
  if (!match) return null
  return match[1].split('||').map((raw) => {
    let content = raw.trim()
    const headerMatch = content.match(/^=(.*)=$/)
    const header = !!headerMatch
    if (headerMatch) content = headerMatch[1].trim()

    let bg = ''
    let align = ''
    let colspan = 1
    let rowspan = 1
    // Any <...> token this editor doesn't have a dedicated field for
    // (<colbgcolor=...>, <colcolor=...>, <rowbgcolor=...>, <nopad>, any
    // <table ...=...> table-wide attribute, etc.) is kept verbatim here
    // instead of being silently dropped — buildCellMarkup re-emits these
    // unchanged. Namu wiki reads a <table ...> token the same way no
    // matter which cell it's physically attached to (see renderTable's own
    // "적어도 표 전체에 적용됨" handling), so just keeping it on this same
    // cell position round-trips correctly without this editor needing to
    // understand what the token means. This is what stopped "그냥 정렬 하나
    // 추가하려고 적용을 눌렀는데 표 전체 속성/열 속성/굵은 라벨이 전부
    // 사라짐" from happening on any table this editor's own model doesn't
    // fully cover (i.e. basically anything copied straight from real namu
    // wiki).
    const extraAttrs = []
    let attr = content.match(/^<([^>]*)>(.*)$/)
    while (attr) {
      const token = attr[1]
      const colspanMatch = token.match(/^-(\d+)$/)
      const rowspanMatch = token.match(/^\|(\d+)$/)
      const bgMatch = token.match(/^bgcolor=(.+)$/)
      if (colspanMatch) colspan = Number(colspanMatch[1])
      else if (rowspanMatch) rowspan = Number(rowspanMatch[1])
      else if (token === ':') align = 'center'
      else if (token === '(') align = 'left'
      else if (token === ')') align = 'right'
      else if (bgMatch) bg = bgMatch[1]
      else extraAttrs.push(token)
      content = attr[2].trim()
      attr = content.match(/^<([^>]*)>(.*)$/)
    }

    let color = ''
    const colorMatch = content.match(/^\{\{\{#([0-9a-fA-F]{3,8}|[a-zA-Z]{3,20})\s([\s\S]*)\}\}\}$/)
    if (colorMatch) {
      // 색 번호는 색 고르기 창의 값과 같게 # 을 붙이고(칸 미리보기에도 쓰인다), 색 이름(red)은 이름 그대로 둔다.
      color = /^[0-9a-fA-F]+$/.test(colorMatch[1]) ? `#${colorMatch[1]}` : colorMatch[1]
      content = colorMatch[2]
    }

    // Separate from `header` (결타래's own ||=칸=|| <th> syntax) — a
    // '''전체가 굵은''' cell can appear on any row (e.g. a 라벨:값 info
    // table's label column), not just row 0, and the editor's one global
    // "첫 번째 행을 헤더로" checkbox has no way to represent that. Losing
    // track of this per-cell meant every such label silently lost its bold
    // the moment the table round-tripped through this editor.
    const boldMatch = content.match(/^'''(.*)'''$/)
    const bold = !!boldMatch
    if (boldMatch) content = boldMatch[1]

    return { text: content, bg, color, align, bold, header, colspan, rowspan, extraAttrs }
  })
}

// Places each line's cells into real (row, col) grid positions the way a
// browser lays out an HTML table with colspan/rowspan — a cell claims the
// next free column in its row, then marks the cells it spans as covered so
// later rows skip them. Produces a full rectangular grid (every cell
// present, covered ones carrying mergedInto) matching TableEditorModal's
// shape.
function placeCellsIntoGrid(rawRows) {
  const rowCount = rawRows.length
  const cellAt = Array.from({ length: rowCount }, () => new Map())

  for (let r = 0; r < rowCount; r += 1) {
    let col = 0
    for (const raw of rawRows[r]) {
      while (cellAt[r].has(col)) col += 1
      const { colspan, rowspan } = raw
      for (let dr = 0; dr < rowspan && r + dr < rowCount; dr += 1) {
        for (let dc = 0; dc < colspan; dc += 1) {
          const rr = r + dr
          const cc = col + dc
          cellAt[rr].set(cc, dr === 0 && dc === 0 ? { type: 'origin', cell: raw } : { type: 'covered', origin: { r, c: col } })
        }
      }
      col += colspan
    }
  }

  let totalCols = 0
  for (const rowMap of cellAt) {
    for (const c of rowMap.keys()) totalCols = Math.max(totalCols, c + 1)
  }

  return Array.from({ length: rowCount }, (_, r) =>
    Array.from({ length: totalCols }, (_, c) => {
      const entry = cellAt[r].get(c)
      const blank = { text: '', bg: '', color: '', align: '', bold: false, header: false, colspan: 1, rowspan: 1, extraAttrs: [] }
      if (!entry) return { ...blank, mergedInto: null }
      if (entry.type === 'origin') return { ...entry.cell, mergedInto: null }
      return { ...blank, mergedInto: entry.origin }
    }),
  )
}

export function findTableBlock(text, cursorPos) {
  const [lineStart, lineEnd] = lineRangeAt(text, cursorPos)
  if (!isTableLine(text, lineStart, lineEnd)) return null

  let blockStart = lineStart
  let cursor = lineStart
  while (cursor > 0) {
    const [prevStart, prevEnd] = lineRangeAt(text, cursor - 1)
    if (!isTableLine(text, prevStart, prevEnd)) break
    blockStart = prevStart
    cursor = prevStart
  }

  let blockEnd = lineEnd
  cursor = lineEnd
  while (cursor < text.length) {
    const [nextStart, nextEnd] = lineRangeAt(text, cursor + 1)
    if (!isTableLine(text, nextStart, nextEnd)) break
    blockEnd = nextEnd
    cursor = nextEnd
  }

  const rawRows = text
    .slice(blockStart, blockEnd)
    .split('\n')
    .map((line) => extractPlainCells(line))
    .filter(Boolean)

  return { blockStart, blockEnd, rows: placeCellsIntoGrid(rawRows) }
}
