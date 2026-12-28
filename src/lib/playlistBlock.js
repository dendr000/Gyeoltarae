// Copyright (c) dendr000. MIT License.
// 재생목록 문법의 규칙: 읽기, 쓰기, 커서가 있는 목록 찾기. 시험: tests/lib/playlistBlock.test.js
//   {{{#!재생목록 제목 | 반복
//   [[파일:노래1]]
//   [[파일:노래2]]
//   }}}
import { isCodeFenceClose, matchCodeFenceOpen } from './codeFence.js'
import { findMultilineBlockEnd } from './wiki/blocks.js'
import { FILE_REF_LINE_RE } from './wiki/refs.js'

const HEADER_RE = /^#!재생목록(?:\s+(.*))?$/
const REPEAT_RE = /\s*\|\s*반복$/ // 앞에 | 가 있어야 옵션이다. 그냥 "반복"은 제목으로 본다

// header: 여는 줄에서 {{{ 를 뺀 글. 재생목록이 아니면 null.
export function parsePlaylistHeader(header) {
  const match = header.trim().match(HEADER_RE)
  if (!match) return null
  const rest = (match[1] ?? '').trim()
  return { title: rest.replace(REPEAT_RE, ''), repeat: REPEAT_RE.test(rest) }
}

// 목록의 줄들. 음악 줄은 { name, options }, 그 밖의 글은 잃어버리지 않게 { raw } 로 둔다.
function parseItems(lines) {
  return lines
    .filter((line) => line.trim() !== '')
    .map((line) => {
      const match = line.trim().match(FILE_REF_LINE_RE)
      return match ? { name: match[1].trim(), options: match[2] ?? '' } : { raw: line }
    })
}

// 제목에 들어가면 문법이 깨지는 것을 뺀다.
function cleanTitle(title) {
  return title.replace(/\{{3,}|\}{3,}|[\r\n]+/g, ' ').trim().replace(REPEAT_RE, '')
}

export function buildPlaylist({ title, repeat, items }) {
  const header = ['{{{#!재생목록', cleanTitle(title), repeat ? '| 반복' : ''].filter(Boolean).join(' ')
  const lines = items.map((item) => item.raw ?? `[[파일:${item.name}${item.options ? `|${item.options}` : ''}]]`)
  return [header, ...lines, '}}}'].join('\n')
}

// 커서(pos)가 들어 있는 재생목록. 코드블록 안의 예시와 닫지 않은 목록은 세지 않는다. 없으면 null.
export function findPlaylistBlock(text, pos) {
  const lines = text.split('\n')
  let offset = 0 // lines[i] 가 시작하는 자리
  let fence = null
  for (let i = 0; i < lines.length && offset <= pos; i += 1) {
    const line = lines[i]
    if (fence) {
      if (isCodeFenceClose(line, fence.ticks)) fence = null
    } else {
      fence = matchCodeFenceOpen(line)
      const trimmed = line.trim()
      const header = trimmed.startsWith('{{{') && !trimmed.includes('}}}') ? parsePlaylistHeader(trimmed.slice(3)) : null
      const found = header && findMultilineBlockEnd(lines, i + 1)
      if (found) {
        const body = [...lines.slice(i + 1, found.endLineIdx), found.bodyOnLastLine]
        const start = offset + line.indexOf('{{{')
        const end = offset + line.length + 1 + body.join('\n').length + 3
        if (pos >= start && pos <= end) return { start, end, ...header, items: parseItems(body) }
      }
    }
    offset += line.length + 1
  }
  return null
}
