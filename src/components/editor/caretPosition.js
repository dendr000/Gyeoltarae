// Copyright (c) dendr000. MIT License.
// 입력칸에서 글자 위치가 화면의 어디인지 재는 함수.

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

export function getCaretCoordinates(textarea, position) {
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
export function getContentTopOffset(textarea, position) {
  return withCaretMirror(textarea, position, (span) => span.offsetTop)
}
