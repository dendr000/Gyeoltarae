// Copyright (c) dendr000. MIT License.

// 파일 트리의 폴더가 처음에 펼쳐져 있는지와 그 기억.
// PC 창: 기본 펼침, 사용자가 접은 폴더만 기억한다(기존 동작).
// 폰: 기본 접힘(폴더가 많으면 죄다 접어야 해서 보기 힘들다), 사용자가 펼친 폴더만 기억한다.
export const COLLAPSED_KEY = 'wikidesk-collapsed-folders'
export const EXPANDED_KEY = 'gyeoltarae-mobile-expanded-folders'

function loadSet(storage, key) {
  try {
    const parsed = JSON.parse(storage.getItem(key) ?? '[]')
    return new Set(Array.isArray(parsed) ? parsed : [])
  } catch {
    return new Set()
  }
}

export function isFolderOpen(path, mobile, storage = globalThis.localStorage) {
  if (!storage) return !mobile
  return mobile ? loadSet(storage, EXPANDED_KEY).has(path) : !loadSet(storage, COLLAPSED_KEY).has(path)
}

export function rememberFolderOpen(path, open, mobile, storage = globalThis.localStorage) {
  if (!storage) return
  try {
    const key = mobile ? EXPANDED_KEY : COLLAPSED_KEY
    const paths = loadSet(storage, key)
    // 폰은 펼친 것을, PC 는 접은 것을 기억한다.
    const remember = mobile ? open : !open
    if (remember) paths.add(path)
    else paths.delete(path)
    storage.setItem(key, JSON.stringify([...paths]))
  } catch {
    /* 저장소를 못 쓰면 이번 화면에서만 유지된다 */
  }
}
