// Copyright (c) dendr000. MIT License.

// 사전 파일(사전.txt)의 글을 다루는 규칙. 한 줄에 `원문(한자)` 하나씩이다. 메인 프로세스(디스크), 가짜 API(미리보기·시험), 화면이 함께 쓰는 순수 함수다.
const LINE_RE = /^([^()]+)\(([^()]+)\)$/

// 한 줄을 { word, translation } 으로. 형식이 아니면 null.
export function parseDictLine(rawLine) {
  const match = String(rawLine ?? '').trim().match(LINE_RE)
  if (!match) return null
  const word = match[1].trim()
  const translation = match[2].trim()
  return word && translation ? { word, translation } : null
}

const keyOf = ({ word, translation }) => `${word}(${translation})`

// 파일에 써도 되는 한 쌍인지: 한 줄로 썼다가 다시 읽었을 때 같은 값이어야 한다(괄호·줄바꿈·빈 값이면 아니다).
export function isWritablePair(pair) {
  if (typeof pair?.word !== 'string' || typeof pair?.translation !== 'string') return false
  if (/[\r\n]/.test(pair.word + pair.translation)) return false
  const parsed = parseDictLine(keyOf(pair))
  return parsed !== null && parsed.word === pair.word && parsed.translation === pair.translation
}

// 지금 사전 글(text)에 바꿀 것만 적용한다. 나머지 줄은 글자 하나 바꾸지 않는다.
//   { add: [쌍...] }          이미 있는 쌍은 건너뛰고 맨 끝에 붙인다
//   { remove: 쌍 }            그 쌍의 줄을 모두 지운다
//   { remove: 쌍, add: [쌍] }  고치기: 지운 첫 줄 자리에 새 쌍을 넣는다(줄 순서가 Alt+H 순환 순서라서 자리를 지킨다)
// 돌려주는 값: { text, added, removed }. 쓸 수 없는 쌍이 하나라도 있으면 아무것도 바꾸지 않도록 오류를 던진다.
export function applyDictChange(text, { add = [], remove = null } = {}) {
  if (![...add, ...(remove ? [remove] : [])].every(isWritablePair)) throw new Error('사전에 쓸 수 없는 항목입니다')
  const removeKey = remove ? keyOf(remove) : null
  const pending = new Map(add.map((pair) => [keyOf(pair), pair]))
  // 지울 것과 넣을 것이 같으면 바뀌는 것이 없다.
  if (removeKey !== null && pending.has(removeKey)) return { text, added: 0, removed: 0 }

  const kept = []
  let removed = 0
  let slot = -1
  for (const line of text.split('\n')) {
    const pair = parseDictLine(line)
    const key = pair ? keyOf(pair) : null
    if (key !== null && key === removeKey) {
      if (slot === -1) slot = kept.length
      removed += 1
      continue
    }
    if (key !== null) pending.delete(key)
    kept.push(line)
  }
  const newLines = [...pending.keys()]
  if (removed === 0 && newLines.length === 0) return { text, added: 0, removed: 0 }

  if (slot !== -1) {
    kept.splice(slot, 0, ...newLines)
    return { text: kept.join('\n'), added: newLines.length, removed }
  }
  const separator = text && !text.endsWith('\n') ? '\n' : ''
  return { text: `${text}${separator}${newLines.join('\n')}\n`, added: newLines.length, removed }
}
