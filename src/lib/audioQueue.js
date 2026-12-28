// Copyright (c) dendr000. MIT License.
// 음악의 재생 방식과, 같은 문서에 적힌 음악 중 다음 곡을 고르는 규칙. 시험: tests/lib/audioQueue.test.js

// 재생 막대의 방식 단추를 누를 때마다 이 순서로 바뀐다.
export const AUDIO_MODES = [
  { id: 'once', label: '한 번만', hint: '이 곡이 끝나면 멈춥니다' },
  { id: 'one', label: '한 곡 반복', hint: '이 곡을 계속 반복합니다' },
  { id: 'doc', label: '문서 연속', hint: '같은 문서에 적힌 음악을 끝까지 차례로 재생합니다' },
  { id: 'all', label: '전체 반복', hint: '같은 문서에 적힌 음악을 차례로 재생하고, 끝나면 처음부터 되풀이합니다' },
]

const STORAGE_KEY = 'wikidesk-audio-mode'

export function nextMode(id) {
  const index = AUDIO_MODES.findIndex((m) => m.id === id)
  return AUDIO_MODES[(index + 1) % AUDIO_MODES.length].id
}

export function loadAudioMode(storage = globalThis.localStorage) {
  try {
    const id = storage.getItem(STORAGE_KEY)
    return AUDIO_MODES.some((m) => m.id === id) ? id : 'once'
  } catch {
    return 'once'
  }
}

export function saveAudioMode(id, storage = globalThis.localStorage) {
  try {
    storage.setItem(STORAGE_KEY, id)
  } catch {
    // 저장하지 못해도 이번 실행에서는 그대로 쓴다
  }
}

// names: 문서에 적힌 순서의 이름들. 같은 곡이 여러 번 적혀 있으면 처음 것만 센다.
// step: 1(다음) 또는 -1(이전). wrap: 끝에서 처음으로 돌아갈지. 갈 곳이 없거나 지금 곡이 문서에서 지워졌으면 null.
export function pickNext(names, current, step, wrap) {
  const list = [...new Set(names)]
  const index = list.indexOf(current)
  if (index === -1) return null
  const next = index + step
  if (next >= 0 && next < list.length) return list[next]
  return wrap ? list[(next + list.length) % list.length] : null
}
