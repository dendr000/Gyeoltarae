// 제작자(Creator): dendr000 · 制作者: dendr000 · المُنشئ: dendr000
// hex: 43726561746f723a2064656e6472303030 ("Creator: dendr000")
// Namu Wiki-style markup parser (basic + a practical subset of advanced syntax).
import { matchCodeFenceOpen, isCodeFenceClose } from './codeFence.js'
import { CALLOUT_TYPES, resolveCalloutType } from './calloutBlock.js'
import { applySmartQuotes } from './smartQuotes.js'
import { preserveSpaces } from './preserveSpaces.js'
import { extractMath, restoreMath, restoreRawMath } from './mathRender.js'
import { wrapSections } from './sectionFold.js'
import { parsePlaylistHeader } from './playlistBlock.js'
import { footnoteRegExp } from './footnoteSyntax.js'
import { escapeHtml } from './wiki/htmlEscape.js'
import { sanitizeStyleString, sanitizeGlobalStyleBlock, parseWikiAttrs, ALLOWED_WIKI_TAGS, LANG_CODE_RE, CLASS_NAME_RE, contrastTextColor } from './wiki/style.js'
import { applyInline, headingLabel } from './wiki/inline.js'
import { TOC_PLACEHOLDER, TAG_LINE_RE, TAG_TOKEN_RE, HEADING_EQ_RE, HR_RE, TABLE_CAPTION_RE, LIST_RE, OLIST_RE, QUOTE_RE, BLOCK_OPEN_RE, renderCodeBlock, findMultilineBlockEnd, findUnclosedBlockOpen, slugifyHeading, createRawHeadingOffsetFinder } from './wiki/blocks.js'
import { mergeMultilineTableRows, parseTableRow } from './wiki/tableRows.js'
import { listDepthByIndent, buildNestedList, buildNestedQuote } from './wiki/lists.js'
import { CATEGORY_LINK_RE, extractCategories, extractCategoryTags, ALIAS_TAG_RE, DATA_REF_LINE_RE, renderDataCard, FILE_REF_LINE_RE, renderImageBlock, renderPlaylist } from './wiki/refs.js'
import { renderMissingTemplate, expandTemplates } from './wiki/templates.js'

// 다른 파일은 이 파일에서만 가져다 쓴다. 조각은 lib/wiki/ 에 있다.
export { extractCategories, extractAliases, extractDataRefs, parseDataFields } from './wiki/refs.js'
export { substituteParams, expandTemplateBody, extractTemplateRefs } from './wiki/templates.js'
export { groupByChoseong } from './choseong.js'

