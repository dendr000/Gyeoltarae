// Copyright (c) dendr000. MIT License.
// 줄 단위 문법의 모양, 코드블록, {{{ }}} 블록의 끝 찾기, 제목 위치
import { resolveCodeLanguage, highlightCode } from '../codeHighlight.js'
import { escapeHtml } from './htmlEscape.js'
import { slugifyName } from './links.js'

export const TOC_PLACEHOLDER = '@@WIKIDESK_TOC_PLACEHOLDER@@'
export const TAG_LINE_RE = /^(?:\s*#[^\s#]+)+\s*$/
export const TAG_TOKEN_RE = /#([^\s#]+)/g
// 제목: `== 제목 ==` (펼친 채로), `==# 제목 #==` (처음부터 접힌 채로 — 나무위키와 같음). 두 번째 묶음이 접힘 표시(#)이고, 닫는 쪽에도
// 같은 표시가 있어야 접힌 제목이다(한쪽에만 있으면 # 는 제목 글자로 본다).
export const HEADING_EQ_RE = /^(={1,6})(#?)[ \t]*(.+?)[ \t]*\2\1$/
// 대시 3~7개. 나무위키 문법은 4~7개(굵기 4단계)인데, 마크다운처럼 3개만 써도 구분선이
// 되도록 3개도 받는다(굵기는 4개와 같은 가장 얇은 것).
export const HR_RE = /^(-{3,7})$/
// Single-pipe-wrapped line (not the double-pipe ||...|| of a real row) —
// a caption placed on its own line right before or after a table block.
export const TABLE_CAPTION_RE = /^\|([^|]+)\|$/
export const LIST_RE = /^(\*+)\s+(.+)$/
// 1~3자리 숫자만 번호 목록이다. "2024. 11. 19. 작성" 같은 날짜 줄(4자리 연도)이 목록이 되지 않게 한다.
export const OLIST_RE = /^(\d{1,3})\.\s+(.+)$/
export const QUOTE_RE = /^(>+)\s?(.*)$/
export const BLOCK_OPEN_RE = /^\{\{\{(.*)$/

// 코드블록의 HTML. 윗줄(언어 이름 + 복사 버튼)과 본문(pre)으로 이뤄지고, 복사 버튼의
// 클릭은 뷰어가 받아서 처리한다(ViewerPane.jsx → codeCopy.js). 버튼 안 아이콘은
// 마크업이 아니라 CSS(styles/viewer-code.css .wiki-code-copy-icon)가 assets/icons 의 svg 로 그린다.
// 언어 이름(```MySQL, {{{#!syntax js}}} 등)을 아는 이름이면 윗줄에 정식 이름으로 보여 주고
// 글자에 색을 입힌다(codeHighlight.js). 모르는 이름은 적은 그대로 보여 주기만 한다.
// 펜스(여는 줄·닫는 줄) 규칙은 codeFence.js — 편집기의 자동 닫기와 같은 규칙을 쓴다.
export function renderCodeBlock(body, rawLang = '') {
  const language = resolveCodeLanguage(rawLang)
  const label = language ? `<span class="wiki-code-lang">${escapeHtml(language.label)}</span>` : ''
  const highlighted = language?.grammar ? highlightCode(body, language.grammar) : null
  const codeTag = highlighted === null ? '<code>' : '<code class="hljs">'
  return (
    `<div class="wiki-code-wrap">` +
    `<div class="wiki-code-head">${label}` +
    `<button type="button" class="wiki-code-copy" title="코드 복사" aria-label="코드 복사">` +
    `<span class="wiki-code-copy-icon" aria-hidden="true"></span>` +
    `<span class="wiki-code-copy-label">복사</span></button></div>` +
    `<pre class="wiki-code">${codeTag}${highlighted ?? escapeHtml(body)}</code></pre></div>`
  )
}

// Finds where a multi-line {{{ ... }}} block (folding/code/style) actually
// closes, starting the search at lines[fromIdx] with the caller's own {{{
// already counted as depth 1. Real namu wiki lets the closing }}} sit right
// at the end of the last content line (e.g. "__내용__}}}") instead of
// requiring it alone on its own line, and — like mergeMultilineTableRows
// already does for table cells — a nested {{{...}}} inside the body (an
// inline {{{+1 ...}}} span, another folding block, etc.) must not be
// mistaken for the outer close, so this tracks nesting depth rather than
// just scanning for a bare "}}}" line.
export function findMultilineBlockEnd(lines, fromIdx) {
  let depth = 1
  for (let idx = fromIdx; idx < lines.length; idx += 1) {
    const line = lines[idx]
    let pos = 0
    while (pos < line.length) {
      if (line.startsWith('{{{', pos)) {
        depth += 1
        pos += 3
      } else if (line.startsWith('}}}', pos)) {
        depth -= 1
        pos += 3
        if (depth === 0) {
          return { endLineIdx: idx, bodyOnLastLine: line.slice(0, pos - 3), trailing: line.slice(pos) }
        }
      } else {
        pos += 1
      }
    }
  }
  return null
}

// Finds a genuine block-open `{{{` within a single line that does NOT
// close before that line ends — i.e. one that MUST continue as a
// multi-line block (folding/wiki/style/syntax) — and returns its position,
// or -1 if the line is fully balanced (every {{{ on it already has its own
// matching }}} before the line ends, the ordinary case for things like an
// inline {{{#색상 텍스트}}} span used mid-sentence). Tracks nesting depth
// the same way findMultilineBlockEnd does, so a block that itself opens
// another one on the same line (unusual, but not incorrect) still resolves
// to the OUTERMOST unclosed position — only recorded when depth is 0 right
// before that {{{, and cleared back to -1 every time depth returns to 0.
//
// Used by parseWikiText's main loop to split a line at this position (see
// its own comment) when it's not already at column 0 — real namu wiki
// recognizes a block-open like {{{#!wiki}}} anywhere on its line, but this
// parser's line array otherwise only checks position 0 (BLOCK_OPEN_RE).
// That gap is invisible for hand-written documents (nobody writes a block
// open mid-sentence), but very real for a 틀's own body once expanded: see
// expandParamsAndConditionals — removing a falsy {{{#!if}}} deletes its own
// newlines along with it, so whatever sat right before and right after it
// in the raw template source can end up butted together on one line with
// no separator at all, and a {{{#!wiki}}} that follows silently stops
// being recognized as a block at all (renders as a literal escaped code
// block instead) purely because it no longer starts a line.
export function findUnclosedBlockOpen(line) {
  let depth = 0
  let openPos = -1
  let pos = 0
  while (pos < line.length) {
    if (line.startsWith('{{{', pos)) {
      if (depth === 0) openPos = pos
      depth += 1
      pos += 3
    } else if (line.startsWith('}}}', pos)) {
      if (depth > 0) depth -= 1
      if (depth === 0) openPos = -1
      pos += 3
    } else {
      pos += 1
    }
  }
  return depth > 0 ? openPos : -1
}

// Deliberately NOT position-based (it used to be `h${index}-...`) — a pure
// function of the heading's own text is what lets [[문서명#제목]] compute
// the right id without needing to know anything else about that document.
export function slugifyHeading(text) {
  return `h-${slugifyName(text)}`
}

// Finds where each `=제목=`-style heading starts in the ORIGINAL, unexpanded
// editor text — used only so a heading's [편집] link (see the
// heading-rendering block in parseWikiText) can tell EditorPane.jsx where
// to jump the cursor. Returns a `find(level, text)` closure the main parse
// loop calls once per heading it renders, in the same top-to-bottom order
// it walks them, so a monotonic single cursor into rawSource — not a count
// per "level:text" key — is what actually keeps the two in lock-step: a
// heading that came from an expanded {{틀:...}} call exists in the expanded
// text the main loop walks but not in rawSource at all, so find() simply
// fails for it (no offset, no [편집] link — correct, since "jump this
// document's editor to it" has no right answer for text that actually lives
// in a different, template document) WITHOUT consuming/advancing past a
// later real heading that happens to share the same level+text. A previous
// version counted occurrences per key instead, which broke exactly in that
// case — a template-original heading whose text collided with a real one
// elsewhere silently ate that real heading's slot, sending [편집] to the
// wrong place (or nowhere) for it and everything after.
export function createRawHeadingOffsetFinder(rawSource) {
  const source = rawSource ?? ''
  const re = /^[ \t]*(={1,6})(#?)[ \t]*(.+?)[ \t]*\2\1[ \t]*$/gm
  let cursor = 0
  return function find(level, text) {
    re.lastIndex = cursor
    let m
    while ((m = re.exec(source))) {
      if (m[1].length === level && m[3] === text) {
        cursor = re.lastIndex
        return m.index
      }
    }
    // No match from `cursor` onward — this heading has no raw counterpart
    // (template-originated). Reset lastIndex (exec running to the end just
    // now leaves it at 0) so the NEXT heading's search still starts from
    // the same `cursor`, not from the start of the document.
    re.lastIndex = cursor
    return undefined
  }
}
