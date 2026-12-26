// Copyright (c) dendr000. MIT License.
// 열린 문서와 탭: 열기·쓰기·저장·전환·닫기, 보기 방식
import { getApi } from '../lib/api.js'
import { stripLeadingNumber } from '../lib/displayName.js'
import { clearScroll } from '../lib/scrollMemory.js'
import { isMobileMode } from '../lib/mobileMode.js'
import { shiftMarks } from '../lib/lineMarks.js'
import { DEFAULT_MODE, modeForDocFields } from '../lib/viewMode.js'
import { moveTabById } from '../lib/tabOrder.js'
import { isPathUnder } from './docPaths.js'

const SAVE_DEBOUNCE_MS = 800

// 탭 하나 = "지금 화면에 보이는 문서" 필드들의 스냅샷. 파일이든(자료/틀/상용구도 결국 실제
// 파일이라 여기 포함) 아직 페이지가 없는 분류/자료/틀 미리보기든 이 8개 필드로 전부 표현됨.
// baseText 는 저장하지 않은 글이 있을 때만 뜻이 있다(docSaving.js).
const DOC_FIELD_KEYS = ['openPath', 'openName', 'rawText', 'baseText', 'isDirty', 'saveStatus', 'viewingCategory', 'viewingData', 'viewingTemplate']

function docFieldsOf(state) {
  const fields = {}
  for (const key of DOC_FIELD_KEYS) fields[key] = state[key]
  return fields
}

// 같은 대상을 다시 열면 탭이 늘어나는 대신 그 탭으로 전환되도록 하는 식별자. 실제로 열 게
// 하나도 없으면(워크스페이스를 막 열었을 때 등) null — 이땐 탭을 안 만들고 그냥 빈 화면만
// 보여줌(아래 showInTab 참고).
function tabIdOf(fields) {
  if (fields.openPath) return `file:${fields.openPath}`
  if (fields.viewingCategory) return `category:${fields.viewingCategory}`
  if (fields.viewingData) return `data:${fields.viewingData.type}/${fields.viewingData.name}`
  if (fields.viewingTemplate) return `template:${fields.viewingTemplate}`
  return null
}

function tabTitleOf(fields) {
  if (fields.viewingCategory) return `분류:${fields.viewingCategory}`
  if (fields.viewingData) return `자료:${fields.viewingData.type}/${fields.viewingData.name}`
  if (fields.viewingTemplate) return `틀:${fields.viewingTemplate}`
  return fields.openName ? stripLeadingNumber(fields.openName) : '문서'
}

// closeTab/closeTabsByPath/closeTabsUnderPath가 공유 — 이미 걸러낸(제거 대상이 빠진) 새
// tabs 배열과, 그중 지금 보고 있던 탭이 그 제거 대상에 포함됐는지, 옛 tabs 배열 기준으로
// 그 탭이 있던 자리(closedIndex)를 받아 다음에 뭘 보여줄지 정함 — 안 걸렸으면 목록만 갱신,
// 걸렸으면 같은 자리(밀려서 채워진 다음 탭) 또는 그 왼쪽 탭으로, 하나도 안 남았으면 빈 화면.
function resolveTabsAfterRemoval(tabs, activeWasRemoved, closedIndex) {
  if (!activeWasRemoved) return { tabs }
  const next = tabs[closedIndex] ?? tabs[closedIndex - 1]
  if (!next) {
    return {
      tabs,
      activeTabId: null,
      openPath: null,
      openName: null,
      rawText: '',
      isDirty: false,
      saveStatus: 'idle',
      viewingCategory: null,
      viewingData: null,
      viewingTemplate: null,
    }
  }
  return { ...docFieldsOf(next), tabs, activeTabId: next.id }
}

// 문서 화면 값을 바꾸는 변경(patch)에, 필요하면 모드를 듀얼로 바꾸는 것을 덧붙인다. 편집 모드에서는 뷰어가 가려져서, 아직 페이지가 없는
// 분류·자료·틀의 "만들기" 단추(뷰어에만 있다)가 보이지 않기 때문이다(lib/viewMode.js). showInTab·switchTab·탭 닫기가 같이 쓴다.
function withViewerIfNeeded(state, patch) {
  const mode = modeForDocFields(state.mode, patch)
  return mode === state.mode ? patch : { ...patch, mode }
}

