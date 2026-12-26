// 제작자(Creator): dendr000 · 制作者: dendr000 · المُنشئ: dendr000
// hex: 43726561746f723a2064656e6472303030 ("Creator: dendr000")
import { create } from 'zustand'
import { getApi } from '../lib/api.js'
import { extractCategories, extractDataRefs, extractTemplateRefs, extractAliases, expandTemplateBody } from '../lib/wikiParser.js'
import { stripLeadingNumber } from '../lib/displayName.js'
import { parseDictText } from '../lib/dictCycle.js'
import { clearScroll } from '../lib/scrollMemory.js'
import { rewriteDocLinks, simulateDocIndex } from '../lib/docLinkRewrite.js'
import { isMobileMode } from '../lib/mobileMode.js'
import { OPEN_TABS_STORAGE_KEY, openTabsKey, parseOpenTabs, pickRestorable, serializeOpenTabs } from '../lib/tabRestore.js'
import { selectLoadableItems, summarizeSnippetFolders } from '../lib/snippetScope.js'
import { NO_TEMPLATE, chooseStartTemplate } from '../lib/defaultTemplate.js'
import { buildScopeWordIndex } from '../lib/scopeWords.js'
import { shiftMarks } from '../lib/lineMarks.js'
import { hasImageRef, renameImageRefs } from '../lib/imageRefs.js'
import { DEFAULT_MODE, modeForDocFields } from '../lib/viewMode.js'
import { moveTabById } from '../lib/tabOrder.js'
import { errorText } from '../lib/errorText.js'
import { removeFromDisk } from './removeFromDisk.js'
import { createDocSaving, syncRewrittenDocs } from './docSaving.js'
import { createSettings } from './settings.js'
import { SCAFFOLD_TRIGGER_NAMES, WORK_FOLDER_SCAFFOLD, WORK_FOLDER_OPEN_DOC, PROTAGONIST_LINK_SUBFOLDER, PROTAGONIST_DOC_PREFIX, basename, dirnameOf, findWorkFolderContext, buildAutoCategoryNames, applyAutoCategoryTags, applyKeywordCategories, writeAutoCategoryTags, writeWorkDocStart, protagonistCategoryName, categoryNameForPath, rewriteCategoryPrefix } from './workFolder.js'
import { isSnippetPath, createSnippetIndex } from './snippetIndex.js'
import { createSnippets } from './snippets.js'
import { createDict } from './dict.js'

const SAVE_DEBOUNCE_MS = 800
const WATCH_REBUILD_DEBOUNCE_MS = 400

// 열어 둔 문서의 저장(docSaving.js). 스토어를 만들 때 채운다.
let saving = null
// 저장한 뒤 뒤에서 도는 색인 갱신(reindexSoon). 도는 중에 또 저장되면 끝난 뒤 한 번만 더 돈다.
let indexing = null
let indexAgain = false
// 색인을 만들기 시작한 순서와 마지막으로 내보낸 번호. 먼저 시작한 것이 늦게 끝나 새 색인을 덮지 않게 한다.
let indexStarted = 0
let indexPublished = 0
let watchRebuildTimer = null
// Not reactive state on purpose — a live Promise resolver can't be stored
// through zustand's set()/get() cleanly, so it lives in this module-level
// slot instead.
let promptResolve = null
let confirmResolve = null
let noticeTimer = null
// Unsubscribe for the currently-registered onWatchEvent listener (see
// loadWorkspace) — without tracking this, switching workspaces would just
// keep stacking a new listener on top of the last one forever, each firing
// its own full rebuildIndexes() on every future file change.
let unsubscribeWatch = null

// A real file path can use either separator depending on where it came
// from (Windows APIs mostly give "\", but this app also runs against the
// browser-preview mock's "/"-only paths) — childPath?.startsWith(`${parentPath}/`)
// alone missed the "\" case, so deleting a folder never noticed the open
// document was inside it and left the editor showing content for a file
// that no longer exists.
function isPathUnder(childPath, parentPath) {
  return childPath === parentPath || childPath?.startsWith(`${parentPath}/`) || childPath?.startsWith(`${parentPath}\\`)
}

// Renaming/moving a FOLDER carries its whole subtree with it on disk (one
// fs.renameSync call), but any open tab pointing at a file nested inside it
// still has the OLD path until something updates it too — otherwise that
// tab looks fine but a later autosave writes to a path that no longer
// exists, silently creating a stray duplicate file instead of saving over
// the real one (same class of bug closeTab's own comment warns about).
// Used by both renameFile (same parent, new name) and moveFile (new
// parent, same name) — either way, a tab whose path is oldPath itself, or
// nested under it, needs that same prefix swapped for newPath.
function rewriteTabPath(openPath, oldPath, newPath) {
  if (openPath === oldPath) return newPath
  if (isPathUnder(openPath, oldPath)) return newPath + openPath.slice(oldPath.length)
  return openPath
}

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

function flattenFiles(nodes, acc = []) {
  for (const node of nodes ?? []) {
    if (node.type === 'file') acc.push(node)
    else if (node.children) flattenFiles(node.children, acc)
  }
  return acc
}

function findNodeByPath(nodes, targetPath) {
  for (const node of nodes ?? []) {
    if (node.path === targetPath) return node
    if (node.children) {
      const found = findNodeByPath(node.children, targetPath)
      if (found) return found
    }
  }
  return null
}

// 이름을 바꾸거나 옮기는 문서(폴더면 안의 모든 문서)의 Map(옛 경로 -> 새 경로). 폴더 경로의 앞부분만 새 경로로 바뀐다. 트리는 바꾸기 전 것이다.
function collectDocMoves(tree, oldPath, newPath, type) {
  const moves = new Map()
  const node = findNodeByPath(tree, oldPath)
  if (!node) return moves
  const files = type === 'dir' ? flattenFiles(node.children ?? []) : node.type === 'file' ? [node] : []
  for (const file of files) moves.set(file.path, `${newPath}${file.path.slice(oldPath.length)}`)
  return moves
}