//
// Headings   : =제목= ~ ======제목======  (also accepts markdown # ~ ######)
// Emphasis   : '''굵게''' / **굵게**, ''기울임'' / *기울임*, __밑줄__,
//              ~~취소선~~ / --취소선--, ^^위첨자^^, ,,아래첨자,,
// Size/color : {{{+1 텍스트}}} ~ {{{+5}}}, {{{-1}}} ~ {{{-5}}}, {{{#색상 텍스트}}}
// Footnote   : [* 내용]  (auto-numbered)
// Line break : [br]  (일반 줄바꿈은 문단 안에서 뭉개지므로 명시적으로 끊을 때 씀)
// Page count : [pagecount]  (지금 워크스페이스의 문서 수, 인자 형태는 미지원)
// Lists      : * 항목 (중첩 **, ***…), 1. 항목 (단일 레벨)
// Quote      : > 인용 (중첩 >>, >>>…)
// Table      : ||내용||내용||  with optional <...> cell attributes:
//              <-N> colspan, <|N> rowspan, <:> <(> <)> align, <bgcolor=#fff>,
//              <width=..>/<height=..>, <rowbgcolor=#fff>(행 전체),
//              <colbgcolor=#fff>(이 행부터 아래 열 전체로 이어짐),
//              <tablebordercolor=#fff>/<tablebgcolor=#fff>/<tablewidth=..>/
//              <tablealign=left|center|right>/<tablecolor=#fff> (표 전체 — 아무
//              셀에나 적어도 표 전체에 적용됨. left/right는 실제 나무위키처럼
//              진짜 CSS float — 이후 내용이 표 옆으로 흘러 들어감. 멈추려면
//              [clearfix]. center는 그냥 가운데 정렬(float 아님))
//              (결타래 확장: ||=제목=|| 로 <th> 헤더 셀 지정)
//              셀 안에 {{{#!wiki style="..."}}} 블록을 넣으면(여러 줄 가능) 그
//              셀만 그라데이션 등으로 렌더링됨 (실제 나무위키와 동일한 구조)
// Block      : {{{ 코드 }}} (plain code), {{{#!folding 제목 \n 내용 \n }}} (접기),
//              {{{#!wiki style="..." \n 내용 \n }}} (그라데이션/그림자/테두리 등,
//              안전한 CSS 속성만 허용 — url()/포지션 고정/외부 리소스는 차단),
//              {{{#!재생목록 제목 | 반복 \n [[파일:음악]] 줄들 \n }}} (음악 묶음, lib/playlistBlock.js)
// Misc       : ---- (4~7개 대시, 굵기 4단계 구분선), [목차] (접을 수 있는 자동 목차,
//              제목 앞에 1./2.1. 같은 자동 번호도 항상 붙음 — 뷰어 우측에는 이와
//              별개로 호버 시 펼쳐지는 플로팅 목차가 항상 표시됨), [clearfix]
//              (<table align=left|right>로 띄운 표 옆으로 이후 내용이 계속
//              흘러 들어가는 것을 멈춤 — 표 문법 항목 참고),
//              #태그 라인, [[문서명]] (표시만, 탐색은 2차 기능)
// Category   : [[분류:이름]] (출력명은 [[분류:이름|출력명]]로 따로 지정 가능 —
//              분류 자체는 항상 이름 기준이고 배지에 보이는 글자만 바뀜)
//              — 어디에 적어도 본문에서 사라지고 문서 맨 아래 분류
//              배지로 모임(진짜 나무위키 방식). 분류 페이지 자체(설명 문서 +
//              자동 문서 목록)는 워크스페이스 트리가 아니라 별도의
//              .wikidesk-categories 폴더에 보관되어 사이드바에 "분류"라는
//              전용 공간으로 따로 표시됨 (store/indexes.js의 categoryIndex,
//              electron/fileSystem.js의 scanCategoryPages 참고)
// Data card  : [[자료:유형/이름]] — 그 줄에 단독으로 적으면 "필드: 값" 형식으로
//              저장해둔 데이터 문서(예: 기술/번개펀치)를 정보 카드로 불러와
//              보여줌. 나무위키의 틀(아래 Template 항목) 기능과 달리 결타래 전용 —
//              데이터 문서 자체는 워크스페이스 트리가 아니라 .wikidesk-data
//              폴더(유형별 하위 폴더)에 보관되고 사이드바에 "자료" 전용
//              공간으로 표시됨 (store/indexes.js의 dataIndex 참고)
// Template   : {{틀:이름}} / {{틀:이름|매개변수=값|매개변수2=값2}} (이름=값 또는
//              위치 인자 모두 가능) / [include(이름)] / [include(이름, 매개변수=값)]
//              — 실제 나무위키 틀 문법 그대로. 틀 문서 안에서는 실제 나무위키
//              문법인 @매개변수@ / @매개변수=기본값@(나무위키:문법 도움말/심화
//              §17)로 전달받은 값을 쓸 수 있음 — 값을 아예 안 넘기면(호출에서
//              그 이름 자체가 없으면) 기본값이, 빈 문자열로 넘기면("이름=,")
//              빈 문자열이 나옴. calleeTitle 같은 상수는 미지원. 결타래가
//              먼저 갖고 있던 {{{매개변수}}}/{{{매개변수|기본값}}} 문법도(실제
//              나무위키 문법인지 불확실하지만) 하위 호환으로 계속 지원 —
//              {{{+1 ...}}}/{{{#색상 ...}}}/{{{#!...}}}처럼 특수 문자로
//              시작하는 기존 삼중괄호 문법과는 이름이 겹치지 않아 어느 쪽도
//              충돌하지 않음.
//              {{{#!if 조건식 \n 내용 \n }}} — 조건부 블록(§18). 조건식이
//              참(참에 준하는 값 포함)이면 내용이, 아니면 아무것도 안 나옴.
//              지원하는 연산자: 대입(=, ;로 여러 문장 연결 시 이전 대입이
//              이후에도 유지됨), 비교(== != < <= > >=), 논리(&& || !),
//              산술(+ - * / %), 단항(! - +), 삼항(?:), 소괄호, this.매개변수/
//              this['매개변수']. 매개변수 값은 항상 문자열이라 수 비교 전엔
//              (+매개변수)로 형변환 필요. 미지원: **(거듭제곱, 우선순위도
//              나무위키 특유의 좌→우 동일 우선순위 대신 일반적인 방식 사용),
//              증감(++/--), 비트 연산, 문자열 메서드/속성(.length 등),
//              parseInt()/time() 같은 전역 함수, 배열·객체 리터럴, <rowif>,
//              복합 대입(+=  등). 이 중 하나라도 쓰인 조건식은 그 블록만
//              평가에 실패해서 내용이 숨겨짐(문서 전체가 깨지지 않음).
//              틀도 워크스페이스 트리가 아니라 .wikidesk-templates
//              폴더에 보관되고 사이드바에 "틀" 전용 공간으로 표시됨
//              (store/indexes.js의 templateIndex 참고). [include(...)]는 실제
//              나무위키와 달리 임의 문서가 아니라 틀 공간만 대상으로 함(문서
//              전체를 제목으로 찾아 포함하는 기능은 아직 없음)
// Image      : [[파일:이름]] / [[파일:이름|너비]] — 그 줄에 단독으로 적거나
//              표 셀 하나의 내용 전부일 때(표 셀 안 {{{#!wiki}}} 블록의 경우처럼)
//              (음악(mp3)이면 재생 막대, [[파일:이름|반복]] 은 그 곡만 반복)
//              등록해 둔 이미지를 그 자리에 실제로 그려줌(너비는 "300px"/"50%"
//              처럼 안전한 길이 값만 허용, 생략하면 원본 크기). 이미지 자체는
//              워크스페이스 트리가 아니라 .wikidesk-images 폴더에 보관되고
//              사이드바에 "이미지" 전용 공간으로 표시됨 — 분류/자료처럼 이름만
//              미리 적어두는 게 아니라, 사이드바나 에디터 툴바에서 실제 파일을
//              먼저 가져와 등록해야 함 (store/indexes.js의 imageIndex 참고).
//              |link=문서명 (또는 |link=문서명#제목)을 추가로 붙이면 클릭 시
//              그 문서로 이동하는 링크가 됨 — [[문서명]] 위키링크와 완전히
//              같은 missing/ambiguous/앵커 처리(resolveLinkTarget 참고)를
//              재사용함. 나무위키 원본의 width=30 접두사 문법은 미지원(항상
//              접두사 없는 |300px 형식만 너비로 인식) — 결타래 자체 확장
// Dual color : 색상을 받는 모든 자리(<bgcolor=...>, {{{#색상 텍스트}}},
//              {{{#!wiki style="color:...; background:...;"}}} 등)에
//              "색1,색2"처럼 쉼표로 두 개를 적으면 라이트/다크 모드별로 다른
//              색을 지정할 수 있음 — CSS의 light-dark() 함수로 렌더링되므로
//              결타래 쪽에 별도 다크모드 감지 로직이 없어도 브라우저가
//              알아서 지금 테마에 맞는 값을 고름 (결타래 자체 확장)


