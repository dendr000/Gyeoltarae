// Copyright (c) dendr000. MIT License.
// 상용구: 켜고 끄는 설정, 쓰는 폴더, 관리 창, 등록·고치기·삭제
import { getApi } from '../lib/api.js'
import { ALL_FOLDER, diffDisabledFolders, nextFolderAfterClose, withFolderEnabled } from '../lib/snippetScope.js'
import { syncRewrittenDocs } from './docSaving.js'

// Galpi는 상용구 자동완성을 독립된 스위치 두 개로 나눠서 제공한다 — 그대로 이식.
// - isBpPreview("타이핑 중 실시간 추천 팝업 표시"): 등록된 단축어의 뒷부분을 치는 동안
//   커서 근처에 뜨는 후보 팝업 자체를 켜고 끔. 여기서는 snippetSuggestEnabled.
// - isBpAuto("스페이스바 자동 치환 발동"): 단축어를 끝까지 정확히 치고 스페이스를 누르면
//   팝업 없이 바로 치환되는 것을 켜고 끔(팝업이 꺼져 있어도 독립적으로 동작 가능). 여기서는
//   snippetSpaceExpandEnabled.
// 툴바의 "상용구 삽입"(전체 목록에서 수동으로 고르는 것)은 둘 다와 무관하게 항상 동작함.
const SNIPPET_SUGGEST_STORAGE_KEY = 'wikidesk-snippet-suggest'

const SNIPPET_SPACE_EXPAND_STORAGE_KEY = 'wikidesk-snippet-space-expand'

function loadSnippetSuggestEnabled() {
  try {
    return localStorage.getItem(SNIPPET_SUGGEST_STORAGE_KEY) !== 'false'
  } catch {
    return true
  }
}

function loadSnippetSpaceExpandEnabled() {
  try {
    return localStorage.getItem(SNIPPET_SPACE_EXPAND_STORAGE_KEY) !== 'false'
  } catch {
    return true
  }
}

// 상용구 활성 폴더(에디터가 쓰는 폴더 범위, 규칙은 lib/snippetScope.js)와 "모달을 닫으면 '전체'로
// 자동 복귀" 설정. 복귀 설정이 기본 켜짐이라 설정을 건드리지 않으면 활성 폴더는 모달이 열려 있는
// 동안에만 의미가 있고(그동안 에디터는 못 쓰니) 동작은 예전과 같음. 복귀를 끈 사람만 닫은 뒤에도
// 고른 폴더가 남아 에디터 범위를 좁히므로, 그 값은 재시작해도 유지되게 저장한다.
const SNIPPET_ACTIVE_FOLDER_STORAGE_KEY = 'wikidesk-snippet-active-folder'

const SNIPPET_RESET_FOLDER_STORAGE_KEY = 'wikidesk-snippet-reset-folder-on-close'

function loadActiveSnippetFolder() {
  try {
    return localStorage.getItem(SNIPPET_ACTIVE_FOLDER_STORAGE_KEY) || ALL_FOLDER
  } catch {
    return ALL_FOLDER
  }
}

function loadSnippetResetFolderOnClose() {
  try {
    return localStorage.getItem(SNIPPET_RESET_FOLDER_STORAGE_KEY) !== 'false'
  } catch {
    return true
  }
}

// 폴더별 "자동 추천에 쓰기" 체크(규칙은 lib/snippetScope.js). 체크를 푼 폴더 이름의 목록을 저장한다 —
// 비어 있으면 전부 사용(기본). 이 PC 의 화면 설정이라 활성 폴더처럼 localStorage 에 둔다.
const SNIPPET_DISABLED_FOLDERS_STORAGE_KEY = 'wikidesk-snippet-disabled-folders'

function loadDisabledSnippetFolders() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SNIPPET_DISABLED_FOLDERS_STORAGE_KEY) || '[]')
    return Array.isArray(parsed) ? parsed.filter((name) => typeof name === 'string') : []
  } catch {
    return []
  }
}