// 폴더 이름을 바꾸거나 옮긴 뒤 그 문서들의 분류를 새 이름으로 고친다. 열린 탭의 글도 함께 고친다(안 그러면 그 탭이 저장되면서 옛 분류로 되돌린다).
// 폴더는 이미 바뀌었으므로, 고치지 못한 문서가 있어도 멈추지 않고 나머지를 마친 뒤 알린다.
async function retagDocs(paths, oldName, newName) {
  if (!oldName || !newName || oldName === newName) return
  const api = getApi()
  const retag = (text) => rewriteCategoryPrefix(text, oldName, newName)
  const failed = []
  for (const path of paths) {
    try {
      await saving.saveDoc(path) // 저장 중이던 새 글을 아래에서 읽은 옛 글로 덮지 않게
      const content = await api.readFile(path)
      const updated = retag(content)
      if (updated !== content) await api.writeFile(path, updated)
      useAppStore.setState((s) => syncRewrittenDocs(s, new Map([[path, updated]]), retag))
    } catch (err) {
      console.error('분류를 고치지 못했습니다', path, err)
      failed.push(basename(path).replace(/\.md$/i, ''))
    }
  }
  if (failed.length === 0) return
  const more = failed.length > 1 ? ` 외 ${failed.length - 1}개` : ''
  useAppStore.getState().showNotice(`"${failed[0]}"${more} 문서의 분류를 "${newName}" 으로 바꾸지 못했습니다. 문서를 열어 직접 고쳐 주세요.`)
}

// 시작 복원이 끝나 탭 목록 저장을 시작해도 되는지. 시작 중(initWorkspace)에만 false 로 둔다.
let tabsPersistReady = true

const { noteSnippetChange, takeSnippetChanges, applySnippetTexts, readSnippetsWithProgress } = createSnippetIndex({
  get: () => useAppStore.getState(),
  set: (patch) => useAppStore.setState(patch),
})

