// Copyright (c) dendr000. MIT License.
// 상용구: 추천 팝업, 스페이스·Alt+Enter 치환, 펼친 뒤 Tab 으로 건너뛸 자리.
import { useMemo, useRef, useState } from 'react'
import { useAppStore } from '../../store/useAppStore.js'
import { replaceRange } from '../../lib/textareaEdit.js'
import { selectActiveSnippets, selectEnabledSnippets } from '../../lib/snippetScope.js'
import { findSnippetQuery, findExactSnippetMatch } from '../../lib/snippetMatch.js'
import { folderGrammar, isSlashCommand, scopeSnippetsToContext, snippetContextAt } from '../../lib/snippetLanguage.js'
import { parseSnippetContent, shiftStops } from '../../lib/snippetExpansion.js'
import { isInLanguageCodeFenceAt } from '../../lib/codeFence.js'
import { wordCandidates } from '../../lib/scopeWords.js'
import { detectFileRefQuery } from './linkAssist.js'
import { getCaretCoordinates } from './caretPosition.js'

// 줄에서 커서 앞이 슬래시 명령을 치는 중인 모양인가 — 줄 맨 앞이나 공백 뒤의 `/` 로 시작해 공백 없이 이어진 글(`/접`).
const SLASH_TYPING_RE = /(?:^|\s)\/[^\s]*$/

// 상용구 자동완성(추천 팝업) — 규칙은 lib/snippetMatch.js. 선택 영역이 있으면 찾지 않는다.
function detectSnippetQuery(textarea, snippetEntries, options) {
  if (textarea.selectionStart !== textarea.selectionEnd) return null
  return findSnippetQuery(textarea.value, textarea.selectionStart, snippetEntries, options)
}