function persistDisabledSnippetFolders(folders) {
  const next = [...new Set(folders)]
  try {
    localStorage.setItem(SNIPPET_DISABLED_FOLDERS_STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* localStorage unavailable; 재시작하면 전부 사용으로 돌아갈 뿐 */
  }
  return next
}

// saveDoc(경로): 열린 문서면 저장한다(docSaving.js). readSnippetsWithProgress: snippetIndex.js
export function createSnippets(set, get, { saveDoc, readSnippetsWithProgress }) {
  // 상용구를 새로 등록하는 폴더가 읽지 않기로 한 폴더이면 다시 켠다 — 안 그러면 방금 만든 상용구가 목록에 안 나온다. 읽기는 뒤따르는 색인 다시 만들기가 한다.
  function enableSnippetFolderQuietly(folder) {
    const state = get()
    if (!state.disabledSnippetFolders.includes(folder)) return
    set({ disabledSnippetFolders: persistDisabledSnippetFolders(state.disabledSnippetFolders.filter((name) => name !== folder)) })
  }

  // 디스크에 이미 있는, 글이 든 상용구 { path, content }. 없거나 비어 있으면(덮어도 잃을 것이 없다) null. 탭에 열려 있으면 친 글부터 저장하고 본다.
  async function findFilledSnippet(workspacePath, category, title) {
    const api = getApi()
    const path = await api.findSnippet(workspacePath, category, title)
    if (!path) return null
    if (!(await saveDoc(path))) throw new Error(`열어 둔 "${title}" 상용구를 저장하지 못했습니다.`)
    const content = await api.readFile(path)
    return content.trim() ? { path, content } : null
  }

  return {
    // { ["카테고리/제목"]: { category, title, path, content } } — 상용구
    // (텍스트 자동완성). See rebuildIndexes and createSnippetWithContent/deleteSnippet.
    snippetIndex: {},
    // 상용구를 불러오는 중이면 { done, total }, 아니면 null. 상용구가 많을 때만 채워진다(lib/snippetLoad.js). 헤더의 "저장됨" 옆 진행 표시가 읽는다.
    snippetLoad: null,
    // 작업 폴더에 있는 상용구 폴더 전체의 [{ name, count }](가나다순) — 읽지 않기로 한 폴더도 포함한다. "폴더별 사용" 탭이 읽는다(rebuildIndexes 가 채운다).
    snippetFolders: [],
    // 상용구 자동완성 관련 스위치 둘 다 localStorage 저장(테마와 동일 패턴) — 워크스페이스와
    // 무관한 사용자 UI 설정이라 파일로 저장하지 않음.
    snippetSuggestEnabled: loadSnippetSuggestEnabled(),
    snippetSpaceExpandEnabled: loadSnippetSpaceExpandEnabled(),
    activeSnippetFolder: loadActiveSnippetFolder(),
    snippetResetFolderOnClose: loadSnippetResetFolderOnClose(),
    disabledSnippetFolders: loadDisabledSnippetFolders(),
    // 상용구 모달(SnippetModal)도 같은 이유로 여기 둠 — 사이드바 ⚙ 버튼과 에디터의 Alt+T 가 같은
    // 모달을 공유. snippetModalPrefillContent 는 Alt+T 를 누른 순간 선택돼 있던 글자로, 있으면
    // 새 상용구의 "본문" 칸에 미리 채워 줌(갈피의 "선택 영역을 템플릿으로 저장"과 같은 동작).
    snippetModalOpen: false,
    // 상용구 창을 열 때 처음 보여 줄 탭: 'snippets'(등록·목록) 또는 'folders'(폴더별 사용). 메뉴 "상용구 불러오기…"가 'folders' 로 연다.
    snippetModalInitialTab: 'snippets',
    snippetModalPrefillContent: '',

    setSnippetSuggestEnabled(enabled) {
      try {
        localStorage.setItem(SNIPPET_SUGGEST_STORAGE_KEY, String(enabled))
      } catch {
        /* localStorage unavailable; setting just won't persist across restarts */
      }
      set({ snippetSuggestEnabled: enabled })
    },

    // Alt+Shift+T / 툴바 마술봉 버튼 — 타이핑 중 추천 팝업만 뒤집음(스페이스바 자동 치환은 별개).
    toggleSnippetSuggest() {
      get().setSnippetSuggestEnabled(!get().snippetSuggestEnabled)
    },

    setSnippetSpaceExpandEnabled(enabled) {
      try {
        localStorage.setItem(SNIPPET_SPACE_EXPAND_STORAGE_KEY, String(enabled))
      } catch {
        /* localStorage unavailable; setting just won't persist across restarts */
      }
      set({ snippetSpaceExpandEnabled: enabled })
    },

    setActiveSnippetFolder(folder) {
      if (folder === get().activeSnippetFolder) return
      try {
        localStorage.setItem(SNIPPET_ACTIVE_FOLDER_STORAGE_KEY, folder)
      } catch {
        /* localStorage unavailable; 재시작하면 '전체'로 돌아갈 뿐 */
      }
      set({ activeSnippetFolder: folder })
    },

    // 체크를 푼 폴더 목록을 통째로 바꾼다("모두 선택", "모두 해제", "이것만" 이 쓴다).
    // 체크를 바꾸면 그에 맞춰 상용구를 바로 정리한다: 새로 끈 폴더는 색인에서 빼고, 새로 켠 폴더는 그 폴더만 읽어 온다(약속을 돌려준다).
    setDisabledSnippetFolders(folders) {
      const before = get().disabledSnippetFolders
      const next = persistDisabledSnippetFolders(folders)
      set({ disabledSnippetFolders: next })
      return get().applySnippetFolderChange(before, next)
    },

    async applySnippetFolderChange(before, after) {
      const { newlyDisabled, newlyEnabled } = diffDisabledFolders(before, after)
      if (newlyDisabled.length > 0) {
        const gone = new Set(newlyDisabled)
        const kept = {}
        for (const [key, entry] of Object.entries(get().snippetIndex)) if (!gone.has(entry.category)) kept[key] = entry
        set({ snippetIndex: kept })
      }
      if (newlyEnabled.length > 0) await get().loadSnippetFolders(newlyEnabled)
    },

    // 다시 켠 폴더(들)의 상용구만 읽어 색인에 더한다. 읽는 동안 다시 꺼진 폴더의 것은 더하지 않는다.
    async loadSnippetFolders(names) {
      const api = getApi()
      const { workspacePath } = get()
      if (!workspacePath || names.length === 0) return
      const wanted = new Set(names)
      const items = (await api.scanSnippets(workspacePath)).filter((item) => wanted.has(item.category))
      const orderTexts = (await api.readSnippetOrders?.(workspacePath)) ?? {}
      const loaded = await readSnippetsWithProgress(api, items, orderTexts)
      if (!loaded) return // 더 새로운 불러오기가 시작돼서 이 결과는 버린다
      const stillOff = new Set(get().disabledSnippetFolders)
      const additions = {}
      for (const [key, entry] of Object.entries(loaded)) if (!stillOff.has(entry.category)) additions[key] = entry
      set({ snippetIndex: { ...get().snippetIndex, ...additions } })
    },

    setSnippetFolderEnabled(folder, enabled) {
      return get().setDisabledSnippetFolders(withFolderEnabled(get().disabledSnippetFolders, folder, enabled))
    },

    setSnippetResetFolderOnClose(enabled) {
      try {
        localStorage.setItem(SNIPPET_RESET_FOLDER_STORAGE_KEY, String(enabled))
      } catch {
        /* localStorage unavailable; setting just won't persist across restarts */
      }
      set({ snippetResetFolderOnClose: enabled })
    },

    openSnippetModal(prefillContent = '', tab = 'snippets') {
      set({ snippetModalOpen: true, snippetModalPrefillContent: prefillContent, snippetModalInitialTab: tab === 'folders' ? 'folders' : 'snippets' })
    },

    // 닫을 때 "'전체'로 자동 복귀" 설정이 켜져 있으면 활성 폴더를 '전체'로 되돌림(저장값까지) — 사이드바
    // 버튼, 모달의 X/바깥 클릭, 에디터에서 열기 등 닫는 모든 경로가 이 액션을 지남.
    closeSnippetModal() {
      const { activeSnippetFolder, snippetResetFolderOnClose } = get()
      get().setActiveSnippetFolder(nextFolderAfterClose(activeSnippetFolder, snippetResetFolderOnClose))
      set({ snippetModalOpen: false, snippetModalPrefillContent: '' })
    },

    // Opens a snippet (상용구) for editing — always backed by a real file,
    // unlike 자료/틀's openDataEntry/openTemplate: there's no "[[상용구:...]]"
    // -style inline reference syntax that could populate a snippetIndex entry
    // by reference alone, so every entry here was already made through the
    // sidebar's own "+" button and has a real path.
    async openSnippet(category, title) {
      const api = getApi()
      const entry = get().snippetIndex[`${category}/${title}`]
      if (!entry?.path) return
      await get().flushActiveTabToDisk()
      const content = await api.readFile(entry.path)
      get().showInTab({
        openPath: entry.path,
        openName: entry.title,
        rawText: content,
        isDirty: false,
        saveStatus: 'idle',
        viewingCategory: null,
        viewingData: null,
        viewingTemplate: null,
      })
    },

    // 제목+본문을 한 번에 등록 — Galpi의 BoilerplateForm(단축어 입력칸 + 본문 textarea +
    // "추가" 버튼, 한 화면 안에서 같이 입력받고 끝남)과 동일한 흐름. SnippetModal에서 사용 —
    // "만들고 메인 에디터로 열어서 거기서 타이핑"하던 예전 2단계 방식(자료/틀과는 통일되지만
    // 상용구가 뭘 하는 기능인지 알기 어렵다는 피드백을 받음)은 폐기함. 본문이 길어 툴바 도움이
    // 필요하면 목록 각 줄의 "에디터에서 열기"로 openSnippet을 거쳐 메인 에디터에서 계속 쓸 수
    // 있음.
    // editing: 고치는 중인 상용구(snippetIndex 의 항목). 제목이나 폴더를 바꾸면 새 자리에 쓴 다음에 옛 것을 지운다.
    // 다른 상용구가 이미 있으면 덮어쓸지 묻는다. 저장했으면 true, 그만두었으면 false.
    async createSnippetWithContent(category, title, content, { editing = null } = {}) {
      const api = getApi()
      const { workspacePath } = get()
      if (!workspacePath) return false
      const safeCategory = category?.trim() || '공통'
      const existing = await findFilledSnippet(workspacePath, safeCategory, title)
      if (existing && existing.path !== editing?.path) {
        const overwrite = await get().requestConfirm({
          title: '같은 제목의 상용구가 있습니다',
          message: `"${safeCategory}" 폴더에 "${title}" 상용구가 이미 있습니다. 덮어쓸까요?\n\n지금 글: ${existing.content.trim().slice(0, 100)}`,
          confirmLabel: '덮어쓰기',
          danger: true,
          focusCancel: true,
        })
        if (!overwrite) return false
      }
      enableSnippetFolderQuietly(safeCategory)
      const filePath = await api.ensureSnippet(workspacePath, safeCategory, title)
      await api.writeFile(filePath, content)
      // 그 상용구가 탭에 열려 있으면 글을 맞춘다(안 그러면 그 탭이 저장되면서 옛 글로 되돌린다).
      set((s) => syncRewrittenDocs(s, new Map([[filePath, content]]), (text) => text))
      if (editing && editing.path !== filePath && (await get().removeFile(editing.path, editing.title))) get().closeTabsByPath(editing.path)
      await get().rebuildIndexes({ snippets: 'reload' })
      return true
    },

    // 상용구 일괄 등록 — Galpi의 useBoilerplateData.handleBpBulk를 그대로 포팅. 한 줄에
    // 하나씩, "제목::::본문"(4개의 콜론) 형식 또는 "키(값)" 형식(둘 중 한글이 아닌 쪽을
    // 자동으로 제목으로 인식 — 한글/한자 어느 순서로 붙여넣어도 됨) 둘 다 지원. 이미 같은
    // 카테고리/제목이 있으면 건너뜀(덮어쓰지 않음 — Galpi도 동일). 있는지는 화면의 목록이 아니라
    // 디스크로 본다(꺼 둔 폴더는 목록에 없다). { added, skipped } 개수를 돌려줌.
    async bulkCreateSnippets(category, rawText) {
      const api = getApi()
      const { workspacePath } = get()
      if (!workspacePath) return { added: 0, skipped: 0 }
      const safeCategory = category?.trim() || '공통'
      const lines = rawText.split('\n')
      let added = 0
      let skipped = 0
      for (const rawLine of lines) {
        const line = rawLine.trim()
        if (!line) continue
        let title = ''
        let content = ''
        const delimIdx = line.indexOf('::::')
        if (delimIdx !== -1) {
          title = line.slice(0, delimIdx).trim()
          content = line.slice(delimIdx + 4).trim()
        } else {
          const match = line.match(/^([^()]+)\(([^()]+)\)$/)
          if (match) {
            let k = match[1].trim()
            let v = match[2].trim()
            if (/[가-힣]/.test(v) && !/[가-힣]/.test(k)) [k, v] = [v, k]
            title = k
            content = `${k}(${v})`
          }
        }
        if (!title || !content) continue
        if (await findFilledSnippet(workspacePath, safeCategory, title)) {
          skipped += 1
          continue
        }
        const filePath = await api.ensureSnippet(workspacePath, safeCategory, title)
        await api.writeFile(filePath, content)
        added += 1
      }
      if (added > 0) {
        enableSnippetFolderQuietly(safeCategory)
        await get().rebuildIndexes({ snippets: 'reload' })
      }
      return { added, skipped }
    },

    // Deletes just the snippet's own file (no backlinks to worry about,
    // unlike deleteDataEntry/deleteTemplate — nothing else references a
    // snippet by name, it only ever gets pulled in by the editor's own
    // autocomplete at the moment of insertion).
    async deleteSnippet(category, title) {
      const entry = get().snippetIndex[`${category}/${title}`]
      if (!entry?.path) return false
      if (!(await get().removeFile(entry.path, title))) return false
      get().closeTabsByPath(entry.path)
      await get().rebuildIndexes({ snippets: 'reload' })
      return true
    },
  }
}
