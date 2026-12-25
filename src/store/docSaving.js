// Copyright (c) dendr000. MIT License.

// 열어 둔 문서를 디스크에 저장하는 규칙. 활성 탭의 글은 스토어 최상위 필드에, 뒤쪽 탭의 글은 tabs[] 에 있어서 경로로 찾아 다룬다.
//  - 저장이 끝났을 때 그사이 글이 더 바뀌었으면 "저장됨"으로 보지 않고 새 글을 이어서 저장한다.
//  - 저장하지 못하면 알리고, 글은 그대로 둔 채 잠시 뒤 다시 저장한다. 뒤쪽 탭도 같다.
//  - 같은 문서의 저장이 겹치지 않게 한다(나중 글이 먼저 쓰여 옛 글로 덮이는 일을 막는다).
export const SAVE_RETRY_MS = 5000

// onSaved: 디스크에 쓴 뒤 부른다(색인 갱신). 저장은 이것이 끝나기를 기다리지 않는다.
export function createDocSaving({ get, set, getApi, onSaved, retryMs = SAVE_RETRY_MS }) {
  const running = new Map() // 경로 -> 진행 중인 저장의 약속
  const failed = new Set() // 저장하지 못한 채인 경로(알림을 처음 한 번만 띄우려고)
  let timer = null

  // 그 경로를 연 문서(활성 탭이면 화면의 지금 글). 열려 있지 않으면 null.
  function docAt(path) {
    const state = get()
    if (!path) return null
    if (state.openPath === path) return state
    return state.tabs.find((tab) => tab.openPath === path) ?? null
  }

  function patchDoc(path, patch) {
    set((state) =>
      state.openPath === path ? patch : { tabs: state.tabs.map((tab) => (tab.openPath === path ? { ...tab, ...patch } : tab)) },
    )
  }

  // 아직 저장하지 않은 글이 있는 문서의 경로들. 활성 탭의 tabs[] 값은 낡은 것이라 보지 않는다.
  function dirtyPaths() {
    const { openPath, isDirty, tabs, activeTabId } = get()
    const paths = openPath && isDirty ? [openPath] : []
    for (const tab of tabs) if (tab.id !== activeTabId && tab.openPath && tab.isDirty) paths.push(tab.openPath)
    return paths
  }

  async function writeUntilSame(path) {
    for (;;) {
      const doc = docAt(path)
      if (!doc?.isDirty) return true
      const text = doc.rawText
      patchDoc(path, { saveStatus: 'saving' })
      try {
        await getApi().writeFile(path, text)
      } catch (err) {
        console.error('Failed to save file', err)
        const name = docAt(path)?.openName
        // 저장하는 사이 탭이 닫혔으면(문서를 지운 경우 등) 더 할 일이 없다. 이름이 바뀐 것이면 새 경로로 다시 저장한다.
        if (name === undefined) {
          if (dirtyPaths().length > 0 && !timer) schedule(retryMs)
          return true
        }
        patchDoc(path, { saveStatus: 'error' })
        if (!failed.has(path)) get().showNotice(`"${name}" 문서를 저장하지 못했습니다. 글은 그대로 있고, 잠시 뒤 다시 저장합니다.`)
        failed.add(path)
        if (!timer) schedule(retryMs)
        return false
      }
      failed.delete(path)
      if (docAt(path)?.rawText === text) patchDoc(path, { isDirty: false, saveStatus: 'saved' })
      // 저장하는 사이 이름이 바뀐 문서는 새 경로에 "저장 안 됨"으로 남아 있으므로 다시 저장하게 한다.
      else if (!docAt(path) && dirtyPaths().length > 0 && !timer) schedule(retryMs)
      onSaved()
    }
  }

  // 그 문서의 지금 글까지 디스크에 쓴다. 저장할 것이 없거나 다 썼으면 true, 쓰지 못했으면 false.
  function saveDoc(path) {
    if (!path) return Promise.resolve(true)
    if (!running.has(path)) running.set(path, writeUntilSame(path).finally(() => running.delete(path)))
    return running.get(path)
  }

  // 저장하지 않은 문서를 모두 저장한다. 하나라도 저장하지 못하면 false.
  async function saveAll() {
    const tried = new Set()
    for (;;) {
      const path = dirtyPaths().find((p) => !tried.has(p))
      if (!path) return dirtyPaths().length === 0
      if (!(await saveDoc(path))) tried.add(path)
    }
  }

  // ms 뒤에 저장 안 된 문서를 모두 저장한다(다시 부르면 그때부터 다시 센다).
  function schedule(ms) {
    clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      void saveAll()
    }, ms)
  }

  // 저장하지 않고 닫은 문서: 나중에 다시 열어 또 실패하면 다시 알린다.
  function forget(path) {
    failed.delete(path)
  }

  return { docAt, forget, dirtyPaths, saveDoc, saveAll, schedule }
}

// 다른 문서의 링크·이미지 이름을 고쳐 디스크에 쓴 뒤, 열려 있는 문서의 글을 맞추는 변경. 저장 안 된 글이 있는 문서는 디스크의 글로 덮지 않고
// 지금 글에 같은 고침(transform)만 한다. rewritten 은 Map(경로 -> 디스크에 쓴 글).
export function syncRewrittenDocs(state, rewritten, transform) {
  const next = (doc) => (doc.isDirty ? { rawText: transform(doc.rawText) } : { rawText: rewritten.get(doc.openPath) })
  const tabs = state.tabs.map((tab) => (rewritten.has(tab.openPath) ? { ...tab, ...next(tab) } : tab))
  return rewritten.has(state.openPath) ? { tabs, ...next(state) } : { tabs }
}
