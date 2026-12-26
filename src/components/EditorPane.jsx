import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Heading1,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Superscript,
  Subscript,
  Palette,
  Asterisk,
  List,
  Quote,
  Minus,
  ListTree,
  ChevronDown,
  Sparkles,
  Table2,
  Tags,
  Tag,
  Database,
  LayoutTemplate,
  Image as ImageIcon,
  Zap,
  WandSparkles,
  BookmarkPlus,
  ListOrdered,
} from 'lucide-react'
import { TableEditorModal } from './TableEditorModal.jsx'
import { GradientEditorModal } from './GradientEditorModal.jsx'
import { FindReplaceBar } from './FindReplaceBar.jsx'
import { ColorPicker } from './ColorPicker.jsx'
import { useAppStore } from '../store/useAppStore.js'
import { stripLeadingNumber } from '../lib/displayName.js'
import { getApi } from '../lib/api.js'
import { resolveCycleReplacement } from '../lib/dictCycle.js'
import { AUTO_PAIRS, AUTO_PAIR_CLOSERS, replaceRange, wrapSelection } from '../lib/textareaEdit.js'
import { getEditorScroll, setEditorScroll } from '../lib/scrollMemory.js'
import { matchSnippetShortcut } from '../lib/snippetShortcuts.js'
import { selectActiveSnippets, selectEnabledSnippets } from '../lib/snippetScope.js'
import { enterAcceptsSuggestion, findSnippetQuery, findExactSnippetMatch } from '../lib/snippetMatch.js'
import { folderGrammar, isSlashCommand, scopeSnippetsToContext, snippetContextAt } from '../lib/snippetLanguage.js'
import { nextStop, parseSnippetContent, shiftStops } from '../lib/snippetExpansion.js'
import { fenceAutoCloseEdit, isInCodeFenceAt, isInLanguageCodeFenceAt } from '../lib/codeFence.js'
import { duplicateLinesEdit } from '../lib/lineDuplicate.js'
import { isLineMoveKey, moveLinesEdit } from '../lib/lineMove.js'
import { matchesShortcut } from '../lib/shortcuts.js'
import { atomicDeleteRange, atomicStep } from '../lib/atomicTokens.js'
import { isInYamlFenceAt, yamlBackspaceEdit, yamlEnterEdit, YAML_INDENT_UNIT } from '../lib/yamlEdit.js'
import { toggleCommentEdit } from '../lib/codeComment.js'
import { moveToLineEdge } from '../lib/lineEdge.js'
import { indentLinesEdit } from '../lib/lineIndent.js'
import { sortLinesEdit } from '../lib/lineSort.js'
import { blockSortEdit } from '../lib/blockSort.js'
import { findAllMatches, isMatchCurrent, nearestMatchIndex, offsetToLineColumn, replaceAllEdit } from '../lib/docFind.js'
import { canTypewrite, isTypewriterNavKey, typewriterScrollTop } from '../lib/typewriterScroll.js'
import { INDENT } from '../lib/indentUnit.js'
import { listContinueEdit } from '../lib/listContinue.js'
import { wordCandidates } from '../lib/scopeWords.js'
import { lineIndexAt } from '../lib/lineMarks.js'
import { headingLineFlags } from '../lib/editorHeading.js'
import { isNumpadEnterKey } from '../lib/numpadEnter.js'
import { asteriskPairEdit, isAiChatDoc } from '../lib/asteriskPair.js'
import { bodyToEditable, editableToBody, footnoteAt, footnoteBodyEdit, footnoteLineSegments } from '../lib/footnoteEdit.js'
import { inlineCodeLineRanges, splitByRanges } from '../lib/inlineCode.js'
import { FootnoteEditBox } from './FootnoteEditBox.jsx'
import { useHorizontalWheelScroll } from './useHorizontalWheelScroll.js'

