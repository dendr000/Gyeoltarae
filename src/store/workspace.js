// Copyright (c) dendr000. MIT License.
// 작업 폴더 열기와 감시, 시작할 때 탭 되살리기, 문서 기록 되돌리기
import { getApi } from '../lib/api.js'
import { OPEN_TABS_STORAGE_KEY, openTabsKey, parseOpenTabs, pickRestorable, serializeOpenTabs } from '../lib/tabRestore.js'
import { isSnippetPath } from './snippetIndex.js'
import { flattenFiles } from './docPaths.js'

const WATCH_REBUILD_DEBOUNCE_MS = 400

// 시작 복원이 끝나 탭 목록 저장을 시작해도 되는지. 시작 중(initWorkspace)에만 false 로 둔다.
let tabsPersistReady = true

export function createWorkspace(set, get, { saving, noteSnippetChange, takeSnippetChanges }) {
  let watchRebuildTimer = null
  // Unsubscribe for the currently-registered onWatchEvent listener (see
  // loadWorkspace) — without tracking this, switching workspaces would just
  // keep stacking a new listener on top of the last one forever, each firing
  // its own full rebuildIndexes() on every future file change.
  let unsubscribeWatch = null

  return {
    workspacePath: null,
    tree: [],

    async initWorkspace() {
      const api = getApi()
      // 시작 복원이 끝나기 전의 빈 탭 목록이 저장돼 있던 탭을 덮어쓰지 않도록, 끝날 때까지 저장을 미룬다.
      tabsPersistReady = false
      try {
        const last = await api.getLastWorkspace()
        if (last) {
          await get().loadWorkspace(last)
          await get().restoreOpenTabs()
        }
      } finally {
        tabsPersistReady = true
      }
    },

    // 지난번에 열려 있던 문서 탭과 보던 탭을 되살린다(설정 "시작 시 탭 복원", 기본 켜짐). 지워졌거나 이름이 바뀐 문서는 건너뛴다.
    // 규칙은 lib/tabRestore.js. 이미 열린 탭이 있으면 아무것도 하지 않는다. 실패해도 시작을 막지 않는다.
    async restoreOpenTabs() {
      const api = getApi()
      try {
        const settings = await api.getSettings?.()
        const { workspacePath, tabs, tree } = get()
        if (settings?.restoreTabs === false || !workspacePath || tabs.length > 0) return
        const saved = parseOpenTabs(localStorage.getItem(openTabsKey(workspacePath)) ?? localStorage.getItem(OPEN_TABS_STORAGE_KEY), workspacePath)
        const files = new Map(flattenFiles(tree).map((f) => [f.path, f.name]))
        const { paths, active } = pickRestorable(saved, new Set(files.keys()))
        for (const p of paths) await get().openFile(p, files.get(p))
        if (active) await get().switchTab(`file:${active}`)
      } catch {
        /* 복원은 편의 기능이라 실패하면 빈 화면으로 시작할 뿐 */
      }
    },

    // 저장하지 못한 글이 있으면 작업 폴더를 바꾸지 않는다.
    async chooseWorkspace() {
      const api = getApi()
      if (!(await saving.saveAll())) {
        get().showNotice('저장하지 못한 문서가 있어 작업 폴더를 바꾸지 않았습니다. 저장된 뒤(또는 그 탭을 닫은 뒤) 다시 하세요.')
        return
      }
      const chosen = await api.chooseWorkspace()
      if (chosen) await get().loadWorkspace(chosen)
    },

    async loadWorkspace(workspacePath) {
      const api = getApi()
      const tree = await api.scanWorkspace(workspacePath)
      set({ workspacePath, tree })
      try {
        await get().rebuildIndexes({ snippets: 'reload' })
      } finally {
        // 첫 색인이 끝났다고(실패해도) 메인에 알린다. 폴더 감시기는 이때 비로소(사용자가 잠깐 쉬는 틈에) 켜진다 — 켜자마자
        // 폴더 전체를 훑는 감시기가 위의 파일 읽기와 겹치면 시작이 10초 넘게 느려진다.
        api.watchWorkspace?.(workspacePath)
      }

      // Drop the previous workspace's listener first — otherwise switching
      // workspaces (or reloading the same one) stacks another one on top
      // every time, and every future file change fires as many redundant
      // full rebuildIndexes() calls as times this has ever run.
      unsubscribeWatch?.()
      unsubscribeWatch = api.onWatchEvent?.((event) => {
        // A single save/import/rename easily fires several raw fs events in
        // a burst (chokidar) — debouncing coalesces a burst into one
        // rebuild instead of one per event.
        // 상용구 폴더(.wikidesk-snippets)가 바뀐 때만 상용구를 다시 읽는다 — 문서를 저장할 때마다 수천 개를 다시 읽으면 저장할 때마다 앱이 멎는다.
        if (isSnippetPath(event?.path)) noteSnippetChange(event.eventType, event.path)
        if (watchRebuildTimer) clearTimeout(watchRebuildTimer)
        watchRebuildTimer = setTimeout(async () => {
          void saving.refreshClean()
          const reloadSnippets = await takeSnippetChanges(api)
          const freshTree = await api.scanWorkspace(get().workspacePath)
          set({ tree: freshTree })
          await get().rebuildIndexes({ snippets: reloadSnippets ? 'reload' : 'keep' })
        }, WATCH_REBUILD_DEBOUNCE_MS)
      })
    },

    async refreshTree() {
      const api = getApi()
      const { workspacePath } = get()
      if (!workspacePath) return
      const tree = await api.scanWorkspace(workspacePath)
      set({ tree })
    },

    // 문서 기록 창에서 고른 옛 글로 되돌린다. 되돌리기 전의 현재 글도 사본으로 남겨 되돌리기를 다시 되돌릴 수 있다. 되돌렸으면 true.
    async restoreHistoryVersion(id) {
      const api = getApi()
      const { openPath } = get()
      if (!openPath) return false
      // 지금 글을 저장하지 못하면 되돌리지 않는다(사본으로 남길 수 없어 지금 글이 사라진다).
      if (!(await get().flushActiveTabToDisk())) return false
      const content = await api.readDocHistory?.(openPath, id)
      if (typeof content !== 'string') return false
      await api.snapshotDocNow?.(openPath)
      get().updateText(content)
      await get().saveOpenFile()
      return true
    },
  }
}

// 탭을 열고 닫거나 보는 탭을 바꿀 때마다(0.3초 모아서) 문서 탭 목록을 저장한다 — 다음에 켤 때 되살리려고(restoreOpenTabs).
export function persistOpenTabs(store) {
  let persistTabsTimer = null
  store.subscribe((state, prev) => {
    if (state.tabs === prev.tabs && state.activeTabId === prev.activeTabId && state.workspacePath === prev.workspacePath) return
    if (persistTabsTimer) clearTimeout(persistTabsTimer)
    persistTabsTimer = setTimeout(() => {
      if (!tabsPersistReady) return
      try {
        const { tabs, activeTabId, workspacePath } = store.getState()
        const text = serializeOpenTabs({ tabs, activeTabId, workspacePath })
        if (text) localStorage.setItem(openTabsKey(workspacePath), text)
      } catch {
        /* localStorage unavailable; 다음 시작 때 탭이 복원되지 않을 뿐 */
      }
    }, 300)
  })
}