export const useAppStore = create((set, get) => ({
  ...createSettings(set, get),
  ...createSnippets(set, get, { saveDoc: (path) => saving.saveDoc(path), readSnippetsWithProgress }),
  ...createDict(set, get),

  workspacePath: null,
  tree: [],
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
  // { [categoryName]: { members: [{path,name}], parents: [name], pagePath, pageRawText } }
  categoryIndex: {},
  // { [`${type}/${name}`]: { type, name, path, rawText, usedBy: [{path,name}] } }
  dataIndex: {},
  // { [name]: { name, path, rawText, usedBy: [{path,name}] } }
  templateIndex: {},
  // { [path]: { content, aliases } } for every regular workspace document —
  // built as a side effect of rebuildIndexes' own read-every-file pass (no
  // extra I/O), kept around so title/content/[[별칭:...]] search doesn't
  // need to re-read from disk.
  searchIndex: {},
  // { [name or stripLeadingNumber(name)]: [{path, name}, ...] } — how
  // [[문서명]] wikilinks resolve to a real document. See rebuildIndexes.
  docIndex: {},
  // Set when a 분류 badge is clicked for a category with no real page file
  // yet, so ViewerPane can show the auto-generated listing on its own.
  viewingCategory: null,
  // Same idea as viewingCategory, for a [[자료:유형/이름]] card with no entry
  // file yet, or when browsing the 자료 sidebar directly.
  viewingData: null,
  // Same idea again, for browsing/creating a 틀 from the sidebar.
  viewingTemplate: null,
  // { [name]: { name, ext, path, dataUrl } } — every registered image
  // ([[파일:이름]]), read as a data URL so the viewer can render it with no
  // extra IPC round trip. See rebuildIndexes and importImage/deleteImage.
  imageIndex: {},
  // 이미지 공간의 "문서에 넣기"가 편집창에 글을 넣어 달라고 보내는 요청({ id, text }) 또는 null. 편집창(EditorPane)이 받아 커서 자리에 넣고 지운다(클립보드를 쓰지 않으려는 것).
  editorInsertRequest: null,
  // { title, fields, confirmLabel? } when a PromptModal should be showing —
  // see requestPrompt/resolvePrompt. Electron never implements
  // window.prompt() (alert/confirm work, prompt doesn't), so every
  // "ask for a name" flow in the app goes through this instead.
  promptRequest: null,
  confirmRequest: null,
  notice: null,

  requestPrompt(config) {
    return new Promise((resolve) => {
      promptResolve = resolve
      set({ promptRequest: config })
    })
  },

  // 앱 안의 확인 창(삭제 등). 시스템 확인 창(window.confirm)은 앱 디자인과 따로 놀고 Enter 로 바로 확인하기 어려워 이걸 쓴다.
  // 결과는 true(확인)/false(취소)로 풀리는 약속. 규칙: components/ConfirmModal.jsx
  requestConfirm(config) {
    return new Promise((resolve) => {
      confirmResolve?.(false)
      confirmResolve = resolve
      set({ confirmRequest: config })
    })
  },

  resolveConfirm(result) {
    set({ confirmRequest: null })
    const resolve = confirmResolve
    confirmResolve = null
    resolve?.(result === 'alt' ? 'alt' : result === true)
  },

  // 멈추지 않고 잠깐 떴다 사라지는 알림(눌러야 하는 확인 창을 대신한다). 앞의 알림이 떠 있으면 지우지 않고 아래 줄에 잇는다(최근 3개).
  showNotice(text) {
    if (noticeTimer) clearTimeout(noticeTimer)
    const shown = (get().notice ?? '').split('\n').filter((line) => line && line !== text)
    set({ notice: [...shown, text].slice(-3).join('\n') })
    noticeTimer = setTimeout(() => set({ notice: null }), 8000)
  },

  clearNotice() {
    if (noticeTimer) clearTimeout(noticeTimer)
    set({ notice: null })
  },

  resolvePrompt(result) {
    set({ promptRequest: null })
    const resolve = promptResolve
    promptResolve = null
    resolve?.(result)
  },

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

  // One pass over every workspace document builds all three dedicated-space
  // indexes at once (each doc is only read from disk once):
  //  - categoryIndex: [[분류:이름]] tags (→ members) + every file in
  //    .wikidesk-categories (→ that category's own page: description +
  //    its own parent categories)
  //  - dataIndex: [[자료:유형/이름]] refs (→ usedBy) + every file in
  //    .wikidesk-data (→ that entry's stored fields)
  //  - templateIndex: {{틀:이름...}}/[include(이름...)] refs (→ usedBy) +
  //    every file in .wikidesk-templates (→ that template's raw body, used
  //    both for the sidebar view and to actually expand calls at render time)
  // 상용구는 1만 개가 넘을 수 있어 기본으로는 다시 읽지 않는다. 상용구를 만들거나 지운 곳만 { snippets: 'reload' } 로 부른다.
  async rebuildIndexes({ snippets = 'keep' } = {}) {
    const api = getApi()
    const { workspacePath } = get()
    if (!workspacePath) return
    const order = ++indexStarted
    const files = flattenFiles(get().tree)

    // [[문서명]] wikilinks resolve against this: keyed by both a doc's real
    // file name and (when it has a leading order number like "0891 치고마")
    // its number-stripped display name too, so [[치고마]] finds it without
    // the link author needing to know/type the number. Each key maps to a
    // list since more than one doc can share a name (or a stripped name) —
    // the renderer treats >1 as ambiguous rather than guessing.
    const docIndex = {}
    const indexDoc = (key, file) => {
      if (!key) return
      if (!docIndex[key]) docIndex[key] = []
      if (!docIndex[key].some((d) => d.path === file.path)) {
        docIndex[key].push({ path: file.path, name: file.name })
      }
    }
    for (const file of files) {
      indexDoc(file.name, file)
      const stripped = stripLeadingNumber(file.name)
      if (stripped !== file.name) indexDoc(stripped, file)
    }

    const categoryIndex = {}
    const ensureCategory = (name) => {
      if (!categoryIndex[name]) {
        categoryIndex[name] = { members: [], parents: [], pagePath: null, pageName: null, pageRawText: '' }
      }
      return categoryIndex[name]
    }

    const dataIndex = {}
    const ensureData = (type, name) => {
      const key = `${type}/${name}`
      if (!dataIndex[key]) {
        dataIndex[key] = { type, name, path: null, rawText: '', usedBy: [] }
      }
      return dataIndex[key]
    }

    const templateIndex = {}
    const ensureTemplate = (name) => {
      if (!templateIndex[name]) {
        templateIndex[name] = { name, path: null, rawText: '', usedBy: [] }
      }
      return templateIndex[name]
    }

    const searchIndex = {}
    for (const file of files) {
      let content = ''
      try {
        content = await api.readFile(file.path)
      } catch {
        continue
      }
      const aliases = extractAliases(content)
      searchIndex[file.path] = { content, aliases }
      // A document's [[별칭:이름]] tags resolve [[문서명]] wikilinks the
      // same as its real (or number-stripped) file name does — so a Pokémon
      // that only ever appears as one line in its evolved form's article
      // (real namu wiki style: no separate "0891 치고마" stub, [[별칭:치고마]]
      // declared inside "0892 우라오스" instead) still makes [[치고마]] and
      // the auto "]]"-triggered rewrite in EditorPane.jsx resolve straight
      // to that real document, with no dummy file required.
      for (const alias of aliases) indexDoc(alias, file)
      for (const cat of extractCategories(content)) {
        ensureCategory(cat).members.push({ path: file.path, name: file.name })
      }
      for (const ref of extractDataRefs(content)) {
        ensureData(ref.type, ref.name).usedBy.push({ path: file.path, name: file.name })
      }
      for (const name of extractTemplateRefs(content)) {
        ensureTemplate(name).usedBy.push({ path: file.path, name: file.name })
      }
    }

    const categoryPages = await api.scanCategories(workspacePath)
    for (const page of categoryPages) {
      let content = ''
      try {
        content = await api.readFile(page.path)
      } catch {
        continue
      }
      const entry = ensureCategory(page.name)
      entry.pagePath = page.path
      entry.pageName = page.name
      entry.pageRawText = content
      entry.parents = extractCategories(content)
    }

    const dataEntries = await api.scanData(workspacePath)
    for (const item of dataEntries) {
      let content = ''
      try {
        content = await api.readFile(item.path)
      } catch {
        continue
      }
      const entry = ensureData(item.type, item.name)
      entry.path = item.path
      entry.rawText = content
    }

    const templates = await api.scanTemplates(workspacePath)
    for (const item of templates) {
      let content = ''
      try {
        content = await api.readFile(item.path)
      } catch {
        continue
      }
      const entry = ensureTemplate(item.name)
      entry.path = item.path
      entry.rawText = content
    }

    // 고유명사 사전 — one flat file, re-read fresh from disk every rebuild
    // same as everything else here. 화면에서 찾고 순환 치환하는 데만 쓴다(저장은 bulkAddDictEntries 의 설명 참고).
    const dictMap = parseDictText(await api.readDict(workspacePath))

    // Images carry their own content (a data URL) straight from scanImages
    // rather than a separate per-entry readFile pass — there's no text body
    // to read, and reading the binary is what building that data URL
    // already did on the main-process side.
    const imageEntries = await api.scanImages(workspacePath)
    const imageIndex = {}
    for (const item of imageEntries) {
      imageIndex[item.name] = item
    }

    // 폴더 범위 영어 단어 색인 — 추천이 켜져 있을 때만 만든다(문서 전체를 한 번 훑는 계산이라서).
    const scopeWordIndex = get().scopeWordSuggestEnabled ? buildScopeWordIndex(searchIndex, workspacePath) : null
    // 상용구를 뺀 나머지 색인을 먼저 내보낸다 — 상용구가 수천 개여서 오래 걸려도 검색·문서 링크·분류 같은 것은 바로 쓸 수 있다.
    // 만드는 사이 작업 폴더가 바뀌었으면 옛 폴더의 색인이라 버리고, 나중에 시작한 색인이 이미 나왔으면 이것은 내보내지 않는다.
    if (get().workspacePath !== workspacePath) return
    if (order > indexPublished) {
      indexPublished = order
      set({ categoryIndex, dataIndex, templateIndex, searchIndex, docIndex, imageIndex, dictMap, scopeWordIndex })
    }

    // 상용구 — same shape as 자료 above, keyed by "카테고리/제목" (a title
    // can legitimately repeat across different categories).
    if (snippets === 'keep') return
    const snippetItems = await api.scanSnippets(workspacePath)
    // 폴더별 순서 목록(_순서.txt, lib/snippetOrder.js)을 한 번에 받아 폴더마다 해석해 둔다. 후보에
    // rank(목록에서의 위치, 작을수록 위)를 붙여 추천 팝업이 SELECT 를 SET 보다 위에 올리게 하는 데 쓴다.
    const snippetOrderTexts = (await api.readSnippetOrders?.(workspacePath)) ?? {}
    // 체크를 푼 폴더(폴더별 사용 탭)는 파일을 읽지 않는다 — 시작이 빨라진다. 폴더 목록(snippetFolders)에는 그대로 남겨 다시 켤 수 있게 한다.
    set({ snippetFolders: summarizeSnippetFolders(snippetItems) })
    const snippetIndex = await readSnippetsWithProgress(api, selectLoadableItems(snippetItems, get().disabledSnippetFolders), snippetOrderTexts)
    if (snippetIndex) set({ snippetIndex }) // null 이면 더 새로운 불러오기가 시작됐다는 뜻이라 이 결과는 버린다
  },

  // Opens a category: loads its page for editing if one already exists,
  // otherwise just switches the viewer into category mode so the "만들기"
  // CTA can show.
  async openCategory(name) {
    const api = getApi()
    await get().flushActiveTabToDisk()
    const entry = get().categoryIndex[name]
    if (entry?.pagePath) {
      const content = await api.readFile(entry.pagePath)
      get().showInTab({
        openPath: entry.pagePath,
        openName: entry.pageName,
        rawText: content,
        isDirty: false,
        saveStatus: 'idle',
        viewingCategory: name,
        viewingData: null,
        viewingTemplate: null,
      })
    } else {
      get().showInTab({
        openPath: null,
        openName: null,
        rawText: '',
        isDirty: false,
        saveStatus: 'idle',
        viewingCategory: name,
        viewingData: null,
        viewingTemplate: null,
      })
    }
  },

  closeCategory() {
    set({ viewingCategory: null })
  },

  async createCategoryPage(categoryName) {
    const api = getApi()
    const { workspacePath } = get()
    if (!workspacePath) return
    await api.ensureCategoryPage(workspacePath, categoryName)
    await get().rebuildIndexes()
    await get().openCategory(categoryName)
  },

  // Deletes just the category's own page (description + its parent tags).
  // Documents still tagged with [[분류:이름]] keep showing up as members —
  // this only removes the empty/orphaned page itself, e.g. after renaming
  // every tag away from a category and leaving its page behind with 0 docs.
  async deleteCategoryPage(name) {
    const entry = get().categoryIndex[name]
    if (!entry?.pagePath) return false
    if (!(await get().removeFile(entry.pagePath, `분류:${name}`))) return false
    get().closeTabsByPath(entry.pagePath)
    if (get().viewingCategory === name) {
      set({ viewingCategory: null })
    }
    await get().rebuildIndexes()
    return true
  },

  // Opens a data entry (유형/이름): loads it for editing if a real file
  // exists yet, otherwise just switches the viewer into "자료" mode so the
  // "만들기" CTA can show. Mirrors openCategory.
  async openDataEntry(type, name) {
    const api = getApi()
    await get().flushActiveTabToDisk()
    const key = `${type}/${name}`
    const entry = get().dataIndex[key]
    if (entry?.path) {
      const content = await api.readFile(entry.path)
      get().showInTab({
        openPath: entry.path,
        openName: entry.name,
        rawText: content,
        isDirty: false,
        saveStatus: 'idle',
        viewingData: { type, name },
        viewingCategory: null,
        viewingTemplate: null,
      })
    } else {
      get().showInTab({
        openPath: null,
        openName: null,
        rawText: '',
        isDirty: false,
        saveStatus: 'idle',
        viewingData: { type, name },
        viewingCategory: null,
        viewingTemplate: null,
      })
    }
  },

  closeDataView() {
    set({ viewingData: null })
  },

  async createDataEntry(type, name) {
    const api = getApi()
    const { workspacePath } = get()
    if (!workspacePath) return
    await api.ensureDataEntry(workspacePath, type, name)
    await get().rebuildIndexes()
    await get().openDataEntry(type, name)
  },

  // Opens a template (틀): loads it for editing if a real file exists yet,
  // otherwise just switches the viewer into "틀" mode so the "만들기" CTA
  // can show. Mirrors openCategory/openDataEntry.
  async openTemplate(name) {
    const api = getApi()
    await get().flushActiveTabToDisk()
    const entry = get().templateIndex[name]
    if (entry?.path) {
      const content = await api.readFile(entry.path)
      get().showInTab({
        openPath: entry.path,
        openName: entry.name,
        rawText: content,
        isDirty: false,
        saveStatus: 'idle',
        viewingTemplate: name,
        viewingCategory: null,
        viewingData: null,
      })
    } else {
      get().showInTab({
        openPath: null,
        openName: null,
        rawText: '',
        isDirty: false,
        saveStatus: 'idle',
        viewingTemplate: name,
        viewingCategory: null,
        viewingData: null,
      })
    }
  },

  closeTemplateView() {
    set({ viewingTemplate: null })
  },

  async createTemplate(name) {
    const api = getApi()
    const { workspacePath } = get()
    if (!workspacePath) return
    await api.ensureTemplate(workspacePath, name)
    await get().rebuildIndexes()
    await get().openTemplate(name)
  },

  // Deletes just the template's own file. Documents that still call
  // {{틀:이름}}/[include(이름)] will show the "틀 없음" placeholder again.
  async deleteTemplate(name) {
    const entry = get().templateIndex[name]
    if (!entry?.path) return false
    if (!(await get().removeFile(entry.path, `틀:${name}`))) return false
    get().closeTabsByPath(entry.path)
    if (get().viewingTemplate === name) {
      set({ viewingTemplate: null })
    }
    await get().rebuildIndexes()
    return true
  },

  // Deletes just the data entry's own file. Documents that still reference
  // it via [[자료:유형/이름]] will show the "자료 없음" placeholder again.
  async deleteDataEntry(type, name) {
    const key = `${type}/${name}`
    const entry = get().dataIndex[key]
    if (!entry?.path) return false
    if (!(await get().removeFile(entry.path, key))) return false
    get().closeTabsByPath(entry.path)
    const viewingData = get().viewingData
    if (viewingData?.type === type && viewingData?.name === name) {
      set({ viewingData: null })
    }
    await get().rebuildIndexes()
    return true
  },

  // Opens a native file picker (main process side — see electron/main.js)
  // and copies whatever's chosen into the workspace's dedicated image space.
  // Returns the registered name (for callers that want to insert
  // [[파일:이름]] right away, e.g. the editor toolbar), or null if the user
  // canceled the picker.
  async importImage() {
    const api = getApi()
    const { workspacePath } = get()
    if (!workspacePath) return null
    const imported = await api.importImage(workspacePath)
    if (!imported) return null
    await get().rebuildIndexes()
    return imported.name
  },

  // Deletes just the image file. Documents that still reference it via
  // [[파일:이름]] will show the "파일 없음" placeholder again.
  async deleteImage(name) {
    const entry = get().imageIndex[name]
    if (!entry?.path) return false
    if (!(await get().removeFile(entry.path, name))) return false
    await get().rebuildIndexes()
    return true
  },

  // Bulk drag & drop from Explorer (see FileTree.jsx's handleDrop) —
  // imports every file one at a time (each needs its own name-collision
  // check against what's already registered, including earlier files in
  // this same drop) and rebuilds indexes once at the end rather than after
  // each one.
  async importImageFiles(files) {
    const api = getApi()
    const { workspacePath } = get()
    if (!workspacePath || files.length === 0) return
    for (const { name, base64 } of files) {
      await api.importImageData(workspacePath, name, base64)
    }
    await get().rebuildIndexes()
  },

  // Renames just the image file (keeps its extension — see fileSystem.js's
  // renameImage). Same as delete: existing [[파일:이름]] references using
  // the old name just go back to showing the "파일 없음" placeholder,
  // they're not rewritten.
  // 이미지 이름을 바꾸고, 문서에 이미 쓰여 있는 [[파일:옛이름]] 참조도 새 이름으로 같이 바꾼다(lib/imageRefs.js). 바꾼 문서 수를 돌려준다.
  async renameImage(oldName, newName) {
    const api = getApi()
    const { workspacePath } = get()
    if (!workspacePath) return 0
    // 열어 둔 문서의 저장 안 된 글이 아래에서 디스크 글을 고칠 때 덮어써지거나 되돌려지지 않도록 먼저 저장한다.
    await get().flushActiveTabToDisk()
    const renamed = await api.renameImage(workspacePath, oldName, newName)
    const finalName = renamed?.name ?? newName
    const changed = finalName !== oldName ? await get().rewriteImageReferences(oldName, finalName) : 0
    await get().rebuildIndexes()
    return changed
  },

  // 문서·틀·자료·분류 페이지·상용구 중 oldName 이미지를 참조하는 글을 찾아 newName 으로 바꿔 저장하고, 열려 있는 탭의 글도 같이 맞춘다. 바꾼 개수를 돌려준다.
  async rewriteImageReferences(oldName, newName) {
    const api = getApi()
    const state = get()
    const candidates = new Map() // 경로 -> 색인에 있는 글(후보를 빨리 가리는 용도, 실제 글은 디스크에서 다시 읽는다)
    for (const [path, entry] of Object.entries(state.searchIndex)) candidates.set(path, entry.content)
    for (const entry of Object.values(state.templateIndex)) if (entry.path) candidates.set(entry.path, entry.rawText)
    for (const entry of Object.values(state.dataIndex)) if (entry.path) candidates.set(entry.path, entry.rawText)
    for (const entry of Object.values(state.categoryIndex)) if (entry.pagePath) candidates.set(entry.pagePath, entry.pageRawText)
    for (const entry of Object.values(state.snippetIndex)) candidates.set(entry.path, entry.content)
    // 지금 열어 둔 탭의 글과 화면에 열린 문서의 글(색인보다 새로울 수 있다)도 후보에 넣는다.
    for (const tab of state.tabs) if (tab.openPath) candidates.set(tab.openPath, tab.rawText)
    if (state.openPath) candidates.set(state.openPath, state.rawText) // 화면에 열린 문서의 지금 글(탭 스냅샷보다 새롭다)

    const rewritten = new Map() // 경로 -> 바뀐 글
    for (const [path, indexed] of candidates) {
      if (typeof indexed !== 'string' || !hasImageRef(indexed, oldName)) continue
      let content
      try {
        content = await api.readFile(path)
      } catch {
        continue
      }
      const updated = renameImageRefs(content, oldName, newName)
      if (updated === content) continue
      await api.writeFile(path, updated)
      rewritten.set(path, updated)
    }
    if (rewritten.size === 0) return 0
    applySnippetTexts(rewritten)

    // 열려 있는 탭의 글을 방금 쓴 글로 바꾼다(안 그러면 그 탭이 나중에 저장되면서 옛 참조로 되돌려 버린다).
    set((s) => syncRewrittenDocs(s, rewritten, (text) => renameImageRefs(text, oldName, newName)))
    return rewritten.size
  },

  // 편집창에 글을 넣어 달라는 요청을 올린다(이미지 공간 우클릭 "문서에 넣기"). 편집창이 받아 커서 자리에 넣고 clearEditorInsert 로 지운다.
  requestEditorInsert(text) {
    set({ editorInsertRequest: { id: Date.now() + Math.random(), text } })
  },

  clearEditorInsert(id) {
    if (get().editorInsertRequest?.id === id) set({ editorInsertRequest: null })
  },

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
    if (saved) await indexing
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

  // skeletonTemplateName is a "글양식" — a one-time starting point copied
  // from an existing 틀 document (its @매개변수@/{{{매개변수}}} tokens
  // resolved to their defaults and its {{{#!if}}} blocks evaluated with no
  // parameters passed, same as expandTemplateBody with an empty params
  // object), unlike a normal {{틀:이름}} call which stays live. This
  // mirrors how MediaWiki-family wikis reuse template documents for both
  // live transclusion and subst:-style one-time copying instead of keeping
  // two separate systems.
  async createDoc(dirPath, name, skeletonTemplateName) {
    const api = getApi()
    const filePath = await api.createFile(dirPath, name)
    // 시작 내용 우선순위: 사용자가 고른 글양식 > 폴더 기본 틀 설정(폴더 우클릭 "기본 틀 설정…", 가장 가까운 윗 폴더) >
    // 기본 빈 분류 줄. 입력창에서 "틀을 쓰지 않음"(NO_TEMPLATE)을 고르면 폴더 설정을 건너뛰고 빈 분류 줄로 시작한다
    // (규칙은 lib/defaultTemplate.js).
    // 그 위에 ① 작품 폴더의 구조 기반 자동 분류 ② 폴더의 "자동 분류"(읽어들일 글자, lib/autoCategory.js)를 차례로
    // 얹는다. 기본 내용 그대로면(바뀐 게 없으면) 다시 쓰지 않는다.
    const { workspacePath, templateIndex } = get()
    const folderDefault =
      skeletonTemplateName === NO_TEMPLATE ? null : await api.readDefaultTemplate?.(workspacePath, dirPath)
    const choice = chooseStartTemplate({
      explicit: skeletonTemplateName,
      folderDefaultName: folderDefault?.template,
      templateIndex,
    })
    const workFolderNames = buildAutoCategoryNames(dirPath)
    let initial // 기본 빈 분류 줄일 때만: 만들자마자 들어 있던 내용(바뀌었는지 비교용)
    let content
    if (choice.template) {
      content = applyAutoCategoryTags(expandTemplateBody(choice.template.rawText, {}), workFolderNames)
    } else {
      initial = await api.readFile(filePath)
      content = applyAutoCategoryTags(initial, workFolderNames)
    }
    content = await applyKeywordCategories(api, get().workspacePath, dirPath, name, content)
    if (content !== initial) await api.writeFile(filePath, content)
    await get().refreshTree()
    await get().rebuildIndexes()
    await get().openFile(filePath, name)
  },

  // 폴더의 "기본 틀"(새 문서를 만들 때 자동으로 고를 글양식 이름)을 저장한다. 빈 이름이면 해제. 폴더 안의 숨김 파일에
  // 저장되어 폴더를 옮기거나 이름을 바꿔도 따라간다(electron/fileSystem.js 의 writeDefaultTemplate).
  async saveDefaultTemplate(folderPath, templateName) {
    await getApi().writeDefaultTemplate(folderPath, templateName)
  },

  // 폴더의 "새 폴더 구성"(하위 폴더를 만들 때 자동으로 만들 문서 이름 목록)을 저장한다. 빈 목록이면 해제.
  async saveFolderScaffold(folderPath, files) {
    await getApi().writeFolderScaffold(folderPath, files)
  },

  // 폴더의 "자동 분류" 설정(읽어들일 글자 목록)을 저장한다. 빈 목록이면 해제. 폴더 안의 숨김 파일에 저장되어
  // 폴더를 옮기거나 이름을 바꿔도 따라간다(electron/fileSystem.js 의 writeAutoCategory).
  async saveAutoCategory(folderPath, keywords) {
    await getApi().writeAutoCategory(folderPath, keywords)
  },

  // Drag-and-dropped .md/.txt files: create each as a new doc (content
  // included) in dirPath, then open the last one imported.
  async importFiles(dirPath, files) {
    const api = getApi()
    let lastPath = null
    let lastName = null
    for (const { name, content } of files) {
      const filePath = await api.createFile(dirPath, name)
      await api.writeFile(filePath, content)
      lastPath = filePath
      lastName = name
    }
    await get().refreshTree()
    await get().rebuildIndexes()
    if (lastPath) await get().openFile(lastPath, lastName)
  },

  async createFolder(dirPath, name) {
    if (SCAFFOLD_TRIGGER_NAMES.has(basename(dirPath))) {
      await get().createWorkFolder(dirPath, name)
      return
    }
    const api = getApi()
    // 폴더에 "새 폴더 구성"이 설정돼 있으면(lib/folderScaffold.js) 새 폴더 안에 그 문서들을 만들고 첫 문서를 연다.
    const scaffoldFiles = (await api.readFolderScaffold?.(dirPath)) ?? []
    const folderPath = await api.createFolder(dirPath, name)
    if (scaffoldFiles.length === 0) {
      await get().refreshTree()
      return
    }
    let firstPath = null
    try {
      for (const docName of scaffoldFiles) {
        const filePath = await api.createFile(folderPath, docName)
        if (firstPath === null) firstPath = filePath
        await writeAutoCategoryTags(api, filePath, folderPath)
      }
    } finally {
      // 중간에 실패해도 이미 만들어진 폴더·문서가 트리에 보이도록 갱신한다.
      await get().refreshTree()
      await get().rebuildIndexes()
    }
    // 탭 제목은 실제로 만들어진 파일 이름에서 얻는다(이름이 겹쳐 ' (1)' 이 붙었을 수 있다).
    await get().openFile(firstPath, basename(firstPath).replace(/\.md$/i, ''))
  },

  // Auto-scaffold triggered by createFolder when the parent is 소설/웹툰/만화:
  // 01 주인공(+능력/아이템), 02 등장인물(+00 주인공·4 색 이름 문서), 03 사전(+설정), 04 기록(빈 폴더)
  // subfolders — 작품 이름과 같은 개요 문서는 만들지 않는다. 끝나면 00 주인공 문서를 연다.
  async createWorkFolder(dirPath, name) {
    const api = getApi()
    const folderPath = await api.createFolder(dirPath, name)
    let openPath = null
    for (const [subName, docNames] of Object.entries(WORK_FOLDER_SCAFFOLD)) {
      const subPath = await api.createFolder(folderPath, subName)
      for (const docName of docNames) {
        const filePath = await api.createFile(subPath, docName)
        await writeWorkDocStart(api, filePath, subPath)
        if (subName === WORK_FOLDER_OPEN_DOC[0] && docName === WORK_FOLDER_OPEN_DOC[1]) openPath = filePath
      }
    }
    await get().refreshTree()
    await get().rebuildIndexes()
    if (openPath) await get().openFile(openPath, basename(openPath).replace(/\.md$/i, ''))
  },

  // filePath may be a folder — deleting one takes everything nested under
  // it with it, so the currently open doc needs clearing if it was inside
  // (not just an exact path match, which only covers deleting that one
  // open file itself).
  async deleteFile(filePath) {
    const removed = await get().removeFile(filePath, basename(filePath).replace(/\.md$/i, ''))
    if (removed) get().closeTabsUnderPath(filePath)
    // 폴더를 지우다 중간에 실패했으면 일부만 남았을 수 있어, 실패했을 때도 목록은 다시 읽는다.
    await get().refreshTree()
    if (removed) await get().rebuildIndexes()
    return removed
  },

  // 디스크에서 지우는 일을 한 곳에서 한다(removeFromDisk.js). 지웠으면 true.
  removeFile(filePath, name) {
    const saveOpenDocs = () =>
      Promise.all(saving.dirtyPaths().filter((path) => path === filePath || isPathUnder(path, filePath)).map((path) => saving.saveDoc(path)))
    return removeFromDisk({ api: getApi(), state: get(), name, filePath, saveOpenDocs })
  },

  // 이름을 바꾸거나 옮기기 전에, 그 문서(폴더면 안의 문서들)를 가리키는 [[링크]] 가 몇 개 문서에 몇 군데 있는지 센다(확인창에 보이려고). 아무것도 바꾸지 않는다.
  // kind: 'rename' (newName 필요) | 'move' (destDirPath 필요). 새 이름은 만들어 본 것이라 실제 저장 이름(금지 글자 정리 등)과 조금 다를 수 있다.
  planDocLinkUpdate({ kind, filePath, type, newName, destDirPath }) {
    const sep = filePath.includes('\\') ? '\\' : '/'
    const base = kind === 'move' ? destDirPath : dirnameOf(filePath)
    const leaf = kind === 'move' ? filePath.split(/[\\/]/).pop() : type === 'dir' ? newName : `${newName}.md`
    const newPath = `${base}${sep}${leaf}`
    const moves = collectDocMoves(get().tree, filePath, newPath, type)
    if (moves.size === 0 || newPath === filePath) return { docs: 0, links: 0 }
    const { docIndex, searchIndex, rawText, openPath } = get()
    const newIndex = simulateDocIndex(docIndex, moves)
    let docs = 0
    let links = 0
    for (const [path, entry] of Object.entries(searchIndex)) {
      const text = path === openPath ? rawText : entry.content
      const { count } = rewriteDocLinks(text, { oldIndex: docIndex, newIndex, moves })
      if (count > 0) {
        docs += 1
        links += count
      }
    }
    return { docs, links }
  },

  // 이름을 바꾼 뒤(또는 옮긴 뒤) 다른 문서의 [[링크]] 를 새 이름으로 고쳐 저장한다. 고치기 전의 글은 문서 기록에 사본으로 남기고,
  // 열려 있는 탭의 글도 맞춘다. oldIndex 는 바꾸기 전의 문서 색인, moves 는 Map(옛 경로 -> 새 경로). 바꾼 { docs, links } 를 돌려준다.
  async applyDocLinkUpdate(oldIndex, moves) {
    const api = getApi()
    await get().flushActiveTabToDisk()
    const newIndex = simulateDocIndex(oldIndex, moves)
    const rewritten = new Map()
    let links = 0
    for (const [path, entry] of Object.entries(get().searchIndex)) {
      // 열어 둔 문서는 색인보다 화면의 글이 새롭다(저장 직후에는 색인이 아직 옛 글일 수 있다).
      const known = saving.docAt(path)?.rawText ?? entry.content
      if (typeof known !== 'string' || !known.includes('[[')) continue
      let content
      try {
        content = await api.readFile(path)
      } catch {
        continue
      }
      const result = rewriteDocLinks(content, { oldIndex, newIndex, moves })
      if (result.count === 0) continue
      await api.snapshotDocNow?.(path)
      await api.writeFile(path, result.content)
      rewritten.set(path, result.content)
      links += result.count
    }
    if (rewritten.size === 0) return { docs: 0, links: 0 }
    await get().rebuildIndexes() // 색인의 글도 새 글로(이어서 이름을 바꿀 때 링크 개수를 옛 글로 세지 않게)
    // 열려 있는 탭의 글도 방금 쓴 글로 바꾼다(안 그러면 그 탭이 나중에 저장되면서 옛 링크로 되돌려 버린다).
    set((s) => syncRewrittenDocs(s, rewritten, (text) => rewriteDocLinks(text, { oldIndex, newIndex, moves }).content))
    return { docs: rewritten.size, links }
  },

  async renameFile(filePath, newName, type, { updateLinks = false } = {}) {
    const api = getApi()
    const oldCategoryName = type === 'dir' ? categoryNameForPath(filePath) : null
    const oldProtagonistCategory = type === 'file' ? protagonistCategoryName(dirnameOf(filePath), basename(filePath)) : null
    const linkBefore = updateLinks ? { oldIndex: get().docIndex, tree: get().tree } : null
    const newPath = await api.renameFile(filePath, newName)
    // 이름을 바꾼 파일/폴더를 가리키던 탭이 있으면(지금 보고 있는 탭이든 배경 탭이든, 폴더면
    // 그 안에 중첩된 파일을 가리키던 탭까지) 경로를 같이 갱신 — 안 그러면 그 탭은 이제
    // 존재하지 않는 옛 경로를 계속 들고 있다가, 나중에 그 탭에서 저장할 때 엉뚱한(이미 사라진)
    // 경로에 파일을 새로 만들어버림. 이름이 바뀐 그 파일 자신을 가리키던 탭만 제목/표시
    // 이름도 같이 바뀜 — 중첩된 파일은 자기 파일명은 그대로고 경로 앞부분만 바뀐 것뿐이라서.
    set((state) => {
      const tabs = state.tabs.map((t) => {
        const rewritten = rewriteTabPath(t.openPath, filePath, newPath)
        if (rewritten === t.openPath) return t
        const isSelf = t.openPath === filePath
        return { ...t, id: `file:${rewritten}`, openPath: rewritten, ...(isSelf ? { title: stripLeadingNumber(newName), openName: newName } : {}) }
      })
      const rewrittenActive = rewriteTabPath(state.openPath, filePath, newPath)
      if (rewrittenActive === state.openPath) return { tabs }
      const isActiveSelf = state.openPath === filePath
      return { tabs, openPath: rewrittenActive, activeTabId: `file:${rewrittenActive}`, ...(isActiveSelf ? { openName: newName } : {}) }
    })
    await get().refreshTree()
    if (oldCategoryName) {
      const files = flattenFiles(findNodeByPath(get().tree, newPath)?.children ?? [])
      await retagDocs(files.map((file) => file.path), oldCategoryName, categoryNameForPath(newPath))
    }
    // '00 <주인공 이름>' 문서의 이름이 바뀌면(주인공 폴더 이름을 바꿔 따라온 경우 포함) 그 문서의 주인공 분류도 새 이름으로 바꾼다.
    if (oldProtagonistCategory) {
      await retagDocs([newPath], oldProtagonistCategory, protagonistCategoryName(dirnameOf(newPath), basename(newPath)))
    }
    // 작품 폴더 바로 밑 폴더의 이름을 바꾸면, 같은 작품 폴더 밑 '등장인물/00 <이전 이름>'
    // 문서가 있을 때 그 문서도 같이 따라가서 이름이 바뀜 — 그 문서가 정확히 그 폴더가 대표하는
    // 캐릭터 자리라는 의미. 폴더 이름이 "주인공"인지를 보는 대신 "짝이 되는 00 문서가 실제로
    // 있는지"로 판별해서, 처음 '주인공'에서 '유성호'로 바꾼 뒤 다시 '민준'으로 바꿔도 계속
    // 따라감(예전엔 폴더 이름이 정확히 '주인공'일 때만 동작해서 두 번째 변경부터 끊겼음).
    // 그런 문서가 없으면(지웠거나 이름을 직접 바꿔 뒀으면) 아무것도 하지 않음.
    if (type === 'dir') {
      const parentPath = dirnameOf(newPath)
      if (findWorkFolderContext(parentPath)?.relSubPath === '') {
        const parentNode = findNodeByPath(get().tree, parentPath)
        const linkFolder = parentNode?.children?.find((c) => c.type === 'dir' && stripLeadingNumber(c.name) === PROTAGONIST_LINK_SUBFOLDER)
        const oldDocName = `${PROTAGONIST_DOC_PREFIX}${stripLeadingNumber(basename(filePath))}`
        const doc = linkFolder?.children?.find((c) => c.type === 'file' && c.name === oldDocName)
        if (doc) {
          // 폴더 이름은 이미 바뀌었으므로, 문서가 못 따라가도(같은 이름의 문서가 있는 경우 등) 멈추지 않고 알린 뒤 나머지를 마친다.
          try {
            await get().renameFile(doc.path, `${PROTAGONIST_DOC_PREFIX}${stripLeadingNumber(newName)}`, 'file')
          } catch (err) {
            get().showNotice(`폴더 이름은 바꿨지만 "${doc.name}" 문서의 이름은 바꾸지 못했습니다. ${errorText(err)}`)
          }
        }
      }
    }
    await get().rebuildIndexes()
    if (linkBefore) return get().applyDocLinkUpdate(linkBefore.oldIndex, collectDocMoves(linkBefore.tree, filePath, newPath, type))
    return null
  },

  // 폴더/문서를 다른 위치로 옮김(우클릭 메뉴의 "다른 위치로 이동…") — 이름은 그대로 두고
  // 부모 폴더만 바뀐다는 점만 빼면 renameFile과 거의 같은 절차(탭 경로 갱신, 분류 태그
  // 캐스케이드)를 그대로 따름.
  async moveFile(filePath, destDirPath, type, { updateLinks = false } = {}) {
    const api = getApi()
    const oldCategoryName = type === 'dir' ? categoryNameForPath(filePath) : null
    const linkBefore = updateLinks ? { oldIndex: get().docIndex, tree: get().tree } : null
    const newPath = await api.moveFile(filePath, destDirPath)
    set((state) => {
      const tabs = state.tabs.map((t) => {
        const rewritten = rewriteTabPath(t.openPath, filePath, newPath)
        return rewritten === t.openPath ? t : { ...t, id: `file:${rewritten}`, openPath: rewritten }
      })
      const rewrittenActive = rewriteTabPath(state.openPath, filePath, newPath)
      if (rewrittenActive === state.openPath) return { tabs }
      return { tabs, openPath: rewrittenActive, activeTabId: `file:${rewrittenActive}` }
    })
    await get().refreshTree()
    if (oldCategoryName) {
      const files = flattenFiles(findNodeByPath(get().tree, newPath)?.children ?? [])
      await retagDocs(files.map((file) => file.path), oldCategoryName, categoryNameForPath(newPath))
    }
    await get().rebuildIndexes()
    if (linkBefore) return get().applyDocLinkUpdate(linkBefore.oldIndex, collectDocMoves(linkBefore.tree, filePath, newPath, type))
    return null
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

  // 인물 표 보기(뷰어에서 문서 대신 인물 표를 보여 줌). 규칙: lib/characterTable.js
  setCharacterTableOpen(open) {
    set({ characterTableOpen: !!open })
  },
}))

// 저장한 문서가 상용구면 그 상용구의 글만 바꾸고, 나머지 색인은 뒤에서 새로 만든다.
function onDocSaved(path, text) {
  applySnippetTexts(new Map([[path, text]]))
  reindexSoon()
}

// 저장 뒤 색인을 뒤에서 새로 만든다. 도는 중이면 끝난 뒤 한 번만 더 돈다(저장할 때마다 겹쳐 돌지 않게).
function reindexSoon() {
  indexAgain = true
  indexing ??= (async () => {
    while (indexAgain) {
      indexAgain = false
      try {
        await useAppStore.getState().rebuildIndexes()
      } catch (err) {
        console.error('색인 갱신 실패', err)
      }
    }
    indexing = null
  })()
}

// 문서의 글이 밖에서 바뀐 글로 바뀌면 줄 강조도 같은 글에 붙어 있도록 옮긴다.
function shiftMarksOf(path, before, after) {
  const { lineMarks } = useAppStore.getState()
  if (lineMarks[path]?.length) useAppStore.setState({ lineMarks: { ...lineMarks, [path]: shiftMarks(lineMarks[path], before, after) } })
}

saving = createDocSaving({ get: useAppStore.getState, set: useAppStore.setState, getApi, onSaved: onDocSaved, onReloaded: shiftMarksOf })

// 탭을 열고 닫거나 보는 탭을 바꿀 때마다(0.3초 모아서) 문서 탭 목록을 저장한다 — 다음에 켤 때 되살리려고(restoreOpenTabs).
let persistTabsTimer = null
useAppStore.subscribe((state, prev) => {
  if (state.tabs === prev.tabs && state.activeTabId === prev.activeTabId && state.workspacePath === prev.workspacePath) return
  if (persistTabsTimer) clearTimeout(persistTabsTimer)
  persistTabsTimer = setTimeout(() => {
    if (!tabsPersistReady) return
    try {
      const { tabs, activeTabId, workspacePath } = useAppStore.getState()
      const text = serializeOpenTabs({ tabs, activeTabId, workspacePath })
      if (text) localStorage.setItem(openTabsKey(workspacePath), text)
    } catch {
      /* localStorage unavailable; 다음 시작 때 탭이 복원되지 않을 뿐 */
    }
  }, 300)
})
