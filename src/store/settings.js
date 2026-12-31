// Copyright (c) dendr000. MIT License.
// 이 PC 의 화면 설정(테마, 글꼴, 줄 번호, 단어 추천), 단축키, 줄 강조, 메뉴 "설정" 값의 사본
import { getApi } from '../lib/api.js'
import { buildScopeWordIndex, withWholeTop } from '../lib/scopeWords.js'
import { toggleMark } from '../lib/lineMarks.js'
import { sanitizeFontFamily } from '../lib/monoFont.js'
import { normalizeDragCopy } from '../../shared/dragCopy.js'
import { normalizeMagnifierSize } from '../../shared/magnifier.js'
import { normalizeTypewriterZone } from '../../shared/typewriterZone.js'
import { SHORTCUT_ACTIONS, findConflict, parseShortcutOverrides, resolveShortcuts, validateCombo } from '../lib/shortcuts.js'

const THEME_STORAGE_KEY = 'wikidesk-theme'

// 메인이 알려 주는 설정({ sortFlip, typewriterZone })을 스토어 상태 모양으로 바로잡는다. 빠졌거나 이상한 값은 기본(꺼짐)이다.
function settingsPatch(settings) {
  return {
    sortFlip: settings?.sortFlip === true,
    typewriterZone: normalizeTypewriterZone(settings?.typewriterZone),
    headingHighlight: settings?.headingHighlight !== false, // 기본 켜짐 — 값이 없으면 켜짐
    footnoteColor: settings?.footnoteColor !== false, // 기본 켜짐 — 값이 없으면 켜짐
    countNewlines: settings?.countNewlines === true, // 기본 꺼짐 — 값이 없으면 꺼짐
    magnifierSize: normalizeMagnifierSize(settings?.magnifierSize), // 기본 보통 — 값이 없거나 이상하면 보통
    restoreTabs: settings?.restoreTabs !== false, // 기본 켜짐 — 값이 없으면 켜짐
    rightClickPaste: settings?.rightClickPaste !== false, // 기본 켜짐 — 값이 없으면 켜짐
    mouseUndo: settings?.mouseUndo !== false, // 기본 켜짐 — 값이 없으면 켜짐
    dragCopy: normalizeDragCopy(settings?.dragCopy), // 기본 읽기 화면만 — 값이 없거나 이상하면 읽기 화면만
  }
}

function applyTheme(theme) {
  const root = document.documentElement
  if (theme === 'system') {
    root.removeAttribute('data-theme')
  } else {
    root.setAttribute('data-theme', theme)
  }
}

function loadStoredTheme() {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) || 'system'
  } catch {
    return 'system'
  }
}

// 폴더 범위 영어 단어 추천(lib/scopeWords.js): 켜짐/꺼짐(기본 켜짐)과, "전체 문서에서 모으기"를 켠 최상위 폴더 이름
// 목록(기본 비어 있음 = 모든 폴더에서 두 번째 단계 폴더 안만). 이 PC 의 화면 설정이라 localStorage 에 둔다.
const SCOPE_WORD_SUGGEST_STORAGE_KEY = 'wikidesk-scope-word-suggest'

const SCOPE_WORD_WHOLE_TOPS_STORAGE_KEY = 'wikidesk-scope-word-whole-tops'

function loadScopeWordSuggestEnabled() {
  try {
    return localStorage.getItem(SCOPE_WORD_SUGGEST_STORAGE_KEY) !== 'false'
  } catch {
    return true
  }
}

function loadWholeScopeTopFolders() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SCOPE_WORD_WHOLE_TOPS_STORAGE_KEY) || '[]')
    return Array.isArray(parsed) ? parsed.filter((name) => typeof name === 'string') : []
  } catch {
    return []
  }
}

// 편집기 줄 번호 표시(기본 켜짐). 이 PC 의 화면 설정이라 localStorage 에 둔다.
// 단축키 설정: 사용자가 바꾼 키({ 기능 id: 조합 })만 JSON 으로 저장한다(기본 키는 lib/shortcuts.js). 규칙은 lib/shortcuts.js.
const SHORTCUTS_STORAGE_KEY = 'wikidesk-shortcuts'

function loadShortcutOverrides() {
  try {
    return parseShortcutOverrides(localStorage.getItem(SHORTCUTS_STORAGE_KEY))
  } catch {
    return {}
  }
}

function saveShortcutOverrides(overrides) {
  try {
    localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(overrides))
  } catch {
    /* localStorage unavailable; 재시작하면 기본 키로 돌아갈 뿐 */
  }
}

const EDITOR_LINE_NUMBERS_STORAGE_KEY = 'wikidesk-editor-line-numbers'

function loadEditorLineNumbers() {
  try {
    return localStorage.getItem(EDITOR_LINE_NUMBERS_STORAGE_KEY) !== 'false'
  } catch {
    return true
  }
}