// Inserts `prefix` at the start of the line the cursor is currently on
// (목록/인용 등 줄 앞에 붙이는 문법용).
function insertLinePrefix(textarea, prefix, onChange) {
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
function insertBlockText(textarea, onChange, block) {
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


// [[분류:...]]/[[자료:...]]/[[별칭:...]]/[[파일:...]] are reserved link-target
// prefixes (see lib/wiki/links.js's RESERVED_LINK_PREFIX_RE) — never auto-rewrite those.
const RESERVED_LINK_PREFIX_RE = /^(분류|자료|틀|별칭|파일):/

// True when the cursor sits right before a `]]` that closes a `[[` earlier
// on the same line, with nothing but plain link content between them (no
// other [[/]] in the way). Used to let Enter "exit" an in-progress wikilink
// instead of breaking it across two lines — see the Enter handler below.
function isInsideWikiLink(textarea) {
  const pos = textarea.selectionStart
  if (pos !== textarea.selectionEnd) return false
  const value = textarea.value
  if (value.slice(pos, pos + 2) !== ']]') return false
  const lineStart = value.lastIndexOf('\n', pos - 1) + 1
  const before = value.slice(lineStart, pos)
  const openIdx = before.lastIndexOf('[[')
  if (openIdx === -1) return false
  const inner = before.slice(openIdx + 2)
  return !inner.includes('[[') && !inner.includes(']]')
}

// Right after the user types the `]]` that closes a [[문서명]] (or
// [[문서명|표시명]]) wikilink, checks whether 문서명 resolves to exactly one
// doc whose REAL file name is different — either it has a leading order
// number ("0891 치고마") the typed text left out, or 문서명 was really a
// [[별칭:...]] declared inside some other, differently-named doc (real
// namu wiki style: no separate "0891 치고마" stub, just an alias declared
// inside "0892 우라오스") — and if so, rewrites the link in place to point
// at that real name ([[치고마]] -> [[0892 우라오스]]). If the author didn't
// already write their own |표시명, one showing the real name's number-
// stripped form is added too ([[0892 우라오스|우라오스]]), so the visible
// text reads clean even though the link now targets the exact file. A name
// that already matches exactly (most docs, since only order-numbered ones
// like 전국도감 entries or aliased ones differ) is left untouched. Returns
// true if it rewrote anything (the caller should skip its own onChange
// call in that case — replaceRange already fired it).
function maybeAutoResolveLink(textarea, docIndex, onChange) {
  const pos = textarea.selectionStart
  if (pos !== textarea.selectionEnd) return false
  const value = textarea.value
  if (value.slice(pos - 2, pos) !== ']]') return false

  const lineStart = value.lastIndexOf('\n', pos - 1) + 1
  const before = value.slice(lineStart, pos - 2)
  const openIdx = before.lastIndexOf('[[')
  if (openIdx === -1) return false
  const inner = before.slice(openIdx + 2)
  if (inner.includes('[[') || inner.includes(']]')) return false

  const pipeIdx = inner.indexOf('|')
  const target = (pipeIdx === -1 ? inner : inner.slice(0, pipeIdx)).trim()
  if (!target || RESERVED_LINK_PREFIX_RE.test(target)) return false

  const candidates = docIndex[target]
  if (candidates?.length !== 1 || candidates[0].name === target) return false

  const realName = candidates[0].name
  const strippedName = stripLeadingNumber(realName)
  const labelPart = pipeIdx !== -1 ? inner.slice(pipeIdx) : strippedName !== realName ? `|${strippedName}` : ''
  const start = lineStart + openIdx + 2
  const end = start + inner.length
  const replacement = `${realName}${labelPart}`
  replaceRange(textarea, start, end, replacement, onChange)
  requestAnimationFrame(() => {
    textarea.focus()
    const newPos = start + replacement.length + 2
    textarea.setSelectionRange(newPos, newPos)
  })
  return true
}

const FILE_REF_OPEN_TOKEN = '[[파일:'

// True while the cursor sits somewhere inside a just-opened [[파일:... on
// the current line, before any closing ]] or a |width — that's exactly the
// window where "which registered image did you mean" is still an open
// question worth suggesting answers for. Returns the range of the partial
// name typed so far (so a picked suggestion can replace just that part).
function detectFileRefQuery(textarea) {
  const pos = textarea.selectionStart
  if (pos !== textarea.selectionEnd) return null
  const value = textarea.value
  const lineStart = value.lastIndexOf('\n', pos - 1) + 1
  const upToCursor = value.slice(lineStart, pos)
  const openIdx = upToCursor.lastIndexOf(FILE_REF_OPEN_TOKEN)
  if (openIdx === -1) return null
  const afterOpen = upToCursor.slice(openIdx + FILE_REF_OPEN_TOKEN.length)
  if (afterOpen.includes('[[') || afterOpen.includes(']]') || afterOpen.includes('|')) return null
  return { start: lineStart + openIdx + FILE_REF_OPEN_TOKEN.length, end: pos, query: afterOpen }
}

// 상용구 자동완성(추천 팝업) — 규칙은 lib/snippetMatch.js. 선택 영역이 있으면 찾지 않는다.
function detectSnippetQuery(textarea, snippetEntries, options) {
  if (textarea.selectionStart !== textarea.selectionEnd) return null
  return findSnippetQuery(textarea.value, textarea.selectionStart, snippetEntries, options)
}

// Mirrors the textarea's own text (same font/padding/wrapping) into an
// offscreen element so a <span> placed right at `position` reports real
// pixel coordinates via offsetTop/offsetLeft — a plain <textarea> has no
// API of its own for "where on screen is character N." Standard technique
// (same idea as the textarea-caret-position library); kept inline since
// it's the one spot that needs it.
const CARET_MIRROR_STYLE_PROPS = [
  'boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'fontStyle', 'fontVariant', 'fontWeight', 'fontStretch', 'fontSize', 'fontFamily',
  'lineHeight', 'letterSpacing', 'textAlign', 'textIndent', 'tabSize',
]

// Builds the mirror, places the marker <span> at `position`, and hands both
// back to the caller — getCaretCoordinates and getContentTopOffset below
// just read different numbers off the same mirror rather than duplicating
// its construction.
function withCaretMirror(textarea, position, fn) {
  const div = document.createElement('div')
  const computed = window.getComputedStyle(textarea)
  div.style.position = 'absolute'
  div.style.visibility = 'hidden'
  div.style.whiteSpace = 'pre-wrap'
  div.style.wordWrap = 'break-word'
  for (const prop of CARET_MIRROR_STYLE_PROPS) div.style[prop] = computed[prop]
  // computed.width 는 스크롤바 자리까지 포함한 폭이라, 그대로 쓰면 거울의 글 영역이 입력칸보다 스크롤바 폭(약 15px)만큼
  // 넓어서 긴 줄이 다른 곳에서 접혀 커서 위치(추천 팝업, [편집] 점프)가 몇 줄씩 어긋난다. 입력칸이 실제로 글을 그리는 폭
  // (clientWidth, 스크롤바 제외 + 테두리)으로 맞춘다. 배경판과 같은 문제였다(docs/troubleshooting.md 2026-10-12).
  div.style.width = `${textarea.clientWidth + parseFloat(computed.borderLeftWidth) + parseFloat(computed.borderRightWidth)}px`
  div.textContent = textarea.value.slice(0, position)
  const span = document.createElement('span')
  span.textContent = textarea.value.slice(position) || '.'
  div.appendChild(span)
  document.body.appendChild(div)
  const result = fn(span, computed)
  document.body.removeChild(div)
  return result
}

function getCaretCoordinates(textarea, position) {
  return withCaretMirror(textarea, position, (span, computed) => {
    const textareaRect = textarea.getBoundingClientRect()
    return {
      top: textareaRect.top + span.offsetTop - textarea.scrollTop,
      left: textareaRect.left + span.offsetLeft - textarea.scrollLeft,
      height: parseFloat(computed.lineHeight) || 20,
    }
  })
}

// Same mirror, but the position asked for relative to the top of the FULL
// (unscrolled) content instead of the current viewport — what scrollTop
// itself needs, so a jump can be computed before touching scrollTop rather
// than after (getCaretCoordinates' viewport-relative number is meaningless
// for that: it's measured against whatever scroll position is about to
// change). Wrapping-aware unlike a plain newline count, since the mirror
// uses the textarea's own wrap settings.
function getContentTopOffset(textarea, position) {
  return withCaretMirror(textarea, position, (span) => span.offsetTop)
}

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

function findTableBlock(text, cursorPos) {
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

// 줄에서 커서 앞이 슬래시 명령을 치는 중인 모양인가 — 줄 맨 앞이나 공백 뒤의 `/` 로 시작해 공백 없이 이어진 글(`/접`).
const SLASH_TYPING_RE = /(?:^|\s)\/[^\s]*$/

const FOLDING_TEMPLATE = `{{{#!folding 더 보기
숨겨진 내용
}}}`

// lib/wiki/blocks.js의 HEADING_EQ_RE와 같은 모양(=제목= ~ ======제목======) — 편집기 폰트가
// 구분하기 힘들다는 피드백에 맞춰, 문단(제목) 줄만 배경을 얹어 눈에 띄게 함. 진짜 문법
// 강조(색칠)까지는 아니고 "이 줄이 제목이다"만 표시하는 가벼운 수준 — 일반 <textarea>는
// 글자 하나하나를 다른 색으로 칠할 방법이 없어서(그러려면 contentEditable로 통째로 바꿔야
// 함, 실행취소/IME 등 기존 동작이 전부 걸려 있어 위험도가 큼), 실제 글자는 여전히 진짜
// textarea가 그대로 그리고, 그 뒤에 깔린 이 배경만 흉내냄(withCaretMirror와 같은 기법 —
// 보이지 않는 거울 텍스트 뒤에 하이라이트 막대만 살아남게).
const NO_MARKS = []

// 줄 여백(점·줄 번호)이 차지하는 왼쪽 폭(px) — 이 안을 누르면 글 커서 대신 줄 강조를 켜고 끈다. styles/editor-text.css 의 --editor-pad-left 보다 작아야 한다.
const GUTTER_WIDTH = 56

// 입력칸(textarea) 뒤에 같은 글을 보이지 않게 겹쳐 그리는 "배경판"의 내용. 글 한 줄(논리 줄)마다 block 하나(div.eline)를
// 만든다 — 줄바꿈 문자를 따로 넣지 않으므로(block 은 앞뒤가 자동으로 줄 경계) 이전에 제목 span 안의 줄바꿈 문자가 빈 줄을
// 하나 더 만들어 높이가 어긋나던 문제(docs/troubleshooting.md 2026-10-02)가 생기지 않는다. 줄마다 block 이면
// 줄 번호(CSS counter)를 그 줄의 첫 화면 줄 옆에 붙이고, 줄 위치(offsetTop)를 바로 읽어 점 클릭의 줄을 찾을 수 있다.
// 입력칸과 같은 폭·글꼴·줄 높이·여백이어야 줄 위치가 맞는다(styles/editor-text.css 의 .editor-highlight-backdrop 와
// tests/components/editorLayers.test.js 참고).
function renderHighlightLines(text, marks, headingOn = true, footnoteOn = true) {
  const marked = new Set(marks)
  // 제목 줄 판단은 lib/editorHeading.js — 코드블록(```) 안의 줄은 제목처럼 생겨도 제외한다. 설정(메뉴 "설정" > "제목 강조")을 끄면 제목 줄도 자동 강조가 없다.
  const headingFlags = headingLineFlags(text)
  // 각주([* 내용])는 각주마다 네 가지 옅은 색을 돌려 칠하고, 그 안의 [br] 은 더 진하게 칠한다(lib/footnoteEdit.js). 글자 크기·여백은 건드리지 않는다(styles/editor-text.css .fn-hl).
  // 설정(메뉴 "설정" > "각주 색")을 끄면 색 조각을 만들지 않아 각주도 일반 글처럼 보인다.
  const footnoteLines = footnoteOn ? footnoteLineSegments(text) : []
  // 글 속 코드({{{ }}}·`백틱`)는 옅은 배경으로 표시한다(lib/inlineCode.js, 뷰어와 같은 규칙). 글자 크기·여백은 건드리지 않는다(styles/editor-text.css .ic-hl).
  const codeLines = inlineCodeLineRanges(text)
  return text.split('\n').map((line, i) => {
    const heading = headingOn && headingFlags[i]
    // 제목 줄은 자동으로 강조가 켜진 상태이고, 그 밖의 줄(코드블록 안 포함)은 줄 여백의 점을 눌러 켠 줄(marks)만 강조한다.
    const className = heading ? 'eline eline-on eline-heading' : marked.has(i) ? 'eline eline-on' : 'eline'
    // 빈 줄은 <br> 로 한 줄 높이를 만든다(내용이 없으면 block 의 높이가 0 이 되어 입력칸과 줄 수가 어긋난다).
    return (
      <div key={i} className={className}>
        {line === '' ? <br /> : renderLineContent(line, footnoteLines[i], codeLines[i])}
      </div>
    )
  })
}

// 줄 하나의 내용. 각주가 있으면 조각마다 색 표시(span)를 입히되, 조각을 이은 글이 원래 줄과 다르면(줄 끝 \r 등) 안전하게 그냥 글로 둔다.
// codeRanges: 글 속 코드의 줄 안 위치([시작, 끝) 목록). 각주 조각 안에 있는 코드도 같이 표시한다.
function renderLineContent(line, segments, codeRanges = []) {
  const usable = segments && segments.map((s) => s.text).join('') === line ? segments : null
  if (!usable && codeRanges.length === 0) return line
  const base = usable ?? [{ text: line }]
  const out = []
  let offset = 0
  base.forEach((s, k) => {
    const inner = splitByRanges(s.text, offset, codeRanges).map((piece, n) =>
      piece.code ? (
        <span key={n} className="ic-hl">
          {piece.text}
        </span>
      ) : (
        piece.text
      ),
    )
    offset += s.text.length
    out.push(
      s.footnote === undefined ? (
        <Fragment key={k}>{inner}</Fragment>
      ) : (
        <span key={k} className={`fn-hl fn-c${s.footnote % 4}${s.br ? ' fn-br' : ''}`}>
          {inner}
        </span>
      ),
    )
  })
  return out
}

// 글 안의 위치(offset)에 해당하는 배경판(줄마다 <div> 하나)의 지점 [노드, 칸]. 빈 줄(<br>)이면 그 줄 요소의 맨 앞이다. 없으면 null.
// 줄 안에 색 표시(span)가 섞여 있어도 글자 노드를 차례로 세어 찾는다.
function backdropPoint(backdrop, text, offset) {
  const { line, column } = offsetToLineColumn(text, offset)
  const row = backdrop.children[line]
  if (!row) return null
  const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
  let remaining = column
  let node = walker.nextNode()
  let last = null
  while (node) {
    if (remaining <= node.length) return [node, remaining]
    remaining -= node.length
    last = node
    node = walker.nextNode()
  }
  return last ? [last, last.length] : [row, 0]
}

function ToolbarButton({ icon: Icon, label, title, onClick, active = false }) {
  return (
    <button type="button" className={`toolbar-btn ${active ? 'active' : ''}`} title={title} onClick={onClick}>
      <Icon size={14} strokeWidth={2} />
      <span>{label}</span>
    </button>
  )
}

export function EditorPane({ text, onChange, disabled }) {
  const textareaRef = useRef(null)
  const backdropRef = useRef(null)
  // 툴바 위에서 마우스 휠을 굴리면 좌우로 스크롤(스크롤바를 잡지 않아도 됨).
  const toolbarRef = useRef(null)
  useHorizontalWheelScroll(toolbarRef, !disabled)
  // 메뉴 "설정" > 정렬 단축키 "다시 누르면 뒤집기". 꺼져 있으면(기본) 정렬 단축키는 항상 오름차순이다.
  const sortFlip = useAppStore((s) => s.sortFlip)
  // 메뉴 "설정" > 타자기 스크롤: 0 = 끔(기본), 1~5 = 글 쓰는 줄이 머물 구역(편집창 세로 5등분, 1 맨 위쪽 ~ 5 맨 아래쪽).
  const typewriterZone = useAppStore((s) => s.typewriterZone)
  // 설정 메뉴 > 단축키…에서 바꾼 키(기능 id -> 조합). 줄 이동·복제·정렬 키 처리가 이것을 본다(lib/shortcuts.js).
  const shortcuts = useAppStore((s) => s.shortcuts)
  // 줄 여백: 줄 번호 표시 여부, 이 문서에서 점을 눌러 강조해 둔 줄(lib/lineMarks.js 규칙, 스토어가 줄 수 변화를 따라 옮겨 줌).
  const editorLineNumbers = useAppStore((s) => s.editorLineNumbers)
  const setEditorLineNumbers = useAppStore((s) => s.setEditorLineNumbers)
  const toggleLineMark = useAppStore((s) => s.toggleLineMark)
  const lineMarks = useAppStore((s) => (s.openPath ? s.lineMarks[s.openPath] : undefined) ?? NO_MARKS)
  const [gutterHover, setGutterHover] = useState(null) // { line, top, on } — 점이 보일 줄
  // 메뉴 "설정" > "제목 강조": 꺼 두면 제목 줄(=제목=)에 배경을 얹지 않는다(기본 켜짐).
  const headingHighlight = useAppStore((s) => s.headingHighlight)
  const footnoteColor = useAppStore((s) => s.footnoteColor)
  const highlightLines = useMemo(
    () => renderHighlightLines(text, lineMarks, headingHighlight, footnoteColor),
    [text, lineMarks, headingHighlight, footnoteColor],
  )
  const [tableModal, setTableModal] = useState(null)
  const [gradientModal, setGradientModal] = useState(null)
  const [fileSuggest, setFileSuggest] = useState(null)
  const [snippetSuggest, setSnippetSuggest] = useState(null)
  // 각주 편집: 커서가 각주([* ...]) 안에 있으면 그 옆에 "각주 편집" 단추(footnoteChip)가 뜨고, Alt+E 나 단추로 여러 줄 편집 상자(footnoteBox)를 연다.
  const [footnoteChip, setFootnoteChip] = useState(null) // { top, left }
  const [footnoteBox, setFootnoteBox] = useState(null) // { fn, value, top, left }
  const [findBar, setFindBar] = useState(null)
  const saveOpenFile = useAppStore((s) => s.saveOpenFile)
  const requestPrompt = useAppStore((s) => s.requestPrompt)
  const docIndex = useAppStore((s) => s.docIndex)
  const imageIndex = useAppStore((s) => s.imageIndex)
  const snippetIndex = useAppStore((s) => s.snippetIndex)
  const activeSnippetFolder = useAppStore((s) => s.activeSnippetFolder)
  // 자동 추천 팝업·스페이스바 치환·Alt+Enter 가 쓰는 상용구 — 활성 폴더 범위(기본 '전체'). 툴바
  // "상용구 삽입" 목록은 이 범위와 무관하게 전체를 쓰므로 snippetIndex 를 그대로 둔다.
  // 거기에 더해 모달의 "폴더별 사용"에서 체크를 푼 폴더의 상용구는 뺀다.
  const disabledSnippetFolders = useAppStore((s) => s.disabledSnippetFolders)
  const activeSnippets = useMemo(
    () => selectEnabledSnippets(selectActiveSnippets(Object.values(snippetIndex), activeSnippetFolder), disabledSnippetFolders),
    [snippetIndex, activeSnippetFolder, disabledSnippetFolders],
  )
  const snippetSuggestEnabled = useAppStore((s) => s.snippetSuggestEnabled)
  const snippetSpaceExpandEnabled = useAppStore((s) => s.snippetSpaceExpandEnabled)
  const dictMap = useAppStore((s) => s.dictMap)
  const importImage = useAppStore((s) => s.importImage)
  const openPath = useAppStore((s) => s.openPath)
  // 폴더 범위 영어 단어(lib/scopeWords.js) — 같은 범위(두 번째 단계 폴더, 설정에 따라 최상위 폴더 전체)의 다른 문서에서 쓴
  // 영어 단어를 상용구 추천 팝업 후보에 "단어" 항목으로 더한다. 추천 팝업에만 쓰고 스페이스바 치환·Alt+Enter 는 상용구만 쓴다.
  const scopeWordIndex = useAppStore((s) => s.scopeWordIndex)
  const wholeScopeTopFolders = useAppStore((s) => s.wholeScopeTopFolders)
  const workspacePath = useAppStore((s) => s.workspacePath)
  // 최상위 폴더 "AI챗" 안의 문서에서만 별표(*)를 치면 짝(**)을 맞춰 준다(규칙: lib/asteriskPair.js). asteriskFreshRef 는 방금 짝을 만든 자리(커서 위치)이다.
  const aiChatDoc = isAiChatDoc(openPath, workspacePath)
  const asteriskFreshRef = useRef(-1)
  const suggestEntries = useMemo(() => {
    if (!scopeWordIndex || !openPath || !workspacePath) return activeSnippets
    // 언어 폴더(C++, Java ...)의 상용구는 그 언어의 코드블록에서만 쓰이므로(lib/snippetLanguage.js) 같은 이름의 영어 단어를
    // 막는 데 쓰지 않는다. 코드블록 안에서 둘이 겹치면 scopeSnippetsToContext 가 단어 쪽을 뺀다.
    const excludeLower = new Set(
      activeSnippets.filter((entry) => folderGrammar(entry.category) === null).map((entry) => entry.title.toLowerCase()),
    )
    const words = wordCandidates(scopeWordIndex, {
      currentPath: openPath,
      root: workspacePath,
      wholeTops: wholeScopeTopFolders,
      excludeLower,
    })
    return words.length === 0 ? activeSnippets : [...activeSnippets, ...words]
  }, [scopeWordIndex, openPath, workspacePath, wholeScopeTopFolders, activeSnippets])
  const editorJumpOffset = useAppStore((s) => s.editorJumpOffset)
  const clearEditorJump = useAppStore((s) => s.clearEditorJump)
  const openDictModal = useAppStore((s) => s.openDictModal)
  const openSnippetModal = useAppStore((s) => s.openSnippetModal)
  const toggleSnippetSuggest = useAppStore((s) => s.toggleSnippetSuggest)
  const activeTabId = useAppStore((s) => s.activeTabId)

  // 상용구를 펼친 뒤 Tab 으로 건너뛸 자리들({#} 의 두 번째부터, lib/snippetExpansion.js) — { stops: 글 안의 위치들, length: 마지막으로
  // 본 글 길이 }. 글이 바뀔 때마다 위치를 맞추고(trackSnippetStops), 다 쓰거나 문서를 바꾸면 비운다.
  const snippetStopsRef = useRef(null)
  // 상용구 본문 `{!이름}` 이 실행하는 동작들 — 매 렌더마다 최신 함수로 바꿔 둔다(동작은 펼친 글을 지운 뒤에 불러서 옛 렌더의 글을 보면 안 된다).
  const snippetActionsRef = useRef({})
  // 각주 편집 상자가 열려 있으면 그 입력칸이 "지금 글을 고치는 곳"이다(상자는 FootnoteEditBox 가 등록). 상용구·링크 도우미가 본문과
  // 상자에서 같은 함수를 쓰도록, 고치는 입력칸(getArea)과 글 바꾸기(emitChange)를 한 곳에서 고른다.
  const assistRef = useRef(null)
  const getArea = () => assistRef.current?.area ?? textareaRef.current
  const emitChange = (value) => (assistRef.current ? assistRef.current.setValue(value) : onChange(value))
  useEffect(() => {
    snippetActionsRef.current = {
      표: openTableEditor,
      그라데이션: () => setGradientModal({ mode: 'text' }),
      이미지: insertImageRef,
      자료: insertDataRef,
      틀: insertTemplateCall,
      분류: insertCategory,
      별칭: insertAlias,
    }
  })

  // Switching to a different document should never leave a stale suggestion
  // popup floating over the new one — but this must key on openPath, not
  // text, since text also changes on every ordinary keystroke (that's the
  // case updateFileSuggest/updateSnippetSuggest is supposed to keep it open for).
  useEffect(() => {
    setFileSuggest(null)
    setSnippetSuggest(null)
    setFindBar(null)
    setFootnoteChip(null)
    setFootnoteBox(null)
    snippetStopsRef.current = null
  }, [openPath])

  // 이미지 공간 우클릭 "문서에 넣기" — 클립보드를 거치지 않고 커서 자리에 단독 줄로 넣는다(스토어 editorInsertRequest). 받으면 바로 지워서 한 번만 넣는다.
  // 효과(렌더 직후) 안에서 바로 넣으면 리액트가 입력 칸의 값을 옛 글로 되돌려 버려서(글자를 넣은 직후 옛 값으로 다시 저장됨) 한 틱 미룬다.
  const editorInsertRequest = useAppStore((s) => s.editorInsertRequest)
  const clearEditorInsert = useAppStore((s) => s.clearEditorInsert)
  useEffect(() => {
    if (!editorInsertRequest) return undefined
    const request = editorInsertRequest
    const timer = setTimeout(() => {
      const textarea = textareaRef.current
      if (textarea && !disabled) insertBlockText(textarea, onChange, request.text)
      clearEditorInsert(request.id)
    }, 0)
    return () => clearTimeout(timer)
  }, [editorInsertRequest, disabled, onChange, clearEditorInsert])

  // 탭 전환 시 에디터 스크롤 위치 복원 — activeTabId가 바뀔 때만(타이핑으로 text가 바뀔
  // 때마다는 아님) 그 탭에서 마지막으로 기억해 둔 위치로 되돌림. 실제 저장은 아래
  // textarea의 onScroll에서 매 스크롤마다 scrollMemory.js에 직접 씀 — 리액트 상태를 거치지
  // 않아 리렌더를 안 일으킴(이유는 scrollMemory.js 자체 주석 참고).
  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    const restored = getEditorScroll(activeTabId)
    textarea.scrollTop = restored
    if (backdropRef.current) backdropRef.current.scrollTop = restored
  }, [activeTabId])

  // 제목 줄 강조 배경이 실제 글자와 다른 줄에 겹쳐 보이던 버그 — 뒤에 깔린 하이라이트
  // 배경판(backdropRef)과 실제 textarea는 서로 다른 DOM 요소라 scrollTop을 따로
  // 들고 있는데, 지금까지는 textarea의 onScroll 이벤트가 실제로 발생할 때만 둘을
  // 맞췄음. 그런데 글자를 입력해서 내용 길이가 바뀌면(특히 커서를 따라 textarea가
  // 자동으로 스크롤될 때) 배경판 쪽 scrollHeight가 그 순간 아직 새 내용 기준으로
  // 다 안 커져 있어서 scrollTop을 못 따라가고 멈춰버리는 경우가 있었음 — "스크롤을
  // 위로 올렸다가 내리면 정상으로 보인다"는 제보가 바로 이 증상(수동 스크롤이
  // onScroll을 다시 발생시켜 그제서야 맞춰짐). text가 바뀔 때마다(탭 전환 포함) 커밋
  // 직후(페인트 전)에 textarea의 "지금 실제" scrollTop을 배경판에 강제로 다시
  // 맞춰서, 이벤트를 놓치는 경우가 있어도 다음 렌더에서 바로 복구되게 함.
  useLayoutEffect(() => {
    const textarea = textareaRef.current
    const backdrop = backdropRef.current
    if (!textarea || !backdrop) return
    backdrop.scrollTop = textarea.scrollTop
    backdrop.scrollLeft = textarea.scrollLeft
  }, [text])

  // Freshly created 문서/틀/자료/분류 open with no content yet — auto-focus
  // the editor so typing works immediately instead of requiring a manual
  // click into it. This doubles as the fix for a Windows-only Electron bug
  // (see FileTree.jsx's beginRename comment): a plain click into the
  // textarea right after a prompt modal closes or a sidebar item opens a
  // new document can look focused (blinking caret) while the OS never
  // actually routes keyboard input to it. refocusMainWindow() resyncs that,
  // but — same reasoning as PromptModal.jsx's own effect — the textarea
  // must be re-focused explicitly once that IPC round-trip actually
  // resolves; relying on the window regaining focus alone isn't enough.
  // Scoped to only-when-empty so opening an existing document to read it
  // doesn't steal focus away from the viewer pane.
  useEffect(() => {
    if (disabled) return
    const textarea = textareaRef.current
    if (!textarea || textarea.value) return
    // Immediate attempt first (same idea as a plain `autoFocus` — cheap,
    // and correct as long as the window isn't currently desynced), then a
    // second one once refocusMainWindow's IPC round-trip actually resolves,
    // which is the one that matters when it is.
    textarea.focus()
    getApi()
      .refocusWindow?.()
      ?.then(() => textarea.focus())
  }, [openPath, disabled])

  // A heading's [편집] link in the viewer (see ViewerPane.jsx's
  // handleWikiContentClick and wikiParser.js's editableOffsets) sets this
  // via requestEditorJump — a one-shot "jump the editor here, then forget
  // it" the same way promptRequest/resolvePrompt already works in this
  // store, since the offset is only meaningful once. Used to approximate the
  // target scroll position from a plain newline count, which undercounts
  // badly once any paragraph above the target is long enough to visually
  // wrap onto more than one line (routine in prose-heavy documents) — every
  // wrapped row past the first was invisible to a newline count, so the jump
  // landed short by however many wrapped rows came before it. Reusing the
  // same caret-mirror technique the autocomplete popups already use
  // (getContentTopOffset) measures the real, wrap-aware pixel position
  // instead.
  useEffect(() => {
    if (editorJumpOffset == null) return
    const textarea = textareaRef.current
    if (!textarea) return
    const offset = Math.min(editorJumpOffset, textarea.value.length)
    const contentTop = getContentTopOffset(textarea, offset)
    textarea.scrollTop = Math.max(0, contentTop - textarea.clientHeight / 3)
    if (backdropRef.current) backdropRef.current.scrollTop = textarea.scrollTop
    textarea.focus()
    textarea.setSelectionRange(offset, offset)
    clearEditorJump()
  }, [editorJumpOffset, clearEditorJump])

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

  // Recomputes (or closes) the 상용구 autocomplete popup — same idea as
  // updateFileSuggest, but [[파일: context always wins when both would
  // otherwise apply (rare overlap, but unambiguous priority beats a
  // flickering choice between two popups).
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

  function updateSnippetSuggest() {
    const textarea = getArea()
    if (!textarea) return
    // "타이핑 중 추천 팝업"이 꺼져 있어도 언어가 적힌 코드블록(```MySQL 등) 안에서는 켠다 —
    // 코드를 쓸 때는 단축어(SELECT 같은)를 바로 불러 쓸 수 있게. 블록 밖으로 나오면 다시 설정을
    // 따른다(꺼져 있으면 꺼짐, 켜져 있으면 켜짐). 판단 규칙은 lib/codeFence.js.
    const inCodeBlock = isInLanguageCodeFenceAt(textarea.value, textarea.selectionStart)
    // 추천 팝업이 꺼져 있어도 슬래시 명령(`/접기`)을 치는 중에는 그 명령들만 보여 준다 — 명령은 `/` 를 쳐서 불러 쓰는 것이라 설정과 무관하게 떠야 한다.
    const lineStartIdx = textarea.value.lastIndexOf('\n', textarea.selectionStart - 1) + 1
    const typingSlashCommand = SLASH_TYPING_RE.test(textarea.value.slice(lineStartIdx, textarea.selectionStart))
    const slashOnly = !snippetSuggestEnabled && !inCodeBlock
    if (slashOnly && !typingSlashCommand) {
      setSnippetSuggest(null)
      return
    }
    if (detectFileRefQuery(textarea)) {
      setSnippetSuggest(null)
      return
    }
    // 코드블록 안에서는 단어 중간(NAME 의 끝 E)부터 시작하는 글자로는 후보를 찾지 않는다.
    // 글에서는 언어 폴더의 상용구를 빼고, 코드블록 안에서는 그 언어의 폴더만 쓴다(lib/snippetLanguage.js).
    const context = snippetContextAt(textarea.value, textarea.selectionStart)
    const scoped = scopeSnippetsToContext(suggestEntries, context)
    const ctx = detectSnippetQuery(textarea, slashOnly ? scoped.filter(isSlashCommand) : scoped, {
      wordStartOnly: inCodeBlock,
      grammar: context?.grammar ?? null,
    })
    if (!ctx) {
      setSnippetSuggest(null)
      return
    }
    const caret = getCaretCoordinates(textarea, ctx.end)
    setSnippetSuggest({
      start: ctx.start,
      end: ctx.end,
      items: ctx.matches.slice(0, 8),
      activeIndex: 0,
      top: caret.top + caret.height,
      left: caret.left,
      mode: 'filter',
    })
  }

  // 상용구 본문 안의 {#} 마커는 치환 후 커서가 서야 할 자리를 가리킨다 — 마커 자체는
  // 지우고, 마커가 없으면 그냥 삽입된 본문 끝에 커서를 둔다. 팝업에서 고를 때
  // (selectSnippetSuggestItem)와 스페이스바 자동 치환(handleKeyDown)이 둘 다 이 함수를
  // 공유— 전자는 snippetSuggest.start/end, 후자는 직접 계산한 범위를 넘겨줌.
  // 본문 해석은 lib/snippetExpansion.js: 첫 {#} 는 커서 자리, 나머지 {#} 는 Tab 으로 건너뛸 자리, `{!이름}` 은 동작 실행.
  function commitSnippetExpansion(entry, start, end) {
    const textarea = getArea()
    if (!textarea) return
    const parsed = parseSnippetContent(entry.content)
    // 동작 본문(`{!표}`): 친 글자(`/표`)만 지우고 그 동작을 연다. 모르는 이름이면 본문을 글자 그대로 넣는다.
    const action = parsed.action ? snippetActionsRef.current[parsed.action] : null
    // 동작 본문({!표} 등)은 본문 전용이라 각주 상자에서는 실행하지 않는다(친 글자는 그대로 둔다).
    if (action && assistRef.current) {
      setSnippetSuggest(null)
      return
    }
    if (action) {
      replaceRange(textarea, start, end, '', emitChange)
      setSnippetSuggest(null)
      snippetStopsRef.current = null
      // 지운 글이 화면 상태에 반영된 뒤에 동작을 부른다(표 편집기는 지금 글에서 커서 자리의 표를 찾는다).
      setTimeout(() => snippetActionsRef.current[parsed.action]?.(), 0)
      return
    }
    const { text: content, caret, stops } = parsed.action ? { text: entry.content, caret: null, stops: [] } : parsed
    replaceRange(textarea, start, end, content, emitChange)
    setSnippetSuggest(null)
    // 방금 넣은 글이 emitChange 에서 옛 자리들을 밀지 않도록 글을 넣은 뒤에 새 자리들을 기억한다.
    snippetStopsRef.current = stops.length > 0 ? { stops: stops.map((stop) => start + stop), length: textarea.value.length } : null
    requestAnimationFrame(() => {
      textarea.focus()
      const pos = start + (caret ?? content.length)
      textarea.setSelectionRange(pos, pos)
    })
  }

  // 글이 바뀔 때마다 남은 Tab 자리들의 위치를 맞춘다(emitChange 에서 부른다). 바뀐 자리는 커서에서 거꾸로 센다.
  function trackSnippetStops(textarea) {
    const tracked = snippetStopsRef.current
    if (!tracked) return
    const delta = textarea.value.length - tracked.length
    const editAt = delta > 0 ? textarea.selectionStart - delta : textarea.selectionStart
    tracked.stops = shiftStops(tracked.stops, editAt, delta)
    tracked.length = textarea.value.length
  }

  function selectSnippetSuggestItem(entry) {
    if (!snippetSuggest) return
    commitSnippetExpansion(entry, snippetSuggest.start, snippetSuggest.end)
  }

  // Galpi의 isBpAuto(스페이스바 자동 치환) 포팅 — 커서 앞 줄의 끝부분이 등록된 상용구
  // 제목과 "정확히"(대소문자 구분) 일치하는지 확인. 규칙은 lib/snippetMatch.js. 같은 길이로
  // 여러 개(카테고리만 다른 동일 제목)가 동시에 걸리면 하나로 정할 수 없으니 applySnippetMatch
  // 가 숫자 선택 팝업을 띄움 — 이미 있는 snippetSuggest 'browse' 모드 렌더링을 그대로 재사용.
  // auto: 스페이스바 자동 치환(호출 항목 `printf` -> `printf();` 는 빼고 찾는다). 코드블록 안에서는 이름 중간에서 시작하는
  // 일치(`blueprint` 의 `print`)도 뺀다 — 규칙은 lib/snippetMatch.js.
  function detectExactSnippetMatch(textarea, snippetEntries, { auto = false } = {}) {
    if (textarea.selectionStart !== textarea.selectionEnd) return null
    const context = snippetContextAt(textarea.value, textarea.selectionStart)
    return findExactSnippetMatch(textarea.value, textarea.selectionStart, scopeSnippetsToContext(snippetEntries, context), {
      auto,
      wordBoundary: context !== null,
    })
  }

  // detectExactSnippetMatch가 찾은 후보를 실제로 적용 — 하나면 바로 치환, 여럿이면(카테고리만
  // 다른 동일 제목) 숫자 선택 팝업. 스페이스바 자동 치환과 Alt+Enter 수동 치환이 공유.
  function applySnippetMatch(match) {
    const textarea = getArea()
    if (!textarea) return
    if (match.matches.length === 1) {
      commitSnippetExpansion(match.matches[0], match.start, match.end)
      return
    }
    const caret = getCaretCoordinates(textarea, match.end)
    setSnippetSuggest({
      start: match.start,
      end: match.end,
      items: match.matches,
      activeIndex: 0,
      top: caret.top + caret.height,
      left: caret.left,
      mode: 'browse',
    })
  }

  // Alt+T 와 툴바 "상용구 등록" 버튼이 같이 씀 — 지금 선택된 글자(없으면 빈 값)를 본문 칸에
  // 채운 채로 상용구 모달을 엶. textarea 는 포커스를 잃어도(툴바 버튼을 눌러도) 선택 영역을
  // 그대로 기억하므로 버튼으로 열어도 같은 값을 읽을 수 있음.
  function openSnippetModalWithSelection() {
    const textarea = getArea()
    if (!textarea) return
    const { selectionStart, selectionEnd } = textarea
    openSnippetModal(selectionStart !== selectionEnd ? textarea.value.slice(selectionStart, selectionEnd) : '')
  }

  // 툴바 "상용구 삽입" 버튼 — 필터링 없이 전체 상용구를 카테고리/제목 순으로 나열하고,
  // 앞 9개는 1~9 숫자키로도 바로 선택 가능(방향키+Enter/Tab도 그대로 동작).
  function openSnippetBrowser() {
    const textarea = textareaRef.current
    if (!textarea) return
    const items = Object.values(snippetIndex).sort(
      (a, b) => a.category.localeCompare(b.category, 'ko') || a.title.localeCompare(b.title, 'ko'),
    )
    if (items.length === 0) {
      useAppStore.getState().showNotice('등록된 상용구가 없습니다. 사이드바의 "상용구"에서 먼저 추가하세요.')
      return
    }
    textarea.focus()
    const pos = textarea.selectionStart
    const caret = getCaretCoordinates(textarea, pos)
    setSnippetSuggest({
      start: pos,
      end: textarea.selectionEnd,
      items,
      activeIndex: 0,
      top: caret.top + caret.height,
      left: caret.left,
      mode: 'browse',
    })
  }

  // 매치 하나를 선택 영역으로 만들고([편집] 점프와 같은 getContentTopOffset 기법으로) 그
  // 위치가 보이게 스크롤 — 텍스트가에어리어엔 "이 매치들 전부 하이라이트" 같은 기능이
  // 없어서(플레인 텍스트 요소라 오버레이 없이는 불가능), 브라우저 기본 선택 하이라이트로
  // 현재 매치 하나만 표시하는 식으로 단순화함(대부분의 찾기 기능이 실제로 이렇게 동작함).
  //
  // 편집기로 포커스를 옮기지 않는다 — 옮기면 찾기 칸에서 글을 칠 때 첫 글자에서 포커스가 편집기로 넘어가 다음 글자가 문서의 선택된
  // 글을 덮어쓰고, Enter(다음 찾기)를 거듭 누르면 문서에 줄바꿈이 들어갔다(2026-10-15 발견). 포커스가 없는 입력칸은 선택 색이
  // 그려지지 않으므로, 현재 찾은 글은 아래 effect(find-current)가 편집기 뒤쪽 표시층에 따로 칠한다.
  function selectFindMatch(index, matches) {
    const textarea = textareaRef.current
    const match = matches[index]
    if (!textarea || !match) return
    textarea.setSelectionRange(match.start, match.end)
    const contentTop = getContentTopOffset(textarea, match.start)
    textarea.scrollTop = Math.max(0, contentTop - textarea.clientHeight / 3)
  }

  // 아래 여섯 함수 전부 setFindBar에 "prev => {...실제 치환/포커스 이동...}" 형태의
  // 업데이터를 넘기지 않도록 주의해서 짬 — React 18 StrictMode는 개발 모드에서 상태
  // 업데이터 함수를 일부러 두 번 호출해 부작용(side effect)을 잡아내는데, replaceRange나
  // selectFindMatch 같은 실제 DOM 조작을 업데이터 안에 넣으면 그 두 번째 호출이 이미 한 번
  // 치환된 텍스트를 기준으로 또 치환을 시도해서 결과가 꼬임(실제로 "모두 바꾸기"가 이 문제로
  // 처음엔 동작하지 않았음). 그래서 여기서는 항상: 현재 findBar 상태를 읽어 부작용을 먼저
  // 다 실행한 뒤, setFindBar에는 순수한 객체(또는 그 결과만 반영하는 업데이터)만 넘김.
  function openFindBar(mode) {
    const textarea = textareaRef.current
    const selectedText =
      textarea && textarea.selectionStart !== textarea.selectionEnd
        ? textarea.value.slice(textarea.selectionStart, textarea.selectionEnd)
        : ''
    const query = selectedText || findBar?.query || ''
    const matches = textarea ? findAllMatches(textarea.value, query) : []
    const currentIndex = nearestMatchIndex(matches, textarea?.selectionStart ?? 0)
    if (currentIndex !== -1) selectFindMatch(currentIndex, matches)
    setFindBar({ mode, query, replaceQuery: findBar?.replaceQuery ?? '', matches, currentIndex })
    // 이미 열려 있는 상태에서 Ctrl+F/Ctrl+Shift+F를 다시 눌렀을 때도(포커스가 그 사이 다시
    // 텍스트에어리어로 돌아가 있을 수 있음) 검색어 입력칸으로 포커스를 되돌려줌.
    requestAnimationFrame(() => {
      document.querySelector('.find-bar-input')?.focus()
      document.querySelector('.find-bar-input')?.select()
    })
  }

  // 현재 찾은 글을 편집기 뒤쪽 표시층(배경판)에 칠한다 — 찾기 칸에 포커스가 있어도 어디가 찾은 글인지 보이게 하려는 것이다.
  // CSS 사용자 지정 강조(CSS.highlights)로 칠하고(스타일: styles/editor-toolbar.css 의 ::highlight(find-current)), 찾기 바를 닫거나 글이 바뀌어 그 자리가
  // 더 이상 찾은 글이 아니면 지운다. 규칙: lib/docFind.js 의 isMatchCurrent·offsetToLineColumn.
  useEffect(() => {
    const backdrop = backdropRef.current
    const match = findBar?.matches[findBar.currentIndex]
    if (!backdrop || !isMatchCurrent(text, match, findBar?.query) || typeof Highlight === 'undefined' || !CSS.highlights) return undefined
    const start = backdropPoint(backdrop, text, match.start)
    const end = backdropPoint(backdrop, text, match.end)
    if (!start || !end) return undefined
    const range = document.createRange()
    range.setStart(...start)
    range.setEnd(...end)
    CSS.highlights.set('find-current', new Highlight(range))
    return () => CSS.highlights.delete('find-current')
  }, [findBar, text])

  function closeFindBar() {
    setFindBar(null)
    textareaRef.current?.focus()
  }

  function updateFindQuery(query) {
    const textarea = textareaRef.current
    const matches = textarea ? findAllMatches(textarea.value, query) : []
    const currentIndex = nearestMatchIndex(matches, textarea?.selectionStart ?? 0)
    if (currentIndex !== -1) selectFindMatch(currentIndex, matches)
    setFindBar((prev) => prev && { ...prev, query, matches, currentIndex })
  }

  function findNext() {
    if (!findBar || findBar.matches.length === 0) return
    const currentIndex = (findBar.currentIndex + 1) % findBar.matches.length
    selectFindMatch(currentIndex, findBar.matches)
    setFindBar((prev) => prev && { ...prev, currentIndex })
  }

  function findPrev() {
    if (!findBar || findBar.matches.length === 0) return
    const currentIndex = (findBar.currentIndex - 1 + findBar.matches.length) % findBar.matches.length
    selectFindMatch(currentIndex, findBar.matches)
    setFindBar((prev) => prev && { ...prev, currentIndex })
  }

  // replaceRange 는 편집기에 포커스를 줘야 글을 바꿀 수 있어서(execCommand), 바꾼 뒤에 포커스를 원래 입력칸으로 돌려 놓는다 —
  // 그러지 않으면 바꿀 내용 칸에서 Enter 를 거듭 눌렀을 때 두 번째부터 문서에 줄바꿈이 들어간다.
  function restoreFocus(element) {
    if (element && element !== textareaRef.current && element.isConnected) element.focus()
  }

  function replaceCurrentMatch() {
    const textarea = textareaRef.current
    if (!textarea || !findBar || findBar.currentIndex === -1) return
    const previousFocus = document.activeElement
    const { start, end } = findBar.matches[findBar.currentIndex]
    replaceRange(textarea, start, end, findBar.replaceQuery, onChange)
    const matches = findAllMatches(textarea.value, findBar.query)
    const currentIndex = nearestMatchIndex(matches, start + findBar.replaceQuery.length)
    if (currentIndex !== -1) selectFindMatch(currentIndex, matches)
    setFindBar((prev) => prev && { ...prev, matches, currentIndex })
    restoreFocus(previousFocus)
  }

  function replaceAllMatches() {
    const textarea = textareaRef.current
    if (!textarea || !findBar || findBar.matches.length === 0) return
    // 모두 바꾸기는 한 번의 편집으로 한다(lib/docFind.js 의 replaceAllEdit) — 줄바꿈처럼 매치가 수천 개여도 느리지 않고, Ctrl+Z 한 번으로
    // 전부 되돌아온다. 예전에는 매치마다 따로 바꿔서 매치 수만큼 느리고 되돌리기도 그만큼 눌러야 했다.
    const previousFocus = document.activeElement
    const edit = replaceAllEdit(textarea.value, findBar.matches, findBar.replaceQuery)
    if (edit) replaceRange(textarea, edit.from, edit.to, edit.insert, onChange)
    setFindBar((prev) => prev && { ...prev, matches: [], currentIndex: -1 })
    restoreFocus(previousFocus)
  }

  // 타자기 스크롤 — 커서 줄의 가운데가 편집창의 고른 구역(typewriterZone)에 오도록 편집창을 스크롤한다. 끔(0)이면 아무것도 하지 않는다.
  // 글을 쓸 때는 onChange 에서 바로(브라우저가 스크롤을 맞춘 직후, 그려지기 전에) 부르고, 커서를 옮기는 키는 다음 프레임에(키의 기본
  // 동작으로 커서가 옮겨진 뒤) 부른다. 마우스 클릭·휠 스크롤에는 반응하지 않는다. 계산 규칙은 lib/typewriterScroll.js.
  function recenterCaret() {
    if (!typewriterZone) return
    const textarea = textareaRef.current
    if (!textarea || textarea.disabled || !canTypewrite(textarea.value.length)) return
    // 선택을 늘리는 중이면 움직이는 쪽 끝(방향이 뒤쪽이면 시작, 아니면 끝)을 따라간다.
    const caret = textarea.selectionDirection === 'backward' ? textarea.selectionStart : textarea.selectionEnd
    const target = typewriterScrollTop({
      caretTop: getContentTopOffset(textarea, caret),
      lineHeight: parseFloat(window.getComputedStyle(textarea).lineHeight) || 20,
      clientHeight: textarea.clientHeight,
      scrollHeight: textarea.scrollHeight,
      zone: typewriterZone,
    })
    if (target === null || Math.abs(target - textarea.scrollTop) < 1) return
    textarea.scrollTop = target
    if (backdropRef.current) backdropRef.current.scrollTop = target
  }

  function handleKeyDown(e) {
    const textarea = e.currentTarget
    // 각주 편집 상자 안(assistRef)에서는 본문 전용인 것(타자기 위치, 각주 상자 열기, 찾기, 저장)을 건너뛴다.
    const inBox = assistRef.current !== null
    if (!inBox && typewriterZone && isTypewriterNavKey(e.key)) requestAnimationFrame(recenterCaret)
    if (fileSuggest) {
      if (e.key === 'ArrowDown' && !e.altKey) {
        e.preventDefault()
        setFileSuggest((s) => s && { ...s, activeIndex: Math.min(s.activeIndex + 1, s.items.length - 1) })
        return
      }
      if (e.key === 'ArrowUp' && !e.altKey) {
        e.preventDefault()
        setFileSuggest((s) => s && { ...s, activeIndex: Math.max(s.activeIndex - 1, 0) })
        return
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && fileSuggest.items.length > 0) {
        e.preventDefault()
        selectFileSuggestItem(fileSuggest.items[fileSuggest.activeIndex])
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setFileSuggest(null)
        return
      }
    }
    if (snippetSuggest) {
      if (e.key === 'ArrowDown' && !e.altKey) {
        e.preventDefault()
        // navigated: 방향키로 후보를 직접 골랐다는 표시 — 코드블록 안에서 Enter 가 확정할지 가르는 기준.
        setSnippetSuggest((s) => s && { ...s, navigated: true, activeIndex: Math.min(s.activeIndex + 1, s.items.length - 1) })
        return
      }
      if (e.key === 'ArrowUp' && !e.altKey) {
        e.preventDefault()
        setSnippetSuggest((s) => s && { ...s, navigated: true, activeIndex: Math.max(s.activeIndex - 1, 0) })
        return
      }
      if (snippetSuggest.mode === 'browse' && !e.ctrlKey && !e.metaKey && !e.altKey && /^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1
        if (idx < snippetSuggest.items.length) {
          e.preventDefault()
          selectSnippetSuggestItem(snippetSuggest.items[idx])
          return
        }
      }
      // 코드블록 안에서는 방향키로 고르기 전의 Enter 는 확정하지 않고 줄바꿈으로 둔다(팝업은 닫음).
      // Tab 은 어디서나 확정. 이유는 lib/snippetMatch.js 의 enterAcceptsSuggestion.
      const inCodeBlock = isInLanguageCodeFenceAt(textarea.value, textarea.selectionStart)
      if (e.key === 'Enter' && !enterAcceptsSuggestion({ inCodeBlock, navigated: !!snippetSuggest.navigated })) {
        setSnippetSuggest(null)
      } else if ((e.key === 'Enter' || e.key === 'Tab') && snippetSuggest.items.length > 0) {
        e.preventDefault()
        selectSnippetSuggestItem(snippetSuggest.items[snippetSuggest.activeIndex])
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setSnippetSuggest(null)
        return
      }
    }
    // 스페이스바 자동 치환(snippetSpaceExpandEnabled) — 팝업(snippetSuggestEnabled)과는
    // 독립적으로 켜고 끌 수 있음. 정확히 일치하는 후보가 하나면 그 자리에서 바로 치환하고,
    // 길이가 같은 후보가 여럿(카테고리만 다른 동일 제목)이면 숫자 선택 팝업을 띄움. 타이핑
    // 중 추천 팝업(filter 모드)이 이미 떠 있어도 막지 않음 — Galpi 원본도 스페이스를 누르면
    // 그 팝업은 닫고 나서 정확 일치 검사를 그대로 이어감(이 줄이 없으면 제목과 정확히
    // 일치하는 접두사 팝업이 항상 먼저 떠 있는 상태라 스페이스바 치환이 사실상 평생 발동을
    // 못 함 — 실제로 이 버그로 처음 구현했을 때 스페이스바 치환이 전혀 동작하지 않았음).
    if (snippetSpaceExpandEnabled && e.key === ' ' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
      if (snippetSuggest) setSnippetSuggest(null)
      const match = detectExactSnippetMatch(textarea, activeSnippets, { auto: true })
      if (match) {
        e.preventDefault()
        applySnippetMatch(match)
        return
      }
    }
    // Alt+Enter — Galpi의 isManual 수동 치환 포팅. snippetSpaceExpandEnabled 설정과
    // 무관하게 항상 동작함(툴바의 "상용구 삽입"과 같은 성격의 수동 트리거). 정확히 일치하는
    // 후보가 없으면 아무 표시 없이 그냥 평소 Alt+Enter처럼 줄바꿈이 들어감(Galpi 원본도
    // 이 경우 e.preventDefault()를 안 불러서 기본 동작이 그대로 진행됨 — 여기서도 동일).
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key === 'Enter') {
      if (snippetSuggest) setSnippetSuggest(null)
      const match = detectExactSnippetMatch(textarea, activeSnippets)
      if (match) {
        e.preventDefault()
        applySnippetMatch(match)
        return
      }
    }
    // Alt+T / Alt+Shift+T — 갈피와 같은 상용구 단축키(판별은 snippetShortcuts.js).
    //  Alt+T: 상용구 모달 열기. 선택된 텍스트가 있으면 새 상용구의 "본문" 칸에 미리 채움.
    //  Alt+Shift+T: 타이핑 중 추천 팝업 켜기/끄기(켜졌는지는 툴바 마술봉 버튼 색으로 보임).
    const snippetShortcut = matchSnippetShortcut(e)
    if (snippetShortcut) {
      e.preventDefault()
      if (snippetShortcut === 'toggle-suggest') {
        toggleSnippetSuggest()
        setSnippetSuggest(null)
      } else {
        openSnippetModalWithSelection()
      }
      return
    }
    // Alt+E — 커서가 있는 각주([* ...])를 여러 줄 편집 상자로 연다(각주 안이 아니면 아무것도 하지 않고 키를 그대로 둔다).
    if (!inBox && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.code === 'KeyE' || e.key.toLowerCase() === 'e') && !e.nativeEvent.isComposing) {
      if (openFootnoteBox()) {
        e.preventDefault()
        return
      }
    }
    // Alt+Shift+H — 한자(사전) 등록. 선택된 텍스트가 있으면 그걸 "원문" 칸에 미리 채운 채로
    // 사전 모달을 열어서, 선택 → 단축키 → 한자만 입력하고 저장으로 바로 등록할 수 있게 함.
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'h') {
      e.preventDefault()
      const { selectionStart, selectionEnd } = textarea
      const selected = selectionStart !== selectionEnd ? textarea.value.slice(selectionStart, selectionEnd) : ''
      openDictModal(selected)
      return
    }
    // Alt+H — 고유명사 사전 순환치환(다른 Alt+Shift+H 단축키와 안 겹치게 Shift 안 눌렸을
    // 때만). 매치가 없어도 이 앱 안에서 예약된 조합으로 취급해 항상 여기서 소비한다.
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key.toLowerCase() === 'h') {
      e.preventDefault()
      const pos = textarea.selectionStart
      if (pos !== textarea.selectionEnd) return
      const result = resolveCycleReplacement(textarea.value.slice(0, pos), dictMap)
      if (!result) return
      const start = pos - result.matchLength
      replaceRange(textarea, start, pos, result.replacement, emitChange)
      requestAnimationFrame(() => {
        textarea.focus()
        const newPos = start + result.replacement.length
        textarea.setSelectionRange(newPos, newPos)
      })
      return
    }
    // Ctrl+F 찾기 / Ctrl+Shift+F 찾아 바꾸기 — caps lock 등으로 e.key 대소문자가 꼬일 수
    // 있어 toLowerCase 비교 + shiftKey로 모드를 가름(대문자 F 자체에 기대지 않음).
    if (!inBox && (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      openFindBar(e.shiftKey ? 'replace' : 'find')
      return
    }
    // Ctrl+S/B/U — Caps Lock이 켜진 상태에서는 e.key가 's' 대신 'S'로 오는데(Caps Lock은
    // 글자 키에 한해 Shift와 똑같이 대소문자를 뒤집음) 예전엔 여기서 소문자만 비교하고
    // 있었음 — 그래서 "처음엔 되다가 쓰다 보면 갑자기 안 됨, 그러다 또 됨" 현상이 실제로
    // Caps Lock이 켜져 있던 동안엔 이 세 단축키가 전부 조용히 무시되고 있었던 것. Ctrl+F와
    // 똑같이 toLowerCase 비교로 통일.
    if (!inBox && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      // Docs already autosave 800ms after the last keystroke — Ctrl+S here
      // only needs to stop the browser's own "Save Page As" dialog and,
      // since the user reached for it anyway, save immediately instead of
      // making them wait out the debounce.
      e.preventDefault()
      saveOpenFile()
      return
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault()
      // 굵게 — 글을 선택했으면 감싼 뒤 커서는 닫는 ''' 바깥 오른쪽에 둔다. 선택이 없으면 '''|''' 가운데(글을 써야
      // 하므로). 닫는 ''' 앞에서 → 키를 누르면 ''' 를 한 번에 건너뛴다(아래 atomicStep).
      wrapSelection(textarea, "'''", "'''", emitChange, { caretAfter: true })
      return
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'u') {
      e.preventDefault()
      wrapSelection(textarea, '__', '__', emitChange)
      return
    }
    // Alt+←/→ — 줄 처음/끝으로 이동(Home/End 키가 없는 노트북용), Alt+Shift+←/→ 는 거기까지 선택.
    // 이 키는 창 "뒤로 가기" 로도 쓰일 수 있어서 항상 기본 동작을 막는다. 규칙은 lib/lineEdge.js.
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault()
      const r = moveToLineEdge(
        textarea.value,
        textarea.selectionStart,
        textarea.selectionEnd,
        textarea.selectionDirection,
        e.key === 'ArrowLeft' ? 'start' : 'end',
        e.shiftKey,
      )
      textarea.setSelectionRange(r.start, r.end, r.direction)
      updateFileSuggest()
      updateSnippetSuggest()
      return
    }
    // ```yml 코드블록 안: 줄 앞 공백 구간에서 Backspace 는 2칸씩 지운다(lib/yamlEdit.js).
    if (e.key === 'Backspace' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && !e.nativeEvent.isComposing) {
      const edit = yamlBackspaceEdit(textarea.value, textarea.selectionStart, textarea.selectionEnd)
      if (edit) {
        e.preventDefault()
        replaceRange(textarea, edit.from, edit.to, '', emitChange)
        return
      }
    }
    // ←/→, Shift+←/→, Backspace, Delete — 굵게 표시 ''' 와 줄 맨 앞 들여쓰기(공백 4칸)를 한 덩어리로 움직이고 지운다.
    // 한글 조합 중에는 건드리지 않는다. 마우스 클릭으로 ''' 사이에 커서를 놓는 것은 막을 수 없다. 규칙은 lib/atomicTokens.js.
    if (!e.ctrlKey && !e.altKey && !e.metaKey && !e.nativeEvent.isComposing) {
      const { value, selectionStart, selectionEnd, selectionDirection } = textarea
      const hasSelection = selectionStart !== selectionEnd
      const arrow = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
      const erase = e.shiftKey ? 0 : e.key === 'Backspace' ? -1 : e.key === 'Delete' ? 1 : 0
      if (arrow !== 0 && (e.shiftKey || !hasSelection)) {
        const backward = hasSelection && selectionDirection === 'backward'
        const focus = hasSelection && !backward ? selectionEnd : selectionStart
        const anchor = hasSelection && !backward ? selectionStart : hasSelection ? selectionEnd : selectionStart
        const target = atomicStep(value, focus, arrow, { tokens: !isInCodeFenceAt(value, focus) })
        if (target !== null) {
          e.preventDefault()
          if (e.shiftKey) {
            textarea.setSelectionRange(Math.min(anchor, target), Math.max(anchor, target), target < anchor ? 'backward' : 'forward')
          } else {
            textarea.setSelectionRange(target, target)
          }
          updateFileSuggest()
          updateSnippetSuggest()
          return
        }
      }
      if (erase !== 0 && !hasSelection) {
        const range = atomicDeleteRange(value, selectionStart, erase, { tokens: !isInCodeFenceAt(value, selectionStart) })
        if (range) {
          e.preventDefault()
          replaceRange(textarea, range.from, range.to, '', emitChange)
          return
        }
      }
    }
    // Ctrl+/ — 코드블록(```) 안에서 현재 줄(선택했으면 걸친 줄 전체)을 주석 처리하고, 이미 주석이면 푼다.
    // 주석 기호는 코드블록의 언어(```sql -> --, ```js -> //)를 따른다(규칙은 lib/codeComment.js). 슬래시는
    // 키보드 배열에 따라 e.key 가 다를 수 있어 물리 키(e.code)도 본다. 코드블록 밖이면 null 이라 지나간다.
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === '/' || e.code === 'Slash' || e.code === 'NumpadDivide')) {
      const direction = textarea.selectionDirection
      const edit = toggleCommentEdit(textarea.value, textarea.selectionStart, textarea.selectionEnd)
      if (edit) {
        e.preventDefault()
        replaceRange(textarea, edit.from, edit.to, edit.insert, emitChange)
        requestAnimationFrame(() => {
          textarea.focus()
          textarea.setSelectionRange(edit.selStart, edit.selEnd, direction)
        })
        return
      }
    }
    // Ctrl+` — 선택에 걸친 줄들을 이름순(가나다·ABC·숫자 크기순)으로 정렬하고, 이미 오름차순이면 내림차순으로 뒤집는다. 선택이
    // 없거나 한 줄뿐이거나 코드블록 여는·닫는 줄이 들어 있으면 sortLinesEdit 가 null 을 줘서 지나간다(규칙은 lib/lineSort.js).
    // 백틱은 키보드 배열에 따라 e.key 가 다를 수 있어 물리 키(e.code)도 본다.
    if (matchesShortcut(e.nativeEvent, shortcuts['line.sort'])) {
      const edit = sortLinesEdit(textarea.value, textarea.selectionStart, textarea.selectionEnd, { flip: sortFlip })
      e.preventDefault()
      if (edit) {
        replaceRange(textarea, edit.from, edit.to, edit.insert, emitChange)
        requestAnimationFrame(() => {
          textarea.focus()
          textarea.setSelectionRange(edit.selStart, edit.selEnd)
        })
      }
      return
    }
    // Ctrl+Shift+` — 선택에 걸친 줄들을 "묶음" 단위로 이름순 정렬한다(맨 윗줄 글자 기준, 딸린 줄은 함께 움직임). 묶음은 들여쓰기나
    // 목록 표시(*, 1.)·빈 줄로 나뉜다(규칙은 lib/blockSort.js). Shift 가 눌리면 US 배열에서 e.key 가 '~' 가 되므로 물리 키(e.code)도 본다.
    if (matchesShortcut(e.nativeEvent, shortcuts['line.blockSort'])) {
      const edit = blockSortEdit(textarea.value, textarea.selectionStart, textarea.selectionEnd, { flip: sortFlip })
      e.preventDefault()
      if (edit) {
        replaceRange(textarea, edit.from, edit.to, edit.insert, emitChange)
        requestAnimationFrame(() => {
          textarea.focus()
          textarea.setSelectionRange(edit.selStart, edit.selEnd)
        })
      }
      return
    }
    // Alt+↑/↓ — 현재 줄(선택했으면 선택에 걸친 줄 전체)을 위·아래 줄과 자리를 바꾼다(VS Code 의 줄 이동). 추천 팝업이 떠 있어도(팝업의 ↑/↓ 는 Alt 가 없을 때만 후보를 고른다) 줄을 옮기고, 팝업은 닫는다. 맨 윗줄·맨 아랫줄에서는 아무 일도 없다.
    // 규칙은 lib/lineMove.js. 한글 조합 중 여부는 nativeEvent 에 있다. 선택 방향(앞->뒤/뒤->앞)은 옮긴 뒤에도 유지한다.
    const lineMoveDirection = isLineMoveKey(e.nativeEvent, { up: shortcuts['line.moveUp'], down: shortcuts['line.moveDown'] })
    if (lineMoveDirection !== null) {
      e.preventDefault()
      setFileSuggest(null)
      setSnippetSuggest(null)
      const selectionDirection = textarea.selectionDirection
      const edit = moveLinesEdit(textarea.value, textarea.selectionStart, textarea.selectionEnd, lineMoveDirection)
      if (edit) {
        replaceRange(textarea, edit.from, edit.to, edit.insert, emitChange)
        requestAnimationFrame(() => {
          textarea.focus()
          textarea.setSelectionRange(edit.selStart, edit.selEnd, selectionDirection)
        })
      }
      return
    }
    // Ctrl+D — 현재 줄(선택했으면 선택에 걸친 줄 전체)을 아래에 복제한다. MySQL Workbench 의 줄 복제와 같고
    // 문서 어디서나 된다(처음에는 코드블록 안만 됐다). 한글 입력 상태에서는 e.key 가 자모일 수 있어 물리 키
    // (e.code)도 본다. 복제하면 코드블록(```) 구조가 깨지는 줄(여는 줄만, 닫는 줄만 등)이면 duplicateLinesEdit 이
    // null 을 줘서 아무것도 안 하고 지나간다.
    if (matchesShortcut(e.nativeEvent, shortcuts['line.duplicate'])) {
      const edit = duplicateLinesEdit(textarea.value, textarea.selectionStart, textarea.selectionEnd)
      if (edit) {
        e.preventDefault()
        replaceRange(textarea, edit.insertAt, edit.insertAt, edit.insertText, emitChange)
        requestAnimationFrame(() => {
          textarea.focus()
          textarea.setSelectionRange(edit.selStart, edit.selEnd)
        })
        return
      }
    }
    // Ctrl+Shift+Alt+- — 취소선. code로 체크(물리 키 기준) — Shift가 눌린 상태에서는
    // 키보드 배열에 따라 e.key가 '-'가 아니라 '_' 등으로 올 수 있어 code가 더 안전함.
    if (e.ctrlKey && e.shiftKey && e.altKey && (e.code === 'Minus' || e.code === 'NumpadSubtract')) {
      e.preventDefault()
      wrapSelection(textarea, '~~', '~~', emitChange)
      return
    }
    // Tab — 여러 줄을 선택했으면 걸친 줄 전체를 들여쓰고, Shift+Tab 은 내어쓴다(선택이 없어도 현재 줄).
    // 그 밖에는 커서 자리에 공백 4칸. 규칙은 lib/lineIndent.js.
    if (e.key === 'Tab') {
      e.preventDefault()
      // 상용구를 펼친 직후에는 Tab 이 남은 {#} 자리로 건너뛴다(예: /접기 → 제목 칸에서 Tab → 내용 칸). 갈 자리가 없으면 평소 Tab.
      if (!e.shiftKey && snippetStopsRef.current && textarea.selectionStart === textarea.selectionEnd) {
        const jump = nextStop(snippetStopsRef.current.stops, textarea.selectionStart)
        if (jump) {
          snippetStopsRef.current.stops = jump.rest
          textarea.setSelectionRange(jump.stop, jump.stop)
          return
        }
        snippetStopsRef.current = null
      }
      const direction = textarea.selectionDirection
      // ```yml / ```yaml 코드블록 안에서는 들여쓰기 한 칸이 공백 2칸이다(YAML 은 탭 문자를 쓸 수 없다). 규칙은 lib/yamlEdit.js.
      const inYaml = isInYamlFenceAt(textarea.value, textarea.selectionStart)
      const edit = indentLinesEdit(textarea.value, textarea.selectionStart, textarea.selectionEnd, e.shiftKey, inYaml ? YAML_INDENT_UNIT : undefined)
      if (edit) {
        if (edit.insert !== textarea.value.slice(edit.from, edit.to)) {
          replaceRange(textarea, edit.from, edit.to, edit.insert, emitChange)
        }
        requestAnimationFrame(() => {
          textarea.focus()
          textarea.setSelectionRange(edit.selStart, edit.selEnd, direction)
        })
        return
      }
      replaceRange(textarea, textarea.selectionStart, textarea.selectionEnd, inYaml ? ' '.repeat(YAML_INDENT_UNIT) : INDENT, emitChange)
      return
    }
    // 숫자패드 Enter: 그 자리에 [br](줄 안 줄바꿈)을 넣는다(lib/numpadEnter.js). 그냥 Enter·Shift+Enter 는 그대로다. 아래 위키 링크·목록 이어쓰기 처리가 숫자패드
    // Enter 도 Enter 로 받으므로 그보다 먼저 본다. 한글 조합 중에는 건드리지 않는다. 입력칸의 되돌리기가 이어지도록 replaceRange 로 넣는다.
    if (isNumpadEnterKey(e) && !e.nativeEvent.isComposing) {
      e.preventDefault()
      replaceRange(textarea, textarea.selectionStart, textarea.selectionEnd, '[br]', emitChange)
      return
    }
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey && isInsideWikiLink(textarea)) {
      // Enter while the cursor sits right before the ]] closing an open
      // [[문서명 — almost always true right after typing [[, since that
      // auto-pairs to [[|]] — jumps past the ]] and resolves the link
      // (same as if ]] had just been typed) instead of splitting the
      // still-open [[...]] across two lines, which would break it.
      e.preventDefault()
      const newPos = textarea.selectionStart + 2
      textarea.setSelectionRange(newPos, newPos)
      maybeAutoResolveLink(textarea, docIndex, emitChange)
      updateFileSuggest()
      updateSnippetSuggest()
      return
    }
    // `* 항목`·`1. 항목`·`> 인용` 줄에서 Enter — 아래 줄에 같은 표시(`* `, 다음 번호, `> `)를 이어 만들고, 표시만 있는 빈 줄에서 Enter 하면
    // 그 표시를 지워 목록·인용을 끝낸다. 표시 없이 들여쓴 줄은 같은 들여쓰기를 이어주고(코드블록 안에서는 이것만 한다), 들여쓰기만 있는
    // 줄에서 Enter 하면 들여쓰기가 지워진다. 한글 조합 중 Enter(글자 확정)는 건드리지 않는다. 규칙은 lib/listContinue.js.
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !e.nativeEvent.isComposing) {
      const edit = yamlEnterEdit(textarea.value, textarea.selectionStart, textarea.selectionEnd) ?? listContinueEdit(textarea.value, textarea.selectionStart, textarea.selectionEnd)
      if (edit) {
        e.preventDefault()
        replaceRange(textarea, edit.from, edit.to, edit.insert, emitChange)
        requestAnimationFrame(() => {
          textarea.focus()
          textarea.setSelectionRange(edit.caret, edit.caret)
        })
        return
      }
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      const { selectionStart, selectionEnd, value } = textarea
      // 줄에 ``` 가 완성되면(백틱 2개 뒤에 세 번째를 침) 아래 줄에 닫는 ``` 를 같이 넣고
      // 커서는 여는 ``` 바로 뒤에 둔다 — 언어 이름(```sql)을 이어 쓰고 Enter 하면 두 줄 사이로
      // 들어간다. 이미 열린 코드블록 안에서 치는 ``` 는 닫는 줄이라 건드리지 않는다(규칙은
      // lib/codeFence.js 의 fenceAutoCloseEdit).
      if (e.key === '`') {
        const edit = fenceAutoCloseEdit(value, selectionStart, selectionEnd)
        if (edit) {
          e.preventDefault()
          replaceRange(textarea, selectionStart, selectionEnd, edit.insert, emitChange)
          requestAnimationFrame(() => {
            textarea.focus()
            textarea.setSelectionRange(selectionStart + edit.caret, selectionStart + edit.caret)
          })
          return
        }
      }
      // 별표 짝 맞추기("AI챗" 폴더 문서만). 방금 짝을 만든 자리는 기억해 두었다가 바로 이어서 치는 별표(굵게)·공백(목록 표시)에만 쓴다.
      const asteriskFresh = asteriskFreshRef.current
      if (e.key !== 'Shift') asteriskFreshRef.current = -1
      if (aiChatDoc && (e.key === '*' || e.key === ' ')) {
        const edit = asteriskPairEdit(value, selectionStart, selectionEnd, e.key, asteriskFresh)
        if (edit) {
          e.preventDefault()
          if (edit.type === 'move') {
            textarea.setSelectionRange(edit.caret, edit.caret)
            return
          }
          replaceRange(textarea, edit.from, edit.to, edit.insert, emitChange)
          textarea.setSelectionRange(edit.selStart, edit.selEnd)
          if (edit.fresh) asteriskFreshRef.current = edit.selStart
          requestAnimationFrame(() => {
            textarea.focus()
            textarea.setSelectionRange(edit.selStart, edit.selEnd)
          })
          return
        }
      }
      if (AUTO_PAIR_CLOSERS.has(e.key) && selectionStart === selectionEnd && value[selectionStart] === e.key) {
        e.preventDefault()
        const newPos = selectionStart + 1
        textarea.setSelectionRange(newPos, newPos)
        // Stepping over an already-there closer (see the comment above
        // AUTO_PAIR_CLOSERS) only moves the cursor — no text actually
        // changes, so no input/emitChange event fires. That's exactly how a
        // real person types "]]" to close a [[문서명]] (the opener already
        // auto-inserted both closing brackets; typing "]" twice just walks
        // past them) — so without this, manually typing out the closing
        // brackets never triggered the auto-resolve rewrite, only pasting
        // a whole "[[...]]" at once did. Harmless no-op for any other
        // closer/context; it only ever matches right after "]]". Same
        // reasoning applies to the [[파일: suggestion popup below — closing
        // it here too, since stepping past ]] this way needs the same
        // explicit nudge emitChange would otherwise give it for free.
        maybeAutoResolveLink(textarea, docIndex, emitChange)
        updateFileSuggest()
        updateSnippetSuggest()
        return
      }
      if (Object.prototype.hasOwnProperty.call(AUTO_PAIRS, e.key)) {
        e.preventDefault()
        const closer = AUTO_PAIRS[e.key]
        if (selectionStart !== selectionEnd) {
          wrapSelection(textarea, e.key, closer, emitChange)
        } else {
          replaceRange(textarea, selectionStart, selectionEnd, `${e.key}${closer}`, emitChange)
          requestAnimationFrame(() => {
            textarea.focus()
            textarea.setSelectionRange(selectionStart + 1, selectionStart + 1)
          })
        }
      }
    }
  }

  // 각주 편집 상자가 본문과 같은 입력 도우미(상용구 팝업·괄호 자동 닫기·링크 보조 등)를 쓰게 하는 연결. 규칙은 모두 위의 본문 함수를 그대로 쓴다.
  const footnoteAssist = {
    register: (target) => {
      assistRef.current = target
      if (!target) {
        setFileSuggest(null)
        setSnippetSuggest(null)
      }
    },
    onKeyDown: (e) => handleKeyDown(e),
    onChange: (e, setValue) => {
      trackSnippetStops(e.target)
      const rewrote = maybeAutoResolveLink(e.target, docIndex, setValue)
      if (!rewrote) setValue(e.target.value)
      updateFileSuggest()
      updateSnippetSuggest()
    },
    onCursorMove: () => {
      updateFileSuggest()
      updateSnippetSuggest()
    },
    onBlur: () => {
      setFileSuggest(null)
      setSnippetSuggest(null)
    },
  }

  function openTableEditor() {
    const textarea = textareaRef.current
    if (!textarea) return
    const cursorPos = textarea.selectionStart
    const existing = findTableBlock(text, cursorPos)
    if (existing) {
      const headerRow = existing.rows[0]?.filter((c) => !c.mergedInto).every((c) => c.header) ?? false
      setTableModal({
        range: [existing.blockStart, existing.blockEnd],
        initialRows: existing.rows.map((row) =>
          row.map(({ text, bg, color, align, bold, colspan, rowspan, mergedInto, extraAttrs }) => ({
            text,
            bg,
            color,
            align,
            bold,
            colspan,
            rowspan,
            mergedInto,
            extraAttrs,
          })),
        ),
        initialHeaderRow: headerRow,
      })
    } else {
      setTableModal({ range: [cursorPos, cursorPos], initialRows: null, initialHeaderRow: true })
    }
  }

  function confirmTableEditor(markup) {
    const [start, end] = tableModal.range
    const textarea = textareaRef.current
    replaceRange(textarea, start, end, markup, onChange)
    setTableModal(null)
    requestAnimationFrame(() => {
      textarea.focus()
      const pos = start + markup.length
      textarea.setSelectionRange(pos, pos)
    })
  }

  function handleColorPicked(hex) {
    wrapSelection(textareaRef.current, `{{{${hex} `, '}}}', onChange)
  }

  const wrap = (before, after = before) => wrapSelection(textareaRef.current, before, after, onChange)
  const linePrefix = (prefix) => insertLinePrefix(textareaRef.current, prefix, onChange)
  const blockInsert = (block) => insertBlockText(textareaRef.current, onChange, block)

  async function insertCategory() {
    const result = await requestPrompt({
      title: '분류 추가',
      fields: [{ key: 'name', label: '분류 이름', placeholder: '예: 포켓몬/세계관' }],
    })
    if (result?.name) blockInsert(`[[분류:${result.name}]]`)
  }

  async function insertAlias() {
    const result = await requestPrompt({
      title: '별칭 추가',
      fields: [
        {
          key: 'name',
          label: '별칭',
          placeholder: '예: 치고마 (검색만 이 문서로 연결 — 화면엔 안 보임)',
        },
      ],
    })
    if (result?.name) blockInsert(`[[별칭:${result.name}]]`)
  }

  async function insertDataRef() {
    const result = await requestPrompt({
      title: '자료 불러오기',
      fields: [
        { key: 'type', label: '유형', placeholder: '예: 기술, 특성' },
        { key: 'name', label: '이름', placeholder: '예: 번개펀치' },
      ],
    })
    if (result?.type && result?.name) blockInsert(`[[자료:${result.type}/${result.name}]]`)
  }

  async function insertTemplateCall() {
    const result = await requestPrompt({
      title: '틀 불러오기',
      fields: [
        { key: 'name', label: '틀 이름', placeholder: '예: 포켓몬정보상자' },
        { key: 'params', label: '매개변수 (선택) — 이름=값, 쉼표로 구분', placeholder: '예: 이름=피카츄, 타입=전기', required: false },
      ],
    })
    if (!result?.name) return
    const paramList = result.params
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
    const paramsMarkup = paramList.map((p) => `|${p}`).join('')
    blockInsert(`{{틀:${result.name}${paramsMarkup}}}`)
  }

  // Opens the native file picker (via the store, which delegates to
  // electron/main.js) and, once something's actually been imported, inserts
  // the reference right away — no separate naming step needed since the
  // picked file's own name becomes the registered image name.
  async function insertImageRef() {
    const name = await importImage()
    if (name) blockInsert(`[[파일:${name}]]`)
  }

  return (
    <div className="editor-pane">
      {!disabled && (
        <div className="editor-toolbar" ref={toolbarRef}>
          <div className="toolbar-group">
            <ToolbarButton icon={Heading1} label="제목" title="제목 (=텍스트=)" onClick={() => wrap('=')} />
            <ToolbarButton icon={List} label="목록" title="목록 (* 항목)" onClick={() => linePrefix('* ')} />
            <ToolbarButton icon={Quote} label="인용" title="인용 (> 인용)" onClick={() => linePrefix('> ')} />
            <ToolbarButton icon={Minus} label="구분선" title="구분선" onClick={() => blockInsert('----')} />
            <ToolbarButton icon={ListTree} label="목차" title="자동 목차 ([목차])" onClick={() => blockInsert('[목차]')} />
          </div>

          <div className="toolbar-divider" />

          <div className="toolbar-group">
            <ToolbarButton icon={Bold} label="굵게" title="굵게 ('''텍스트''')" onClick={() => wrap("'''")} />
            <ToolbarButton icon={Italic} label="기울임" title="기울임 (''텍스트'')" onClick={() => wrap("''")} />
            <ToolbarButton icon={Underline} label="밑줄" title="밑줄 (__텍스트__)" onClick={() => wrap('__')} />
            <ToolbarButton icon={Strikethrough} label="취소선" title="취소선 (~~텍스트~~)" onClick={() => wrap('~~')} />
            <ToolbarButton icon={Superscript} label="위첨자" title="위첨자 (^^텍스트^^)" onClick={() => wrap('^^')} />
            <ToolbarButton icon={Subscript} label="아래첨자" title="아래첨자 (,,텍스트,,)" onClick={() => wrap(',,')} />
            <span className="toolbar-color-label">
              <Palette size={14} strokeWidth={2} />
              글자색
            </span>
            <ColorPicker value={null} onChange={handleColorPicked} title="글자 색 (선택한 텍스트에 적용)" />
          </div>

          <div className="toolbar-divider" />

          <div className="toolbar-group">
            <ToolbarButton icon={Asterisk} label="각주" title="각주 ([* 내용])" onClick={() => wrap('[* ', ']')} />
            <ToolbarButton
              icon={ChevronDown}
              label="접기"
              title="접기/펼치기 블록 삽입"
              onClick={() => blockInsert(FOLDING_TEMPLATE)}
            />
            <ToolbarButton
              icon={Sparkles}
              label="그라데이션"
              title="그라데이션 편집기 열기 (텍스트/표 셀 모두 안에서 전환 가능)"
              onClick={() => setGradientModal({ mode: 'text' })}
            />
            <ToolbarButton icon={Table2} label="표" title="표 삽입/편집" onClick={openTableEditor} />
            <ToolbarButton icon={Tags} label="분류" title="분류 추가 ([[분류:이름]])" onClick={insertCategory} />
            <ToolbarButton
              icon={Tag}
              label="별칭"
              title="검색용 별칭 추가 ([[별칭:이름]] — 이 이름으로 검색하면 이 문서가 나옴, 화면엔 표시 안 됨)"
              onClick={insertAlias}
            />
            <ToolbarButton
              icon={Database}
              label="자료 불러오기"
              title="저장된 자료 카드 삽입 ([[자료:유형/이름]], 그 줄에 단독으로 있어야 카드로 보임)"
              onClick={insertDataRef}
            />
            <ToolbarButton
              icon={LayoutTemplate}
              label="틀 불러오기"
              title="틀 삽입 ({{틀:이름}}, 매개변수 지정 가능 — 실제 나무위키 틀 문법)"
              onClick={insertTemplateCall}
            />
            <ToolbarButton
              icon={ImageIcon}
              label="이미지"
              title="이미지 가져오기 ([[파일:이름]] — 파일 선택 후 바로 삽입, 그 줄에 단독으로 있어야 그림으로 보임)"
              onClick={insertImageRef}
            />
            <ToolbarButton
              icon={Zap}
              label="상용구 삽입"
              title="등록된 상용구 전체 목록에서 골라 삽입 (앞 9개는 숫자키 1~9로도 선택 — 발동 단축어를 직접 타이핑해도 자동완성됨)"
              onClick={openSnippetBrowser}
            />
            <ToolbarButton
              icon={BookmarkPlus}
              label="상용구 등록"
              title="새 상용구 등록 (Alt+T) — 글자를 선택해 두면 그 내용이 본문에 채워진 채로 열림"
              onClick={openSnippetModalWithSelection}
            />
            <ToolbarButton
              icon={WandSparkles}
              label="추천 팝업"
              active={snippetSuggestEnabled}
              title={
                snippetSuggestEnabled
                  ? '타이핑 중 상용구 추천 팝업 켜짐 (Alt+Shift+T 또는 클릭하면 꺼짐)'
                  : '타이핑 중 상용구 추천 팝업 꺼짐 (Alt+Shift+T 또는 클릭하면 켜짐)'
              }
              onClick={toggleSnippetSuggest}
            />
            <ToolbarButton
              icon={ListOrdered}
              label="줄 번호"
              active={editorLineNumbers}
              title={
                editorLineNumbers
                  ? '줄 번호와 줄 강조 점 켜짐 (클릭하면 꺼짐) — 줄 왼쪽의 점을 누르면 그 줄이 강조됩니다'
                  : '줄 번호와 줄 강조 점 꺼짐 (클릭하면 켜짐)'
              }
              onClick={() => setEditorLineNumbers(!editorLineNumbers)}
            />
          </div>
        </div>
      )}
      <div className={`editor-text-wrap${editorLineNumbers ? ' with-gutter' : ''}`}>
        <div ref={backdropRef} className="editor-highlight-backdrop" aria-hidden="true">
          {highlightLines}
        </div>
        <textarea
          ref={textareaRef}
          className={`editor-textarea${gutterHover ? ' in-gutter' : ''}`}
          value={text}
          disabled={disabled}
          placeholder={
            disabled
              ? ''
              : '=제목=\n\n나무위키 스타일 문법으로 작성하세요.\n\'\'\'굵게\'\'\', __밑줄__, ~~취소선~~, \'\'기울임\'\'\n[* 각주 내용]\n* 목록\n> 인용\n||=칸1=||=칸2=||\n||값1||값2||\n#태그1 #태그2\n\n위 툴바 버튼으로도 문법을 몰라도 서식을 넣을 수 있습니다.'
          }
          onChange={(e) => {
            trackSnippetStops(e.target)
            const rewrote = maybeAutoResolveLink(e.target, docIndex, onChange)
            if (!rewrote) onChange(e.target.value)
            updateFileSuggest()
            updateSnippetSuggest()
            updateFootnoteChip()
            recenterCaret()
          }}
          onKeyDown={handleKeyDown}
          onMouseMove={(e) => {
            const hit = gutterHit(e)
            setGutterHover((prev) => {
              if (!hit) return prev === null ? prev : null
              return prev && prev.line === hit.line && prev.top === hit.top && prev.on === hit.on ? prev : hit
            })
          }}
          onMouseLeave={() => setGutterHover(null)}
          onMouseDown={(e) => {
            // 줄 여백의 점을 누르면 그 줄 강조를 켜고 끈다(제목 줄은 항상 켜져 있어서 바뀌지 않는다). 글 커서는 옮기지 않는다.
            const hit = gutterHit(e)
            if (!hit) return
            e.preventDefault()
            if (!hit.heading) {
              toggleLineMark(hit.line)
              setGutterHover({ ...hit, on: !hit.on }) // 눌러서 켜졌으면 빈 점 대신 채워진 점이 보이게(마우스를 움직이기 전에도)
            }
          }}
          onClick={() => {
            updateFileSuggest()
            updateSnippetSuggest()
            updateFootnoteChip()
          }}
          onKeyUp={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
              updateFileSuggest()
              updateSnippetSuggest()
            }
            if (!e.altKey && !e.ctrlKey && !e.metaKey && e.key !== 'Escape') updateFootnoteChip()
          }}
          onBlur={() => {
            setFileSuggest(null)
            setSnippetSuggest(null)
            setFootnoteChip(null)
          }}
          onScroll={(e) => {
            setEditorScroll(activeTabId, e.target.scrollTop)
            setGutterHover(null)
            setFootnoteChip((prev) => (prev === null ? prev : null))
            if (backdropRef.current) backdropRef.current.scrollTop = e.target.scrollTop
          }}
          spellCheck={false}
        />
        {editorLineNumbers && gutterHover && !gutterHover.on && (
          <div className="editor-gutter-dot" style={{ top: gutterHover.top + 9 }} aria-hidden="true" />
        )}
      </div>
      {findBar && (
        <FindReplaceBar
          state={findBar}
          onQueryChange={updateFindQuery}
          onReplaceQueryChange={(replaceQuery) => setFindBar((prev) => prev && { ...prev, replaceQuery })}
          onNext={findNext}
          onPrev={findPrev}
          onReplaceOne={replaceCurrentMatch}
          onReplaceAll={replaceAllMatches}
          onClose={closeFindBar}
        />
      )}
      {fileSuggest && (
        <div className="file-suggest-menu" style={{ top: fileSuggest.top, left: fileSuggest.left }}>
          {fileSuggest.items.length === 0 ? (
            <div className="file-suggest-empty">일치하는 이미지가 없습니다.</div>
          ) : (
            fileSuggest.items.map((name, i) => (
              <div
                key={name}
                className={`file-suggest-item ${i === fileSuggest.activeIndex ? 'active' : ''}`}
                onMouseDown={(e) => {
                  e.preventDefault()
                  selectFileSuggestItem(name)
                }}
              >
                <img className="file-suggest-thumb" src={imageIndex[name].dataUrl} alt="" />
                <span>{name}</span>
              </div>
            ))
          )}
        </div>
      )}
      {footnoteChip && !footnoteBox && (
        <button
          type="button"
          className="footnote-edit-chip"
          style={{ top: footnoteChip.top, left: footnoteChip.left }}
          title="이 각주를 여러 줄 상자에서 고칩니다 (Alt+E)"
          onMouseDown={(e) => {
            e.preventDefault()
            openFootnoteBox()
          }}
        >
          각주 편집 <kbd>Alt+E</kbd>
        </button>
      )}
      {footnoteBox && (
        <FootnoteEditBox
          key={`${footnoteBox.fn.start}:${footnoteBox.fn.end}`}
          initialValue={footnoteBox.value}
          top={footnoteBox.top}
          left={footnoteBox.left}
          assist={footnoteAssist}
          onOpenDict={openDictModal}
          onOpenSnippetModal={openSnippetModal}
          onApply={applyFootnoteBox}
          onCancel={cancelFootnoteBox}
        />
      )}
      {snippetSuggest && (
        <div className="file-suggest-menu snippet-suggest-menu" style={{ top: snippetSuggest.top, left: snippetSuggest.left }}>
          {snippetSuggest.items.length === 0 ? (
            <div className="file-suggest-empty">일치하는 상용구가 없습니다.</div>
          ) : (
            snippetSuggest.items.map((entry, i) => (
              <div
                key={`${entry.category}/${entry.title}`}
                className={`file-suggest-item ${i === snippetSuggest.activeIndex ? 'active' : ''}`}
                onMouseDown={(e) => {
                  e.preventDefault()
                  selectSnippetSuggestItem(entry)
                }}
              >
                {snippetSuggest.mode === 'browse' && i < 9 && <span className="snippet-suggest-badge">{i + 1}</span>}
                <span>{entry.title}</span>
                <span className="snippet-suggest-category">{entry.category}</span>
              </div>
            ))
          )}
        </div>
      )}
      {tableModal && (
        <TableEditorModal
          initialRows={tableModal.initialRows}
          initialHeaderRow={tableModal.initialHeaderRow}
          onCancel={() => setTableModal(null)}
          onConfirm={confirmTableEditor}
        />
      )}
      {gradientModal && (
        <GradientEditorModal
          initialMode={gradientModal.mode}
          onCancel={() => setGradientModal(null)}
          onConfirm={(markup) => {
            blockInsert(markup)
            setGradientModal(null)
          }}
        />
      )}
    </div>
  )
}