// Shared by the top-level {{{#!wiki ...}}} block handler and a table cell's
// own embedded {{{#!wiki ...}}} (see CELL_WIKI_STYLE_RE) — same syntax,
// same attribute handling either way.
function renderWikiStyleBlock(header, body, contextIndexes) {
  const wikiAttrs = parseWikiAttrs(header)
  const safeStyle = sanitizeStyleString(wikiAttrs.style || '')
  const tag = ALLOWED_WIKI_TAGS.has(wikiAttrs.tag) ? wikiAttrs.tag : 'div'
  const langAttr = LANG_CODE_RE.test(wikiAttrs.lang || '') ? ` lang="${wikiAttrs.lang}"` : ''
  // class="..." references a class declared elsewhere via {{{#!style}}} —
  // see parseWikiText's styleDeclarations. Validated the same way <rowclass=>/
  // <tableclass=> are, since it lands straight inside a class="..." attribute.
  const safeClass = CLASS_NAME_RE.test(wikiAttrs.class || '') ? ` ${wikiAttrs.class}` : ''
  const inner = parseWikiText(body, contextIndexes)
  return `<${tag} class="wiki-style-box${safeClass}" style="${safeStyle}"${langAttr}>${inner.html}</${tag}>`
}

function renderTable(rows, footnotes, dataIndex, templateIndex, docIndex, imageIndex) {
  // table*=... attributes are conventionally written on one cell (usually
  // the first) but apply to the whole table — gather them from wherever
  // they appear before rendering any row.
  let tableAttrs = {}
  for (const row of rows) {
    for (const cell of row) {
      if (cell.tableAttrs) tableAttrs = { ...tableAttrs, ...cell.tableAttrs }
    }
  }

  // colbgcolor "falls" down a column from the cell that declares it until
  // a later row overrides it; rowbgcolor covers the whole row it's on.
  const colBg = {}
  const colText = {} // colcolor(글자색)도 colbgcolor 처럼 그 칸부터 아래로 이어진다

  const body = rows
    .map((cells) => {
      const rowBg = cells.map((c) => c.rowbgcolor).find(Boolean) || null
      const rowClass = cells.map((c) => c.rowclass).find(Boolean) || null
      const rowText = cells.map((c) => c.rowcolor).find(Boolean) || null
      const tds = cells
        .map((cell, ci) => {
          if (cell.colbgcolor) colBg[ci] = cell.colbgcolor
          if (cell.colcolor) colText[ci] = cell.colcolor
          const effectiveBg = cell.bgcolor || rowBg || colBg[ci] || null
          const effectiveText = cell.color || rowText || colText[ci] || contrastTextColor(effectiveBg)

          const tag = cell.header ? 'th' : 'td'
          const attrParts = []
          if (cell.colspan > 1) attrParts.push(`colspan="${cell.colspan}"`)
          if (cell.rowspan > 1) attrParts.push(`rowspan="${cell.rowspan}"`)
          const styleParts = []
          if (cell.align) styleParts.push(`text-align:${cell.align}`)
          if (cell.valign) styleParts.push(`vertical-align:${cell.valign}`)
          if (effectiveBg) styleParts.push(`background:${effectiveBg}`)
          if (effectiveText) styleParts.push(`color:${effectiveText}`)
          if (cell.width) styleParts.push(`width:${cell.width}`)
          if (cell.height) styleParts.push(`height:${cell.height}`)
          if (cell.nopad) styleParts.push('padding:0')
          if (styleParts.length) attrParts.push(`style="${styleParts.join(';')}"`)
          // A cell whose entire content is a standalone [[파일:...]] renders
          // as a real image — same rule as a top-level line (see
          // FILE_REF_LINE_RE's use in parseWikiText), just re-checked here
          // since a table cell's content never passes through that line
          // loop. Without this, an image reference inside an ordinary cell
          // (not wrapped in its own {{{#!wiki}}} block, which already works
          // via renderWikiStyleBlock's recursive parse) fell through to
          // applyInline's wikilink handling instead, which treats "파일:"
          // as a reserved prefix and just shows inert "이 문법은 그 줄에
          // 단독으로 있어야 동작합니다" text — exactly the namu wiki
          // character-template pattern of a lone image cell right under
          // the header row.
          const fileRefMatch = !cell.styleBlock && cell.content.match(FILE_REF_LINE_RE)
          const inner = cell.styleBlock
            ? renderWikiStyleBlock(cell.styleBlock.header, cell.styleBlock.body, { dataIndex, templateIndex, docIndex, imageIndex })
            : fileRefMatch
              ? renderImageBlock(fileRefMatch[1].trim(), fileRefMatch[2], imageIndex, docIndex)
              : applyInline(cell.content, footnotes, docIndex)
          return `<${tag} ${attrParts.join(' ')}>${inner}</${tag}>`
        })
        .join('')
      return rowClass ? `<tr class="${rowClass}">${tds}</tr>` : `<tr>${tds}</tr>`
    })
    .join('')

  const tableStyleParts = []
  if (tableAttrs.borderColor) tableStyleParts.push(`--wiki-table-border:${tableAttrs.borderColor}`)
  if (tableAttrs.bgColor) tableStyleParts.push(`background:${tableAttrs.bgColor}`)
  if (tableAttrs.color) tableStyleParts.push(`color:${tableAttrs.color}`)
  if (tableAttrs.width) tableStyleParts.push(`width:${tableAttrs.width}`)
  // center stays a plain centered block (no float — nothing needs to wrap
  // around a centered table). left/right actually float, same as real namu
  // wiki, so following content (a [목차], a heading, body text) flows in
  // the space beside it instead of always stacking below — that's the
  // entire point of a namu wiki character-template infobox floated next to
  // the article body. A document that wants to stop wrapping past the
  // table (namu wiki's own convention, and what its own templates use)
  // writes [clearfix] — see its handling below in parseWikiText.
  if (tableAttrs.align === 'center') tableStyleParts.push('margin:0 auto')
  else if (tableAttrs.align === 'right') tableStyleParts.push('float:right;margin:0 0 12px 16px')
  else if (tableAttrs.align === 'left') tableStyleParts.push('float:left;margin:0 16px 12px 0')
  const tableStyleAttr = tableStyleParts.length ? ` style="${tableStyleParts.join(';')}"` : ''
  const tableClassAttr = tableAttrs.class ? ` ${tableAttrs.class}` : ''

  return `<table class="wiki-table${tableClassAttr}"${tableStyleAttr}><tbody>${body}</tbody></table>`
}