// 편집기·코드블록 글꼴(고정폭). 빈 글자는 기본(D2Coding). 이 PC 의 화면 설정이라 localStorage 에 둔다. 규칙은 lib/monoFont.js.
const MONO_FONT_STORAGE_KEY = 'gyeoltarae-mono-font'

function loadMonoFont() {
  try {
    return sanitizeFontFamily(localStorage.getItem(MONO_FONT_STORAGE_KEY)) ?? ''
  } catch {
    return ''
  }
}

export function createSettings(set, get) {
  // 메뉴 "설정" 변경 알림의 구독 해제 함수(initSettings).
  let unsubscribeSettings = null

  return {
    theme: 'system', // 'system' | 'light' | 'dark'
    // 폴더 범위 영어 단어 추천. scopeWordIndex 는 rebuildIndexes 가 searchIndex 에서 만든다(추천이 꺼져 있으면 null).
    scopeWordSuggestEnabled: loadScopeWordSuggestEnabled(),
    wholeScopeTopFolders: loadWholeScopeTopFolders(),
    scopeWordIndex: null,
    // 편집기 줄 여백: 줄 번호 표시 여부(저장)와, 문서마다 점을 눌러 강조해 둔 줄 번호(0부터)의 목록 { [경로]: number[] }
    // — 강조 표시는 앱을 켜 둔 동안만 유지한다(파일에 저장하지 않음). 규칙은 lib/lineMarks.js.
    editorLineNumbers: loadEditorLineNumbers(),
    lineMarks: {},
    // 단축키: 바꾼 키(shortcutOverrides)와 기본 키를 합친 { 기능 id: 조합 }(shortcuts). 키 처리 코드는 shortcuts 를 보고 판단한다.
    shortcutOverrides: loadShortcutOverrides(),
    shortcuts: resolveShortcuts(loadShortcutOverrides()),
    monoFont: loadMonoFont(),
    // 정렬 단축키(Ctrl+`, Ctrl+Shift+`)를 이미 오름차순인 글에서 다시 누르면 내림차순으로 뒤집을지. 기본은 꺼짐(항상 오름차순).
    // 값은 메인의 config.json 에 있고(메뉴 "설정"), 여기에는 그 사본이 있다(initSettings).
    sortFlip: false,
    // 타자기 스크롤 구역: 0 = 끔(기본), 1~5 = 편집창을 세로로 5등분했을 때 글 쓰는 줄이 머물 구역(1 맨 위쪽 ~ 5 맨 아래쪽). 메인의 config.json 사본.
    typewriterZone: 0,
    // 편집 모드에서 제목 줄(=제목=)에 배경을 얹어 강조할지. 기본 켜짐. 메인의 config.json 사본(메뉴 "설정" > "제목 강조").
    headingHighlight: true,
    footnoteColor: true,
    restoreTabs: true, // 시작할 때 지난번 탭을 되살릴지(메뉴 설정). 실제 복원은 restoreOpenTabs 가 설정을 직접 읽는다
    // 드래그한 글자의 글자 수를 셀 때 줄바꿈도 1자로 셀지. 기본 꺼짐(줄바꿈을 세지 않는 기본 글자 수). 메인의 config.json 사본(메뉴 "설정" > "줄바꿈 포함 글자 수").
    countNewlines: false,
    // 돋보기(마우스 휠 클릭) 크기: small·normal·large·xlarge. 기본 보통. 메인의 config.json 사본(메뉴 "설정" > "돋보기 크기").
    magnifierSize: 'normal',
    // 글 입력칸 우클릭 붙여넣기, 마우스 옆 단추로 실행 취소(켜짐/꺼짐), 드래그 복사(off·viewer·all). 메인의 config.json 사본(메뉴 "설정").
    rightClickPaste: true,
    mouseUndo: true,
    dragCopy: 'viewer',

    initTheme() {
      const theme = loadStoredTheme()
      applyTheme(theme)
      set({ theme })
    },

    setTheme(theme) {
      applyTheme(theme)
      try {
        localStorage.setItem(THEME_STORAGE_KEY, theme)
      } catch {
        /* localStorage unavailable; theme just won't persist across restarts */
      }
      set({ theme })
    },

    // 메뉴 "설정"의 값을 메인에서 읽어 오고, 메뉴에서 바꿀 때마다 따라간다. 지금은 정렬 단축키의 "다시 누르면 뒤집기"(sortFlip)뿐이다.
    // 메인 API 가 없는 환경(브라우저 미리보기)이면 기본(꺼짐)으로 둔다. 다시 불러도 구독이 쌓이지 않게 이전 구독을 먼저 푼다.
    async initSettings() {
      const api = getApi()
      const settings = await api.getSettings?.()
      if (settings) set(settingsPatch(settings))
      unsubscribeSettings?.()
      unsubscribeSettings = api.onSettingsChanged?.((next) => set(settingsPatch(next))) ?? null
    },

    // 켤 때는 지금 색인에서 바로 단어 색인을 만들고, 끄면 비워서 저장할 때마다 드는 계산을 없앤다.
    setScopeWordSuggestEnabled(enabled) {
      try {
        localStorage.setItem(SCOPE_WORD_SUGGEST_STORAGE_KEY, String(enabled))
      } catch {
        /* localStorage unavailable; 재시작하면 켜짐으로 돌아갈 뿐 */
      }
      const { workspacePath, searchIndex } = get()
      set({
        scopeWordSuggestEnabled: enabled,
        scopeWordIndex: enabled && workspacePath ? buildScopeWordIndex(searchIndex, workspacePath) : null,
      })
    },

    // 최상위 폴더 하나의 "전체 문서에서 단어 모으기" 체크를 켜거나 끈다.
    setWholeScopeTopFolder(name, whole) {
      const next = withWholeTop(get().wholeScopeTopFolders, name, whole)
      try {
        localStorage.setItem(SCOPE_WORD_WHOLE_TOPS_STORAGE_KEY, JSON.stringify(next))
      } catch {
        /* localStorage unavailable; 재시작하면 모두 꺼짐으로 돌아갈 뿐 */
      }
      set({ wholeScopeTopFolders: next })
    },

    // 편집기·코드블록 글꼴을 정한다. 검증을 통과하지 못한 이름은 기본(빈 글자)으로 돌아간다. 실제 적용(--mono)은 App 이 한다.
    setMonoFont(name) {
      const clean = sanitizeFontFamily(name) ?? ''
      try {
        if (clean === '') localStorage.removeItem(MONO_FONT_STORAGE_KEY)
        else localStorage.setItem(MONO_FONT_STORAGE_KEY, clean)
      } catch {
        /* localStorage unavailable; 재시작하면 기본 글꼴로 돌아갈 뿐 */
      }
      set({ monoFont: clean })
    },

    setEditorLineNumbers(enabled) {
      try {
        localStorage.setItem(EDITOR_LINE_NUMBERS_STORAGE_KEY, String(enabled))
      } catch {
        /* localStorage unavailable; 재시작하면 켜짐으로 돌아갈 뿐 */
      }
      set({ editorLineNumbers: enabled })
    },

    // 지금 열린 문서의 line(0부터)번째 줄의 강조 표시를 켜거나 끈다.
    toggleLineMark(line) {
      const { openPath, lineMarks } = get()
      if (!openPath) return
      set({ lineMarks: { ...lineMarks, [openPath]: toggleMark(lineMarks[openPath] ?? [], line) } })
    },

    // 기능 id 의 단축키를 combo 로 바꾼다(빈 글이면 단축키를 없앤다). 돌려주는 값: { ok: true } 또는 { ok: false, reason } 또는 { ok: false, conflict: 다른 기능 id }.
    // 규칙(수식키·예약된 키)에 어긋나면 거절하고, 다른 기능이 같은 키를 쓰고 있으면 거절하면서 그 기능을 알려 준다. force 면 그 기능의 키를 없애고 바꾼다.
    setShortcut(id, combo, { force = false } = {}) {
      if (!SHORTCUT_ACTIONS.some((a) => a.id === id)) return { ok: false, reason: '알 수 없는 기능입니다' }
      const overrides = { ...get().shortcutOverrides }
      const current = get().shortcuts
      if (combo !== '') {
        const check = validateCombo(combo)
        if (!check.ok) return check
        const conflict = findConflict(current, id, combo)
        if (conflict) {
          if (!force) return { ok: false, conflict }
          overrides[conflict] = ''
        }
      }
      const action = SHORTCUT_ACTIONS.find((a) => a.id === id)
      if (combo === action.defaultKey) delete overrides[id]
      else overrides[id] = combo
      // 충돌로 해제한 기능이 원래 기본 키가 없어진 것이므로 빈 글로 남긴다(위). 저장은 바뀐 것만.
      saveShortcutOverrides(overrides)
      set({ shortcutOverrides: overrides, shortcuts: resolveShortcuts(overrides) })
      return { ok: true }
    },

    // 한 기능의 단축키를 기본 키로 되돌린다.
    resetShortcut(id) {
      const overrides = { ...get().shortcutOverrides }
      delete overrides[id]
      saveShortcutOverrides(overrides)
      set({ shortcutOverrides: overrides, shortcuts: resolveShortcuts(overrides) })
    },

    // 모든 단축키를 기본 키로 되돌린다.
    resetAllShortcuts() {
      saveShortcutOverrides({})
      set({ shortcutOverrides: {}, shortcuts: resolveShortcuts({}) })
    },
  }
}
