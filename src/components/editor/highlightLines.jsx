// Copyright (c) dendr000. MIT License.
// 입력칸 뒤에 겹쳐 그리는 배경판(제목 줄·각주·글 속 코드 강조)의 내용.
import { Fragment } from 'react'
import { offsetToLineColumn } from '../../lib/docFind.js'
import { headingLineFlags } from '../../lib/editorHeading.js'
import { footnoteLineSegments } from '../../lib/footnoteEdit.js'
import { inlineCodeLineRanges, splitByRanges } from '../../lib/inlineCode.js'

// lib/wiki/blocks.js의 HEADING_EQ_RE와 같은 모양(=제목= ~ ======제목======) — 편집기 폰트가
// 구분하기 힘들다는 피드백에 맞춰, 문단(제목) 줄만 배경을 얹어 눈에 띄게 함. 진짜 문법
// 강조(색칠)까지는 아니고 "이 줄이 제목이다"만 표시하는 가벼운 수준 — 일반 <textarea>는
// 글자 하나하나를 다른 색으로 칠할 방법이 없어서(그러려면 contentEditable로 통째로 바꿔야
// 함, 실행취소/IME 등 기존 동작이 전부 걸려 있어 위험도가 큼), 실제 글자는 여전히 진짜
// textarea가 그대로 그리고, 그 뒤에 깔린 이 배경만 흉내냄(withCaretMirror와 같은 기법 —
// 보이지 않는 거울 텍스트 뒤에 하이라이트 막대만 살아남게).

// 입력칸(textarea) 뒤에 같은 글을 보이지 않게 겹쳐 그리는 "배경판"의 내용. 글 한 줄(논리 줄)마다 block 하나(div.eline)를
// 만든다 — 줄바꿈 문자를 따로 넣지 않으므로(block 은 앞뒤가 자동으로 줄 경계) 이전에 제목 span 안의 줄바꿈 문자가 빈 줄을
// 하나 더 만들어 높이가 어긋나던 문제(docs/troubleshooting.md 2026-10-02)가 생기지 않는다. 줄마다 block 이면
// 줄 번호(CSS counter)를 그 줄의 첫 화면 줄 옆에 붙이고, 줄 위치(offsetTop)를 바로 읽어 점 클릭의 줄을 찾을 수 있다.
// 입력칸과 같은 폭·글꼴·줄 높이·여백이어야 줄 위치가 맞는다(styles/editor-text.css 의 .editor-highlight-backdrop 와
// tests/components/editorLayers.test.js 참고).
export function renderHighlightLines(text, marks, headingOn = true, footnoteOn = true) {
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
export function backdropPoint(backdrop, text, offset) {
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