// saving: docSaving.js 가 만든 것. indexed(): 뒤에서 도는 색인 갱신이 끝나면 풀리는 약속(indexes.js)
export function createTabs(set, get, { saving, indexed }) {
  return {
    openPath: null,
    openName: null,
    rawText: '',
    isDirty: false,
    // 열린 탭 목록 — 각 원소는 { id, title, openPath, openName, rawText, isDirty, saveStatus,
    // viewingCategory, viewingData, viewingTemplate } 스냅샷. 지금 화면에 보이는 위 openPath/
    // rawText/... 필드는 항상 activeTabId가 가리키는 탭의 내용과 같음 — 탭을 새로 열거나
    // 전환할 때(showInTab/switchTab) 그 순간의 현재 필드를 먼저 원래 탭에 저장해 두고 나서
    // 갈아끼우는 식으로 동기화됨. 재시작하면 초기화됨(워크스페이스 자체처럼 영속시키진 않음).
    tabs: [],
    activeTabId: null,
    characterTableOpen: false,
    mode: DEFAULT_MODE, // 'preview' | 'dual' | 'focus' — 기본은 편집(focus). 규칙: lib/viewMode.js
    // Set by a heading's [편집] link (see wikiParser.js's editableOffsets and
    // ViewerPane.jsx's handleWikiContentClick) to the character offset in the
    // CURRENT document's raw text where that heading starts. EditorPane.jsx
    // watches this, jumps the textarea's cursor/scroll there once, and clears
    // it back to null — a one-shot "consume and reset" the same way
    // promptRequest/resolvePrompt already works in this store, rather than a
    // ref passed directly between the two sibling panes.
    editorJumpOffset: null,
    saveStatus: 'idle', // 'idle' | 'saving' | 'saved' | 'error'
    // Set when a 분류 badge is clicked for a category with no real page file
    // yet, so ViewerPane can show the auto-generated listing on its own.
    viewingCategory: null,
    // Same idea as viewingCategory, for a [[자료:유형/이름]] card with no entry
    // file yet, or when browsing the 자료 sidebar directly.
    viewingData: null,
    // Same idea again, for browsing/creating a 틀 from the sidebar.
    viewingTemplate: null,
    // 이미지 공간의 "문서에 넣기"가 편집창에 글을 넣어 달라고 보내는 요청({ id, text }) 또는 null. 편집창(EditorPane)이 받아 커서 자리에 넣고 지운다(클립보드를 쓰지 않으려는 것).
    editorInsertRequest: null,

    async openFile(filePath, name) {
      const api = getApi()
      await get().flushActiveTabToDisk()
      const content = await api.readFile(filePath)
      get().showInTab({
        openPath: filePath,
        openName: name,
        rawText: content,
        isDirty: false,
        saveStatus: 'idle',
        viewingCategory: null,
        viewingData: null,
        viewingTemplate: null,
      })
    },

    updateText(text) {
      // 줄이 늘거나 줄면 이 문서의 강조 표시를 같은 글에 붙어 있도록 옮긴다(lib/lineMarks.js).
      const { openPath, rawText, isDirty, baseText, lineMarks } = get()
      const marks = openPath ? lineMarks[openPath] : undefined
      const patch = { rawText: text, isDirty: true, saveStatus: 'idle', baseText: isDirty ? baseText : rawText }
      if (marks?.length) patch.lineMarks = { ...lineMarks, [openPath]: shiftMarks(marks, rawText, text) }
      set(patch)
      saving.schedule(SAVE_DEBOUNCE_MS)
    },

    // 지금 문서를 바로 저장하고, 색인에 반영될 때까지 기다린다(Ctrl+S, 문서 되돌리기).
    async saveOpenFile() {
      const { openPath, isDirty } = get()
      if (!openPath || !isDirty) return
      const saved = (await saving.saveDoc(openPath)) || (saving.inConflict(openPath) && (await saving.askConflict(openPath)))
      if (saved) await indexed()
    },

    // 탭을 벗어나기 직전(다른 탭 열기/전환)에 지금 탭의 남은 글을 디스크에 쓴다. 파일 쓰기까지만 기다리고 색인은 기다리지 않는다 —
    // 색인(상용구가 많으면 10초 넘게)을 기다리면 그동안 화면이 안 넘어가고, 그 틈에 친 글이 뒤쪽 탭에 남는다. 쓰지 못했으면 false.
    async flushActiveTabToDisk() {
      return saving.saveDoc(get().openPath)
    },

    // 창을 닫거나 새로고침하기 전에 부른다. 모두 저장했으면 true. 저장하지 못한 글이 있으면 물어보고(onAsking 으로 알림) 그 답을 돌려준다.
    async prepareToClose(onAsking) {
      if (await saving.saveAll()) return true
      onAsking?.()
      // 밖에서 바뀐 문서는 어느 글을 남길지 먼저 고르게 한다. 미루면 창을 닫지 않는다.
      for (const path of saving.dirtyPaths()) if (saving.inConflict(path) && !(await saving.askConflict(path))) return false
      if (saving.dirtyPaths().length === 0) return true
      const names = saving.dirtyPaths().map((path) => saving.docAt(path).openName)
      return get().requestConfirm({
        title: '저장하지 못한 글이 있습니다',
        message: `저장하지 못한 문서: ${names.join(', ')}\n그래도 진행하면 이 글은 사라집니다.`,
        confirmLabel: '저장하지 않고 진행',
        danger: true,
        focusCancel: true,
      })
    },

    // 지금 화면 필드(openPath/rawText/... 8개)를 새 fields로 갈아끼우면서 탭 목록도 같이
    // 맞춤 — 모든 open*/create* 액션이 마지막에 직접 set(...)하는 대신 이걸 거침. 같은 대상이
    // 이미 탭으로 있으면 그 탭을 갱신+활성화, 없으면 새 탭 추가, 실제로 열 게 없으면(fields가
    // 전부 비어 있음 — 초기 빈 워크스페이스 등) 탭 없이 화면만 비움. 호출 전에 반드시
    // flushActiveTabToDisk를 먼저 기다려야 나가는 탭의 미저장 내용이 안 날아감.
    showInTab(fields) {
      set((state) => {
        let tabs = state.activeTabId
          ? state.tabs.map((t) => (t.id === state.activeTabId ? { ...t, ...docFieldsOf(state) } : t))
          : state.tabs
        const id = tabIdOf(fields)
        if (id == null) return { ...fields, tabs, activeTabId: null }
        // 저장하지 못한 글이 남은 탭을 다시 여는 것이면 디스크의 옛 글이 아니라 그 글을 보여 준다.
        const existing = tabs.find((t) => t.id === id)
        if (existing?.isDirty) fields = { ...fields, rawText: existing.rawText, baseText: existing.baseText, isDirty: true, saveStatus: existing.saveStatus }
        const title = tabTitleOf(fields)
        tabs = tabs.some((t) => t.id === id)
          ? tabs.map((t) => (t.id === id ? { id, title, ...fields } : t))
          : [...tabs, { id, title, ...fields }]
        return withViewerIfNeeded(state, { ...fields, tabs, activeTabId: id })
      })
    },

    async switchTab(id) {
      const state = get()
      if (id === state.activeTabId) return
      await get().flushActiveTabToDisk()
      const target = get().tabs.find((t) => t.id === id)
      if (!target) return
      set((s) =>
        withViewerIfNeeded(s, {
          ...docFieldsOf(target),
          tabs: s.activeTabId ? s.tabs.map((t) => (t.id === s.activeTabId ? { ...t, ...docFieldsOf(s) } : t)) : s.tabs,
          activeTabId: id,
        }),
      )
    },

    async closeTab(id) {
      const path = id === get().activeTabId ? get().openPath : get().tabs.find((t) => t.id === id)?.openPath
      const saved = await saving.saveDoc(path)
      if (!saved && saving.inConflict(path)) {
        if (!(await saving.askConflict(path))) return
      } else if (!saved) {
        const discard = await get().requestConfirm({
          title: '저장하지 못했습니다',
          message: `"${saving.docAt(path)?.openName ?? ''}" 문서를 저장하지 못했습니다.\n탭을 닫으면 저장하지 못한 글은 사라집니다.`,
          confirmLabel: '저장하지 않고 닫기',
          danger: true,
          focusCancel: true,
        })
        if (!discard) return
        saving.forget(path)
      }
      clearScroll(id)
      set((state) => {
        const closedIndex = state.tabs.findIndex((t) => t.id === id)
        const tabs = state.tabs.filter((t) => t.id !== id)
        return withViewerIfNeeded(state, resolveTabsAfterRemoval(tabs, state.activeTabId === id, closedIndex))
      })
    },

    // 탭을 왼쪽(-1)·오른쪽(+1)으로 한 칸 옮긴다(탭 순서만 바뀌고 활성 탭과 탭 내용은 그대로). 규칙은 lib/tabOrder.js.
    moveTab(id, direction) {
      set((state) => {
        const tabs = moveTabById(state.tabs, id, direction)
        return tabs === state.tabs ? {} : { tabs }
      })
    },

    // 파일 삭제로 열려 있던 문서가 사라졌을 때(deleteCategoryPage/deleteSnippet/
    // deleteTemplate/deleteDataEntry 공통) 그 탭 자체도 같이 치움 — 그냥 화면 필드만 비우면
    // 탭 목록엔 이미 없는 파일을 가리키는 탭이 그대로 남음.
    closeTabsByPath(filePath) {
      set((state) => {
        const closedIndex = state.tabs.findIndex((t) => t.openPath === filePath)
        for (const t of state.tabs) if (t.openPath === filePath) clearScroll(t.id)
        const tabs = state.tabs.filter((t) => t.openPath !== filePath)
        return withViewerIfNeeded(state, resolveTabsAfterRemoval(tabs, state.openPath === filePath, closedIndex))
      })
    },

    // deleteFile 대상이 폴더일 수도 있어서(그 아래 열려 있던 파일 전부가 같이 사라짐) 정확히
    // 일치하는 탭 하나가 아니라 그 경로 밑에 있던 모든 열린 탭을 닫음.
    closeTabsUnderPath(filePath) {
      set((state) => {
        const closedIndex = state.tabs.findIndex((t) => isPathUnder(t.openPath, filePath))
        for (const t of state.tabs) if (isPathUnder(t.openPath, filePath)) clearScroll(t.id)
        const tabs = state.tabs.filter((t) => !isPathUnder(t.openPath, filePath))
        return withViewerIfNeeded(state, resolveTabsAfterRemoval(tabs, isPathUnder(state.openPath, filePath), closedIndex))
      })
    },

    setMode(mode) {
      if (isMobileMode() && mode !== 'preview') return // 폰은 읽기 전용이라 늘 뷰어 모드
      set({ mode })
    },

    // Switches into a mode that actually shows the editor (leaves 'dual'/
    // 'focus' as-is — only 'preview', which doesn't render EditorPane at
    // all, needs to change) and records where to jump it to.
    requestEditorJump(offset) {
      set((s) => ({ mode: s.mode === 'preview' ? 'dual' : s.mode, editorJumpOffset: offset }))
    },

    clearEditorJump() {
      set({ editorJumpOffset: null })
    },

    // 편집창에 글을 넣어 달라는 요청을 올린다(이미지 공간 우클릭 "문서에 넣기"). 편집창이 받아 커서 자리에 넣고 clearEditorInsert 로 지운다.
    requestEditorInsert(text) {
      set({ editorInsertRequest: { id: Date.now() + Math.random(), text } })
    },

    clearEditorInsert(id) {
      if (get().editorInsertRequest?.id === id) set({ editorInsertRequest: null })
    },

    // 인물 표 보기(뷰어에서 문서 대신 인물 표를 보여 줌). 규칙: lib/characterTable.js
    setCharacterTableOpen(open) {
      set({ characterTableOpen: !!open })
    },
  }
}