export function useSnippetSuggest({ textareaRef, assistRef, getArea, emitChange }) {
  const [snippetSuggest, setSnippetSuggest] = useState(null)
  const snippetIndex = useAppStore((s) => s.snippetIndex)
  const activeSnippetFolder = useAppStore((s) => s.activeSnippetFolder)
  // 자동 추천 팝업·스페이스바 치환·Alt+Enter 가 쓰는 상용구 — 활성 폴더 범위(기본 '전체'). 툴바
  // "상용구 삽입" 목록은 이 범위와 무관하게 전체를 쓰므로 snippetIndex 를 그대로 둔다.
  // 거기에 더해 모달의 "폴더별 사용"에서 체크를 푼 폴더의 상용구는 뺀다.
  const disabledSnippetFolders = useAppStore((s) => s.disabledSnippetFolders)
  const activeSnippets = useMemo(
    () => selectEnabledSnippets(selectActiveSnippets(Object.values(snippetIndex), activeSnippetFolder), disabledSnippetFolders),
    [snippetIndex, activeSnippetFolder, disabledSnippetFolders],
  )
  const snippetSuggestEnabled = useAppStore((s) => s.snippetSuggestEnabled)
  const snippetSpaceExpandEnabled = useAppStore((s) => s.snippetSpaceExpandEnabled)
  const openPath = useAppStore((s) => s.openPath)
  // 폴더 범위 영어 단어(lib/scopeWords.js) — 같은 범위(두 번째 단계 폴더, 설정에 따라 최상위 폴더 전체)의 다른 문서에서 쓴
  // 영어 단어를 상용구 추천 팝업 후보에 "단어" 항목으로 더한다. 추천 팝업에만 쓰고 스페이스바 치환·Alt+Enter 는 상용구만 쓴다.
  const scopeWordIndex = useAppStore((s) => s.scopeWordIndex)
  const wholeScopeTopFolders = useAppStore((s) => s.wholeScopeTopFolders)
  const workspacePath = useAppStore((s) => s.workspacePath)
  const suggestEntries = useMemo(() => {
    if (!scopeWordIndex || !openPath || !workspacePath) return activeSnippets
    // 언어 폴더(C++, Java ...)의 상용구는 그 언어의 코드블록에서만 쓰이므로(lib/snippetLanguage.js) 같은 이름의 영어 단어를
    // 막는 데 쓰지 않는다. 코드블록 안에서 둘이 겹치면 scopeSnippetsToContext 가 단어 쪽을 뺀다.
    const excludeLower = new Set(
      activeSnippets.filter((entry) => folderGrammar(entry.category) === null).map((entry) => entry.title.toLowerCase()),
    )
    const words = wordCandidates(scopeWordIndex, {
      currentPath: openPath,
      root: workspacePath,
      wholeTops: wholeScopeTopFolders,
      excludeLower,
    })
    return words.length === 0 ? activeSnippets : [...activeSnippets, ...words]
  }, [scopeWordIndex, openPath, workspacePath, wholeScopeTopFolders, activeSnippets])
  const openSnippetModal = useAppStore((s) => s.openSnippetModal)
  const toggleSnippetSuggest = useAppStore((s) => s.toggleSnippetSuggest)

  // 상용구를 펼친 뒤 Tab 으로 건너뛸 자리들({#} 의 두 번째부터, lib/snippetExpansion.js) — { stops: 글 안의 위치들, length: 마지막으로
  // 본 글 길이 }. 글이 바뀔 때마다 위치를 맞추고(trackSnippetStops), 다 쓰거나 문서를 바꾸면 비운다.
  const snippetStopsRef = useRef(null)
  // 상용구 본문 `{!이름}` 이 실행하는 동작들 — 매 렌더마다 최신 함수로 바꿔 둔다(동작은 펼친 글을 지운 뒤에 불러서 옛 렌더의 글을 보면 안 된다).
  const snippetActionsRef = useRef({})

  // Recomputes (or closes) the 상용구 autocomplete popup — same idea as
  // updateFileSuggest, but [[파일: context always wins when both would
  // otherwise apply (rare overlap, but unambiguous priority beats a
  // flickering choice between two popups).
  function updateSnippetSuggest() {
    const textarea = getArea()
    if (!textarea) return
    // "타이핑 중 추천 팝업"이 꺼져 있어도 언어가 적힌 코드블록(```MySQL 등) 안에서는 켠다 —
    // 코드를 쓸 때는 단축어(SELECT 같은)를 바로 불러 쓸 수 있게. 블록 밖으로 나오면 다시 설정을
    // 따른다(꺼져 있으면 꺼짐, 켜져 있으면 켜짐). 판단 규칙은 lib/codeFence.js.
    const inCodeBlock = isInLanguageCodeFenceAt(textarea.value, textarea.selectionStart)
    // 추천 팝업이 꺼져 있어도 슬래시 명령(`/접기`)을 치는 중에는 그 명령들만 보여 준다 — 명령은 `/` 를 쳐서 불러 쓰는 것이라 설정과 무관하게 떠야 한다.
    const lineStartIdx = textarea.value.lastIndexOf('\n', textarea.selectionStart - 1) + 1
    const typingSlashCommand = SLASH_TYPING_RE.test(textarea.value.slice(lineStartIdx, textarea.selectionStart))
    const slashOnly = !snippetSuggestEnabled && !inCodeBlock
    if (slashOnly && !typingSlashCommand) {
      setSnippetSuggest(null)
      return
    }
    if (detectFileRefQuery(textarea)) {
      setSnippetSuggest(null)
      return
    }
    // 코드블록 안에서는 단어 중간(NAME 의 끝 E)부터 시작하는 글자로는 후보를 찾지 않는다.
    // 글에서는 언어 폴더의 상용구를 빼고, 코드블록 안에서는 그 언어의 폴더만 쓴다(lib/snippetLanguage.js).
    const context = snippetContextAt(textarea.value, textarea.selectionStart)
    const scoped = scopeSnippetsToContext(suggestEntries, context)
    const ctx = detectSnippetQuery(textarea, slashOnly ? scoped.filter(isSlashCommand) : scoped, {
      wordStartOnly: inCodeBlock,
      grammar: context?.grammar ?? null,
    })
    if (!ctx) {
      setSnippetSuggest(null)
      return
    }
    const caret = getCaretCoordinates(textarea, ctx.end)
    setSnippetSuggest({
      start: ctx.start,
      end: ctx.end,
      items: ctx.matches.slice(0, 8),
      activeIndex: 0,
      top: caret.top + caret.height,
      left: caret.left,
      mode: 'filter',
    })
  }

  // 상용구 본문 안의 {#} 마커는 치환 후 커서가 서야 할 자리를 가리킨다 — 마커 자체는
  // 지우고, 마커가 없으면 그냥 삽입된 본문 끝에 커서를 둔다. 팝업에서 고를 때
  // (selectSnippetSuggestItem)와 스페이스바 자동 치환(handleKeyDown)이 둘 다 이 함수를
  // 공유— 전자는 snippetSuggest.start/end, 후자는 직접 계산한 범위를 넘겨줌.
  // 본문 해석은 lib/snippetExpansion.js: 첫 {#} 는 커서 자리, 나머지 {#} 는 Tab 으로 건너뛸 자리, `{!이름}` 은 동작 실행.
  function commitSnippetExpansion(entry, start, end) {
    const textarea = getArea()
    if (!textarea) return
    const parsed = parseSnippetContent(entry.content)
    // 동작 본문(`{!표}`): 친 글자(`/표`)만 지우고 그 동작을 연다. 모르는 이름이면 본문을 글자 그대로 넣는다.
    const action = parsed.action ? snippetActionsRef.current[parsed.action] : null
    // 동작 본문({!표} 등)은 본문 전용이라 각주 상자에서는 실행하지 않는다(친 글자는 그대로 둔다).
    if (action && assistRef.current) {
      setSnippetSuggest(null)
      return
    }
    if (action) {
      replaceRange(textarea, start, end, '', emitChange)
      setSnippetSuggest(null)
      snippetStopsRef.current = null
      // 지운 글이 화면 상태에 반영된 뒤에 동작을 부른다(표 편집기는 지금 글에서 커서 자리의 표를 찾는다).
      setTimeout(() => snippetActionsRef.current[parsed.action]?.(), 0)
      return
    }
    const { text: content, caret, stops } = parsed.action ? { text: entry.content, caret: null, stops: [] } : parsed
    replaceRange(textarea, start, end, content, emitChange)
    setSnippetSuggest(null)
    // 방금 넣은 글이 emitChange 에서 옛 자리들을 밀지 않도록 글을 넣은 뒤에 새 자리들을 기억한다.
    snippetStopsRef.current = stops.length > 0 ? { stops: stops.map((stop) => start + stop), length: textarea.value.length } : null
    requestAnimationFrame(() => {
      textarea.focus()
      const pos = start + (caret ?? content.length)
      textarea.setSelectionRange(pos, pos)
    })
  }

  // 글이 바뀔 때마다 남은 Tab 자리들의 위치를 맞춘다(emitChange 에서 부른다). 바뀐 자리는 커서에서 거꾸로 센다.
  function trackSnippetStops(textarea) {
    const tracked = snippetStopsRef.current
    if (!tracked) return
    const delta = textarea.value.length - tracked.length
    const editAt = delta > 0 ? textarea.selectionStart - delta : textarea.selectionStart
    tracked.stops = shiftStops(tracked.stops, editAt, delta)
    tracked.length = textarea.value.length
  }

  function selectSnippetSuggestItem(entry) {
    if (!snippetSuggest) return
    commitSnippetExpansion(entry, snippetSuggest.start, snippetSuggest.end)
  }

  // Galpi의 isBpAuto(스페이스바 자동 치환) 포팅 — 커서 앞 줄의 끝부분이 등록된 상용구
  // 제목과 "정확히"(대소문자 구분) 일치하는지 확인. 규칙은 lib/snippetMatch.js. 같은 길이로
  // 여러 개(카테고리만 다른 동일 제목)가 동시에 걸리면 하나로 정할 수 없으니 applySnippetMatch
  // 가 숫자 선택 팝업을 띄움 — 이미 있는 snippetSuggest 'browse' 모드 렌더링을 그대로 재사용.
  // auto: 스페이스바 자동 치환(호출 항목 `printf` -> `printf();` 는 빼고 찾는다). 코드블록 안에서는 이름 중간에서 시작하는
  // 일치(`blueprint` 의 `print`)도 뺀다 — 규칙은 lib/snippetMatch.js.
  function detectExactSnippetMatch(textarea, snippetEntries, { auto = false } = {}) {
    if (textarea.selectionStart !== textarea.selectionEnd) return null
    const context = snippetContextAt(textarea.value, textarea.selectionStart)
    return findExactSnippetMatch(textarea.value, textarea.selectionStart, scopeSnippetsToContext(snippetEntries, context), {
      auto,
      wordBoundary: context !== null,
    })
  }

  // detectExactSnippetMatch가 찾은 후보를 실제로 적용 — 하나면 바로 치환, 여럿이면(카테고리만
  // 다른 동일 제목) 숫자 선택 팝업. 스페이스바 자동 치환과 Alt+Enter 수동 치환이 공유.
  function applySnippetMatch(match) {
    const textarea = getArea()
    if (!textarea) return
    if (match.matches.length === 1) {
      commitSnippetExpansion(match.matches[0], match.start, match.end)
      return
    }
    const caret = getCaretCoordinates(textarea, match.end)
    setSnippetSuggest({
      start: match.start,
      end: match.end,
      items: match.matches,
      activeIndex: 0,
      top: caret.top + caret.height,
      left: caret.left,
      mode: 'browse',
    })
  }

  // Alt+T 와 툴바 "상용구 등록" 버튼이 같이 씀 — 지금 선택된 글자(없으면 빈 값)를 본문 칸에
  // 채운 채로 상용구 모달을 엶. textarea 는 포커스를 잃어도(툴바 버튼을 눌러도) 선택 영역을
  // 그대로 기억하므로 버튼으로 열어도 같은 값을 읽을 수 있음.
  function openSnippetModalWithSelection() {
    const textarea = getArea()
    if (!textarea) return
    const { selectionStart, selectionEnd } = textarea
    openSnippetModal(selectionStart !== selectionEnd ? textarea.value.slice(selectionStart, selectionEnd) : '')
  }

  // 툴바 "상용구 삽입" 버튼 — 필터링 없이 전체 상용구를 카테고리/제목 순으로 나열하고,
  // 앞 9개는 1~9 숫자키로도 바로 선택 가능(방향키+Enter/Tab도 그대로 동작).
  function openSnippetBrowser() {
    const textarea = textareaRef.current
    if (!textarea) return
    const items = Object.values(snippetIndex).sort(
      (a, b) => a.category.localeCompare(b.category, 'ko') || a.title.localeCompare(b.title, 'ko'),
    )
    if (items.length === 0) {
      useAppStore.getState().showNotice('등록된 상용구가 없습니다. 사이드바의 "상용구"에서 먼저 추가하세요.')
      return
    }
    textarea.focus()
    const pos = textarea.selectionStart
    const caret = getCaretCoordinates(textarea, pos)
    setSnippetSuggest({
      start: pos,
      end: textarea.selectionEnd,
      items,
      activeIndex: 0,
      top: caret.top + caret.height,
      left: caret.left,
      mode: 'browse',
    })
  }

  return {
    snippetSuggest,
    setSnippetSuggest,
    activeSnippets,
    snippetSuggestEnabled,
    snippetSpaceExpandEnabled,
    openSnippetModal,
    toggleSnippetSuggest,
    snippetStopsRef,
    snippetActionsRef,
    updateSnippetSuggest,
    trackSnippetStops,
    selectSnippetSuggestItem,
    detectExactSnippetMatch,
    applySnippetMatch,
    openSnippetModalWithSelection,
    openSnippetBrowser,
  }
}
