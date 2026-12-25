// Copyright (c) dendr000. MIT License.

// 열어 둔 문서를 디스크에 저장하는 규칙. 활성 탭의 글은 스토어 최상위 필드에, 뒤쪽 탭의 글은 tabs[] 에 있어서 경로로 찾아 다룬다.
//  - 저장이 끝났을 때 그사이 글이 더 바뀌었으면 "저장됨"으로 보지 않고 새 글을 이어서 저장한다.
//  - 저장하지 못하면 알리고, 글은 그대로 둔 채 잠시 뒤 다시 저장한다. 뒤쪽 탭도 같다.
//  - 저장하지 않은 글이 있는 문서는 baseText 에 "이 창이 마지막으로 읽거나 쓴 디스크의 글"을 들고 있다. 저장할 때 디스크의 글이 이것과 다르면
//    다른 창이나 다른 프로그램이 고친 것이므로, 덮지 않고 어느 글을 남길지 묻는다. 고치지 않은 문서는 새 글로 다시 읽는다(refreshClean).
//  - 같은 문서의 저장이 겹치지 않게 한다(나중 글이 먼저 쓰여 옛 글로 덮이는 일을 막는다).
export const SAVE_RETRY_MS = 5000

// onSaved(경로, 쓴 글): 디스크에 쓴 뒤 부른다(색인 갱신). 저장은 이것이 끝나기를 기다리지 않는다.
// onReloaded(경로, 옛 글, 새 글): 열린 문서를 디스크의 글로 바꾼 뒤 부른다(줄 강조 옮기기).
export function createDocSaving({ get, set, getApi, onSaved, onReloaded = () => {}, retryMs = SAVE_RETRY_MS }) {
  const running = new Map() // 경로 -> 진행 중인 저장의 약속
  const failed = new Set() // 저장하지 못한 채인 경로(알림을 처음 한 번만 띄우려고)
  const conflicts = new Map() // 밖에서 바뀌어 저장하지 못한 경로 -> 그때 디스크의 글
  const asking = new Map() // 경로 -> 어느 글을 남길지 묻는 중인 약속
  let askQueue = Promise.resolve() // 확인 창은 한 번에 하나만 띄울 수 있어 차례로 묻는다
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
      let result
      try {
        result = await getApi().writeFile(path, text, { expected: doc.baseText })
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
      if (result?.conflict) {
        if (!docAt(path)) return true
        patchDoc(path, { saveStatus: 'error' })
        // "나중에"를 고른 뒤 자동 저장 때마다 다시 묻지 않게, 디스크의 글이 또 바뀐 때만 새로 묻는다.
        const isNew = conflicts.get(path) !== result.disk
        conflicts.set(path, result.disk)
        if (isNew) void askConflict(path)
        return false
      }
      conflicts.delete(path)
      patchDoc(path, { baseText: text })
      if (docAt(path)?.rawText === text) patchDoc(path, { isDirty: false, saveStatus: 'saved' })
      // 저장하는 사이 이름이 바뀐 문서는 새 경로에 "저장 안 됨"으로 남아 있으므로 다시 저장하게 한다.
      else if (!docAt(path) && dirtyPaths().length > 0 && !timer) schedule(retryMs)
      onSaved(path, text)
    }
  }

  // 그 문서의 지금 글까지 디스크에 쓴다. 저장할 것이 없거나 다 썼으면 true, 쓰지 못했으면 false.
  function saveDoc(path) {
    if (!path) return Promise.resolve(true)
    if (!running.has(path)) running.set(path, writeUntilSame(path).finally(() => running.delete(path)))
    return running.get(path)
  }

  // 밖에서 바뀐 문서의 어느 글을 남길지 묻고 그대로 한다. 해결했으면 true, 나중으로 미뤘거나 실패했으면 false. 이미 묻는 중이면 그 답을 함께 기다린다.
  function askConflict(path) {
    if (asking.has(path)) return asking.get(path)
    const answer = askQueue
      .then(() => resolveConflict(path))
      .catch((err) => {
        console.error('바뀐 문서를 처리하지 못했습니다', err)
        get().showNotice('바뀐 문서를 처리하지 못했습니다. 글은 그대로 있습니다. Ctrl+S 를 누르면 다시 묻습니다.')
        return false
      })
      .finally(() => {
        if (asking.get(path) === answer) asking.delete(path)
      })
    asking.set(path, answer)
    askQueue = answer
    return answer
  }

  async function resolveConflict(path) {
    const pending = () => conflicts.has(path) && docAt(path)?.isDirty
    if (!pending()) return true
    const name = docAt(path).openName
    const choice = await get().requestConfirm({
      title: '다른 곳에서 바뀐 문서입니다',
      message: `"${name}" 문서가 다른 창이나 다른 프로그램에서 바뀌어, 아직 저장하지 않았습니다. 어느 글을 남길까요?\n남기지 않는 글도 메뉴 "편집 > 문서 기록"에 사본이 남습니다.`,
      confirmLabel: '내 글로 저장',
      altLabel: '바뀐 글 불러오기',
      cancelLabel: '나중에',
      focusCancel: true,
    })
    if (!pending()) return true
    if (choice === true) {
      await getApi().snapshotDocNow?.(path)
      patchDoc(path, { baseText: conflicts.get(path) })
      asking.delete(path) // 묻는 사이 또 바뀌었으면 아래 저장이 새로 묻는다
      return saveDoc(path)
    }
    if (choice === 'alt') {
      const mine = docAt(path).rawText
      if (mine && !(await getApi().snapshotDocNow?.(path, mine))) {
        get().showNotice(`"${name}" 의 내 글을 문서 기록에 남기지 못해 바뀐 글을 불러오지 않았습니다.`)
        return false
      }
      const disk = await getApi().readFile(path)
      if (docAt(path)?.rawText !== mine) return false
      conflicts.delete(path)
      reload(path, disk)
      return true
    }
    get().showNotice(`"${name}" 문서는 아직 저장하지 않았습니다. Ctrl+S 를 누르면 다시 묻습니다.`)
    return false
  }

  function reload(path, text) {
    const before = docAt(path).rawText
    patchDoc(path, { rawText: text, isDirty: false, saveStatus: 'idle' })
    onReloaded(path, before, text)
  }

  // 열려 있지만 고치지 않은 문서를 디스크의 글로 맞춘다(다른 창이나 다른 프로그램이 고친 경우). 고치던 문서는 저장할 때 묻는다.
  async function refreshClean() {
    const { openPath, tabs } = get()
    for (const path of new Set([openPath, ...tabs.map((tab) => tab.openPath)])) {
      const before = docAt(path)
      if (!before || before.isDirty) continue
      let disk
      try {
        disk = await getApi().readFile(path)
      } catch {
        continue // 지워졌거나 잠깐 잠긴 파일
      }
      const now = docAt(path)
      if (now && !now.isDirty && now.rawText === before.rawText && disk !== now.rawText) reload(path, disk)
    }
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
    conflicts.delete(path)
  }

  const inConflict = (path) => conflicts.has(path) && !!docAt(path)?.isDirty

  return { docAt, forget, dirtyPaths, saveDoc, saveAll, schedule, inConflict, askConflict, refreshClean }
}

// 다른 문서의 링크·이미지 이름을 고쳐 디스크에 쓴 뒤, 열려 있는 문서의 글을 맞추는 변경. 저장 안 된 글이 있는 문서는 디스크의 글로 덮지 않고
// 지금 글에 같은 고침(transform)만 한다. baseText 도 같이 고쳐야 우리가 쓴 것을 밖에서 바뀐 것으로 보지 않는다. rewritten 은 Map(경로 -> 디스크에 쓴 글).
export function syncRewrittenDocs(state, rewritten, transform) {
  const next = (doc) => {
    if (!doc.isDirty) return { rawText: rewritten.get(doc.openPath) }
    const { rawText, baseText } = doc
    return { rawText: transform(rawText), baseText: typeof baseText === 'string' ? transform(baseText) : baseText }
  }
  const tabs = state.tabs.map((tab) => (rewritten.has(tab.openPath) ? { ...tab, ...next(tab) } : tab))
  return rewritten.has(state.openPath) ? { tabs, ...next(state) } : { tabs }
}
