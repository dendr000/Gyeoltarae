// Copyright (c) dendr000. MIT License.
import { isCodeFenceClose, matchCodeFenceOpen } from './codeFence.js'
import { inlineCodeLineRanges } from './inlineCode.js'

// 글에서 [[링크]] 를 찾을 수 있는 줄과 그 줄의 글 속 코드 범위. 링크 이름 바꾸기(docLinkRewrite.js)와 깨진 링크 점검(brokenLinks.js)이 같은 규칙을 쓰도록 한 곳에 둔다.
//   - 코드블록(```) 안의 줄은 빼고, 글 속 코드(`...`, {{{...}}}) 범위는 ranges 로 알려 준다(그 안의 링크는 예시일 수 있다).
// 돌려주는 값: [{ index, start, line, ranges }] — index 는 0부터 센 줄 번호, start 는 글 앞에서 그 줄 첫 글자까지의 위치, line 은 줄 글(끝의 \r 는 남는다).
export function linkScanLines(content) {
  if (typeof content !== 'string' || !content.includes('[[')) return []
  const rangesPerLine = inlineCodeLineRanges(content)
  const lines = content.split('\n')
  const out = []
  let open = null
  let start = 0
  lines.forEach((raw, index) => {
    const lineStart = start
    start += raw.length + 1
    const trimmed = raw.replace(/\r$/, '')
    if (open !== null) {
      if (isCodeFenceClose(trimmed, open.ticks)) open = null
      return
    }
    open = matchCodeFenceOpen(trimmed)
    if (open !== null) return
    if (raw.includes('[[')) out.push({ index, start: lineStart, line: raw, ranges: rangesPerLine[index] ?? [] })
  })
  return out
}

export function inRanges(ranges, offset) {
  return ranges.some(([s, e]) => offset >= s && offset < e)
}
