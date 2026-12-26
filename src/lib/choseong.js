// Copyright (c) dendr000. MIT License.
// 이름을 초성·알파벳·숫자로 묶기

const CHOSEONG = [
  'ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ',
  'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
]

function groupKeyFor(name) {
  const ch = (name ?? '').trim().charAt(0)
  if (!ch) return '기타'
  const code = ch.charCodeAt(0)
  if (code >= 0xac00 && code <= 0xd7a3) {
    return CHOSEONG[Math.floor((code - 0xac00) / 588)]
  }
  if (/[A-Za-z]/.test(ch)) return ch.toUpperCase()
  if (/[0-9]/.test(ch)) return '0-9'
  return '기타'
}

const GROUP_ORDER = [...CHOSEONG, ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''), '0-9', '기타']

// Groups item names the way namu wiki's category page does: by initial
// Hangul 초성, then A-Z, then digits, then everything else — each group
// alphabetized (locale-aware) within itself.
export function groupByChoseong(items, nameOf = (x) => x) {
  const groups = new Map()
  for (const item of items) {
    const key = groupKeyFor(nameOf(item))
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(item)
  }
  for (const list of groups.values()) {
    list.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'ko'))
  }
  return GROUP_ORDER.filter((key) => groups.has(key)).map((key) => ({
    group: key,
    items: groups.get(key),
  }))
}