export function parseWikiText(
  source,
  { dataIndex = {}, templateIndex = {}, docIndex = {}, imageIndex = {}, editableOffsets = false } = {},
) {
  const expandedSource = expandTemplates(source ?? '', templateIndex)
  const categories = extractCategories(expandedSource)
  const categoryTags = extractCategoryTags(expandedSource)
  // 수식(\( \), \[ \], $$ $$)은 위키 문법이 건드리지 않도록 자리 표시 글자로 바꿔 두었다가 맨 끝에서 그려 낸다(lib/mathRender.js).
  const cleanedSource = extractMath(expandedSource).replace(CATEGORY_LINK_RE, '').replace(ALIAS_TAG_RE, '')
  const lines = mergeMultilineTableRows(cleanedSource.split(/\r?\n/))
  // Only meaningful for the real, top-level "this is literally what's in
  // the editor" call (ViewerPane.jsx's main document render passes
  // editableOffsets: true) — every recursive parseWikiText call in this
  // file (folding blocks, {{{#!wiki}}} blocks) works on an extracted
  // substring whose own start offset within the real document isn't known
  // here, so computing offsets against ITS `source` would point at the
  // wrong place if used for a jump; leaving this Map empty for those calls
  // means their headings just get no [편집] link at all instead.
  const findRawHeadingOffset = editableOffsets ? createRawHeadingOffsetFinder(source) : null
  const footnotes = []
  const tags = new Set()
  const toc = []
  const htmlParts = []
  // Raw bodies of every {{{#!style}}} block found anywhere in the document
  // (see the block-open handler below) — sanitized and turned into one
  // <style> tag at the very end, once everything's been collected.
  const styleDeclarations = []
  const headingCounters = [0, 0, 0, 0, 0, 0, 0] // index by heading level 1-6

  function nextHeadingNumber(level) {
    headingCounters[level] += 1
    for (let l = level + 1; l <= 6; l += 1) headingCounters[l] = 0
    // 아직 한 번도 안 나온(0 인) 위 단계는 번호에 넣지 않는다 — `==` 로 시작하는 문서의 첫 제목이 "0.1." 이 아니라 "1." 이 되도록.
    return headingCounters
      .slice(1, level + 1)
      .filter((n) => n > 0)
      .join('.')
  }

  let buffer = { kind: null, items: [] }

  const flush = () => {
    if (!buffer.kind) return
    if (buffer.kind === 'paragraph') {
      htmlParts.push(`<p>${buffer.items.join('<br>')}</p>`)
    } else if (buffer.kind === 'table') {
      htmlParts.push(renderTable(buffer.items, footnotes, dataIndex, templateIndex, docIndex, imageIndex))
    } else if (buffer.kind === 'list') {
      htmlParts.push(`<div class="wiki-list">${buildNestedList(buffer.items)}</div>`)
    } else if (buffer.kind === 'quote') {
      htmlParts.push(buildNestedQuote(buffer.items))
    }
    buffer = { kind: null, items: [] }
  }

  const setBuffer = (kind) => {
    if (buffer.kind !== kind) {
      flush()
      buffer.kind = kind
    }
  }

  // 코드블록 HTML 을 문서에 넣는다. 목록이 진행 중이면(빈 줄 없이 바로 이어 쓴 경우) 마지막
  // 항목 안에 넣어서 목록이 끊기지 않게 한다 — 예전에는 여기서 목록이 끝나서, 코드블록 뒤의
  // "** 하위 항목"이 부모 없이 새 목록의 첫 항목이 되어 하위 항목으로 안 보였다. 번호 목록이면
  // 번호도 이어진다. 목록이 아니면 앞에 쌓인 내용(문단·표 등)을 마무리하고 따로 놓는다.
  const pushCodeBlock = (blockHtml) => {
    if (buffer.kind === 'list' && buffer.items.length > 0) {
      buffer.items[buffer.items.length - 1].html += blockHtml
      return
    }
    flush()
    htmlParts.push(blockHtml)
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    const trimmed = line.trim()

    if (trimmed === '') {
      flush()
      continue
    }

    // ``` 코드블록 — 안의 줄은 이 루프를 거치지 않고 통째로 글자 그대로 쓰이므로
    // 안에 적힌 ##, = 제목 =, 표(||), [[링크]] 같은 문법은 해석되지 않는다.
    // 닫는 ``` 가 없으면 문서 끝까지가 코드블록이다(`{{{`와 같은 방식).
    const fenceOpen = matchCodeFenceOpen(line)
    if (fenceOpen) {
      let end = i + 1
      while (end < lines.length && !isCodeFenceClose(lines[end], fenceOpen.ticks)) end += 1
      const calloutType = resolveCalloutType(fenceOpen.lang)
      if (calloutType) {
        // ```info / ```warning / ```tip — 코드가 아니라 안내 상자. 안은 본문과 같은 문법으로 해석한다.
        flush()
        const inner = parseWikiText(lines.slice(i + 1, end).join('\n'), { dataIndex, templateIndex, docIndex, imageIndex })
        htmlParts.push(
          `<div class="wiki-callout wiki-callout-${calloutType}"><div class="wiki-callout-title">${CALLOUT_TYPES[calloutType].label}</div><div class="wiki-callout-body">${inner.html}</div></div>`,
        )
        i = end
        continue
      }
      pushCodeBlock(renderCodeBlock(lines.slice(i + 1, end).join('\n'), fenceOpen.lang))
      i = end
      continue
    }

    // 편집기 전용 숨김 노트 — 원문(에디터)에는 그대로 남아있지만 렌더링에는
    // 전혀 나타나지 않음. `##@`는 실제 나무위키에선 편집 페이지 상단 고정
    // 표시라는 별도 UI 의미가 있는데, 결타래엔 그런 "편집 히스토리 페이지"
    // 개념 자체가 없어서 일반 `##`과 동일하게 숨기는 것만 지원함. `#단일태그`
    // 줄 감지(TAG_LINE_RE)와는 `##`가 애초에 매치되지 않아 충돌 없음.
    if (trimmed.startsWith('##')) {
      flush()
      continue
    }

    // A genuine block-open ({{{#!wiki}}} etc.) that isn't at the very start
    // of this line — see findUnclosedBlockOpen's own comment for why this
    // happens and why splitting the line here (rather than teaching every
    // check below to look mid-line) is the fix. > 0 (not >= 0) so a block
    // that's already at column 0 falls straight through to the existing
    // check right below unchanged, and re-splicing a prefix can never
    // trigger this same branch again on the next pass over it (the prefix
    // by construction has no unclosed {{{ of its own).
    const unclosedOpenPos = findUnclosedBlockOpen(line)
    if (unclosedOpenPos > 0) {
      lines.splice(i, 1, line.slice(0, unclosedOpenPos), line.slice(unclosedOpenPos))
      i -= 1
      continue
    }

    // Multi-line {{{ ... }}} block (code / folding). Only a block-open if it
    // doesn't also close on this same line (an inline {{{+1 ...}}} span does).
    const blockOpen = trimmed.match(BLOCK_OPEN_RE)
    if (blockOpen && !trimmed.includes('}}}')) {
      // 여기서는 flush 하지 않는다 — 코드블록은 진행 중인 목록의 마지막 항목 안에 들어가야
      // 하므로(pushCodeBlock), 목록을 끝내는 종류(접기·wiki·style)만 아래에서 각자 flush 한다.
      const header = blockOpen[1].trim()
      const found = findMultilineBlockEnd(lines, i + 1)
      const bodyLines = found ? lines.slice(i + 1, found.endLineIdx) : lines.slice(i + 1)
      if (found) {
        if (found.bodyOnLastLine) bodyLines.push(found.bodyOnLastLine)
        // Content typed right after the closing }}} on that same line keeps
        // flowing normally — hand it back to the main loop as the next line.
        if (found.trailing.trim()) lines.splice(found.endLineIdx + 1, 0, found.trailing)
        i = found.endLineIdx
      } else {
        i = lines.length - 1
      }
      const body = bodyLines.join('\n')
      const foldingMatch = header.match(/^#!folding\s+(.+)$/)
      const playlist = parsePlaylistHeader(header)
      const isWikiStyleBlock = /^#!wiki\b/.test(header)
      const isStyleDecl = /^#!style\b/.test(header)
      const syntaxMatch = header.match(/^#!syntax\s+(\S+)/)
      if (foldingMatch) {
        flush()
        const inner = parseWikiText(body, { dataIndex, templateIndex, docIndex, imageIndex })
        htmlParts.push(
          `<details class="wiki-folding"><summary>${escapeHtml(foldingMatch[1])}</summary>${inner.html}</details>`,
        )
      } else if (playlist) {
        flush()
        htmlParts.push(renderPlaylist(playlist, parseWikiText(body, { dataIndex, templateIndex, docIndex, imageIndex }).html))
      } else if (isWikiStyleBlock) {
        flush()
        // header still has the leading "#!wiki" token, but parseWikiAttrs
        // only looks for key="value" pairs so that's harmless noise.
        htmlParts.push(renderWikiStyleBlock(header, body, { dataIndex, templateIndex, docIndex, imageIndex }))
      } else if (isStyleDecl) {
        flush()
        // Renders nothing here — collected and turned into one <style> tag
        // at the very end (see the bottom of this function).
        styleDeclarations.push(body)
      } else if (syntaxMatch) {
        // 언어 이름이 있는 코드블록 — 아는 언어면 글자에 색을 입힌다(renderCodeBlock).
        pushCodeBlock(renderCodeBlock(body, syntaxMatch[1]))
      } else {
        pushCodeBlock(renderCodeBlock(body))
      }
      continue
    }

    if (trimmed === '[목차]') {
      flush()
      htmlParts.push(TOC_PLACEHOLDER)
      continue
    }

    // Stops a left/right-floated table (see renderTable) from having later
    // content keep wrapping beside it — real namu wiki syntax, almost
    // always seen right after [목차] in character-template-style documents
    // that float their infobox table next to the article body.
    if (trimmed === '[clearfix]') {
      flush()
      htmlParts.push('<div class="wiki-clearfix"></div>')
      continue
    }

    const dataRefMatch = trimmed.match(DATA_REF_LINE_RE)
    if (dataRefMatch) {
      flush()
      htmlParts.push(renderDataCard(dataRefMatch[1].trim(), dataRefMatch[2].trim(), dataIndex))
      continue
    }

    const fileRefMatch = trimmed.match(FILE_REF_LINE_RE)
    if (fileRefMatch) {
      // 목록 항목 바로 아래(빈 줄 없이)에 쓴 그림은 코드블록처럼 그 항목 안에 넣어 목록이 끊기지 않게 한다.
      pushCodeBlock(renderImageBlock(fileRefMatch[1].trim(), fileRefMatch[2], imageIndex, docIndex))
      continue
    }

    // A caption line only counts when it's actually adjacent to a table —
    // right before one starts (top caption) or right after the table
    // buffer currently being built (bottom caption, flushed here so it
    // renders right under that table). Anywhere else it's just an ordinary
    // line someone happened to wrap in single pipes.
    const captionMatch = trimmed.match(TABLE_CAPTION_RE)
    if (captionMatch) {
      const captionHtml = applyInline(captionMatch[1].trim(), footnotes, docIndex)
      if (buffer.kind === 'table') {
        flush()
        htmlParts.push(`<div class="wiki-table-caption wiki-table-caption-bottom">${captionHtml}</div>`)
        continue
      }
      if (parseTableRow((lines[i + 1] ?? '').trim())) {
        flush()
        htmlParts.push(`<div class="wiki-table-caption wiki-table-caption-top">${captionHtml}</div>`)
        continue
      }
    }

    const tableRow = parseTableRow(trimmed)
    if (tableRow) {
      setBuffer('table')
      buffer.items.push(tableRow)
      continue
    }

    if (TAG_LINE_RE.test(line)) {
      flush()
      const lineTags = []
      for (const m of line.matchAll(TAG_TOKEN_RE)) {
        tags.add(m[1])
        lineTags.push(m[1])
      }
      const pills = lineTags.map((t) => `<span class="wiki-tag">#${escapeHtml(t)}</span>`).join(' ')
      htmlParts.push(`<div class="wiki-tag-line">${pills}</div>`)
      continue
    }

    const heading = trimmed.match(HEADING_EQ_RE)
    if (heading) {
      flush()
      const level = heading[1].length
      const startsFolded = heading[2] === '#'
      const text = heading[3]
      // 이동용 id 는 각주를 뺀 제목 글로 만든다 — `[[#제목]]` 이 `== 제목[* 주석] ==` 에도 닿도록.
      const id = slugifyHeading(text.replace(footnoteRegExp(true), ''))
      const number = nextHeadingNumber(level)
      const rawText = restoreRawMath(text)
      toc.push({ level, text: rawText, label: headingLabel(rawText, docIndex), id, number })
      const rawOffset = findRawHeadingOffset?.(level, restoreRawMath(text))
      const editLink =
        rawOffset === undefined
          ? ''
          : ` <a href="#" class="wiki-heading-edit-link" data-source-offset="${rawOffset}">[편집]</a>`
      const headingInner = `<span class="wiki-heading-number">${number}.</span> ${applyInline(text, footnotes, docIndex)}${editLink}`
      // 제목 아래 내용이 있어서 접을 수 있을 때만 접기 표시를 붙인다(wrapSections 가 알려 준다). 구역 묶기는 본문을 다 읽은 뒤에 한다.
      htmlParts.push({
        heading: true,
        level,
        build: (foldable) =>
          foldable
            ? `<h${level} id="${id}" class="wiki-heading wiki-foldable" data-folded="${startsFolded}">${headingInner}</h${level}>`
            : `<h${level} id="${id}">${headingInner}</h${level}>`,
      })
      continue
    }

    if (HR_RE.test(trimmed)) {
      flush()
      const weight = Math.min(Math.max(trimmed.length - 3, 1), 4)
      htmlParts.push(`<hr class="wiki-hr wiki-hr-${weight}">`)
      continue
    }

    const listMatch = trimmed.match(LIST_RE)
    if (listMatch) {
      setBuffer('list')
      // "**" 처럼 별을 여러 개 쓰면 그 개수가 곧 깊이(예전 방식 그대로). 별 하나(*)면 줄 앞
      // 들여쓰기로 깊이를 정한다 — 마크다운·나무위키처럼 " * 둘째" / "  * 셋째".
      const depth = listMatch[1].length > 1 ? listMatch[1].length : listDepthByIndent(buffer, line)
      buffer.items.push({ type: 'ul', depth, html: applyInline(listMatch[2], footnotes, docIndex) })
      continue
    }

    const olistMatch = trimmed.match(OLIST_RE)
    if (olistMatch) {
      setBuffer('list')
      buffer.items.push({
        type: 'ol',
        depth: listDepthByIndent(buffer, line),
        start: Number(olistMatch[1]),
        html: applyInline(olistMatch[2], footnotes, docIndex),
      })
      continue
    }

    const quoteMatch = trimmed.match(QUOTE_RE)
    if (quoteMatch) {
      setBuffer('quote')
      buffer.items.push({ depth: quoteMatch[1].length, html: applyInline(quoteMatch[2], footnotes, docIndex) })
      continue
    }

    // 실제 나무위키: 목록 항목 뒤에 오는, 그 자체로는 다른 어떤 문법에도 안 걸리는 줄은
    // (빈 줄로 끊기 전까지) 그 항목이 계속되는 걸로 본다 — 새 문단이 아니라 방금 그 항목의
    // 줄바꿈 이어쓰기. 그래서 항목 글자 밑으로 들여써져 보이고(<li> 기본 레이아웃), 연속된
    // 여러 줄도 전부 같은 항목에 계속 붙는다. 목록이 막 시작한 상태(buffer.kind==='list')일
    // 때만 적용 — 문단 한복판에 나무위키 문법이 아닌 줄이 있다고 목록으로 끌려들어가진 않음.
    if (buffer.kind === 'list' && buffer.items.length > 0) {
      const lastItem = buffer.items[buffer.items.length - 1]
      lastItem.html += `<br>${applyInline(line, footnotes, docIndex)}`
      continue
    }

    setBuffer('paragraph')
    buffer.items.push(applyInline(line, footnotes, docIndex))
  }

  flush()

  // 제목과 그 아래 내용을 구역으로 묶는다(뷰어 문단 접기, lib/sectionFold.js). 각주 목록은 구역 밖(맨 아래)이라 아래에서 붙인다.
  htmlParts.splice(0, htmlParts.length, ...wrapSections(htmlParts))

  if (footnotes.length > 0) {
    const items = footnotes
      .map(
        (content, i) =>
          `<li id="fn-${i + 1}">${applyInline(content, [], docIndex)} ` +
          `<a class="wiki-footnote-back" href="#fn-back-${i + 1}" title="본문으로 돌아가기">↩</a></li>`,
      )
      .join('')
    htmlParts.push(`<hr class="wiki-footnote-divider"><ol class="wiki-footnote-list">${items}</ol>`)
  }

  let html = htmlParts.join('\n')

  if (styleDeclarations.length > 0) {
    const css = styleDeclarations.map(sanitizeGlobalStyleBlock).filter(Boolean).join('\n')
    // @scope with no explicit root scopes to the <style> tag's own parent —
    // here that's whatever container dangerouslySetInnerHTML'd this html
    // (.wiki-rendered, a folding block's inner html, etc.) — so a .badge
    // declared in this document can't leak into some other document's
    // rendered output sharing the same class name. Chromium's had @scope
    // since well before this Electron version, so no fallback needed.
    if (css) html = `<style>@scope {\n${css}\n}</style>\n${html}`
  }

  if (html.includes(TOC_PLACEHOLDER)) {
    const tocHtml = toc.length
      ? `<details class="wiki-toc" open><summary>목차</summary><ul>${toc
          .map(
            (h) =>
              `<li style="padding-left:${(h.level - 1) * 12}px"><a href="#${h.id}">${h.number}. ${escapeHtml(h.label)}</a></li>`,
          )
          .join('')}</ul></details>`
      : ''
    html = html.replaceAll(TOC_PLACEHOLDER, tocHtml)
  }

  if (html.includes('@@WIKIDESK_TEMPLATE_MISSING:')) {
    // decodeURIComponent throws on a malformed %-sequence — the only way
    // one reaches here is a document that happens to contain this exact
    // internal placeholder token verbatim (extremely unlikely, but typed
    // free text, not something this function controls), and an uncaught
    // throw here would take down the whole document's render, not just
    // that one piece. Falling back to the raw (still-encoded) text keeps
    // that from ever happening.
    html = html.replace(/@@WIKIDESK_TEMPLATE_MISSING:([^@]+)@@/g, (m, encoded) => {
      try {
        return renderMissingTemplate(decodeURIComponent(encoded))
      } catch {
        return renderMissingTemplate(encoded)
      }
    })
  }

  if (categoryTags.length > 0) {
    // data-category always carries the real name (what it's filed under and
    // what a click navigates to); the visible text uses the [[분류:이름|출력
    // 명]] override when given, same as real namu wiki.
    const catHtml = categoryTags
      .map(
        ({ name, label }) =>
          `<a href="#" class="wiki-category-link" data-category="${escapeHtml(name)}">${escapeHtml(label)}</a>`,
      )
      .join('')
    html += `\n<div class="wiki-category-bar">${catHtml}</div>`
  }

  // 화면에 그릴 때만 따옴표를 둥근 것으로 바꾼다(원문은 그대로) — lib/smartQuotes.js. 목차 데이터(toc)의
  // 제목 글은 [[#제목]] 이동이 원문 제목과 맞춰 보는 값이라 바꾸지 않는다.
  return { html: restoreMath(preserveSpaces(applySmartQuotes(html))), footnotes, tags: [...tags], toc, categories }
}
