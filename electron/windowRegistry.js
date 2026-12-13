// Copyright (c) dendr000. MIT License.
import path from 'node:path'

// 한 프로세스에서 창을 여러 개 열 때, 창마다 가지는 상태(작업 폴더·감시기)를 창 번호(webContents id)로 찾아 주는 표.
// 화면이 부르는 IPC 는 event.sender.id 로 자기 창의 상태를 찾고, 메뉴처럼 창이 정해지지 않은 동작은 "지금 포커스된 창"을 쓴다.

// 같은 폴더인지 비교하려고 경로를 같은 모양으로 만든다(대소문자·끝 슬래시·상대 경로 차이 무시, Windows 는 대소문자 무시).
export function normalizeWorkspace(value) {
  if (!value || typeof value !== 'string') return ''
  const resolved = path.resolve(value).replace(/[\\/]+$/, '')
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

export function createWindowRegistry() {
  const items = new Map()
  let focusedKey = null

  return {
    add(key, context) {
      items.set(key, context)
      focusedKey = key
      return context
    },
    get(key) {
      return items.get(key) ?? null
    },
    remove(key) {
      items.delete(key)
      if (focusedKey === key) focusedKey = [...items.keys()].pop() ?? null
    },
    all() {
      return [...items.values()]
    },
    get size() {
      return items.size
    },
    markFocused(key) {
      if (items.has(key)) focusedKey = key
    },
    // 가장 최근에 포커스된 창의 상태(없으면 null).
    focused() {
      return focusedKey === null ? null : (items.get(focusedKey) ?? null)
    },
    // exceptKey 를 뺀 창 중 같은 작업 폴더를 연 창.
    findByWorkspace(workspacePath, exceptKey) {
      const wanted = normalizeWorkspace(workspacePath)
      if (!wanted) return null
      for (const [key, context] of items) {
        if (key !== exceptKey && normalizeWorkspace(context.workspacePath) === wanted) return context
      }
      return null
    },
  }
}
