// Copyright (c) dendr000. MIT License.
// 편집창의 키 처리. 위에서부터 차례로 보고 먼저 맞는 것이 가져가므로 순서를 바꾸지 않는다. 각주 편집 상자도 같은 처리를 쓴다.
import { resolveCycleReplacement } from '../../lib/dictCycle.js'
import { AUTO_PAIRS, AUTO_PAIR_CLOSERS, replaceRange, wrapSelection } from '../../lib/textareaEdit.js'
import { matchSnippetShortcut } from '../../lib/snippetShortcuts.js'
import { enterAcceptsSuggestion } from '../../lib/snippetMatch.js'
import { nextStop } from '../../lib/snippetExpansion.js'
import { fenceAutoCloseEdit, isInCodeFenceAt, isInLanguageCodeFenceAt } from '../../lib/codeFence.js'
import { duplicateLinesEdit } from '../../lib/lineDuplicate.js'
import { isLineMoveKey, moveLinesEdit } from '../../lib/lineMove.js'
import { matchesShortcut } from '../../lib/shortcuts.js'
import { atomicDeleteRange, atomicStep } from '../../lib/atomicTokens.js'
import { isInYamlFenceAt, yamlBackspaceEdit, yamlEnterEdit, YAML_INDENT_UNIT } from '../../lib/yamlEdit.js'
import { toggleCommentEdit } from '../../lib/codeComment.js'
import { moveToLineEdge } from '../../lib/lineEdge.js'
import { indentLinesEdit } from '../../lib/lineIndent.js'
import { sortLinesEdit } from '../../lib/lineSort.js'
import { blockSortEdit } from '../../lib/blockSort.js'
import { isTypewriterNavKey } from '../../lib/typewriterScroll.js'
import { INDENT } from '../../lib/indentUnit.js'
import { listContinueEdit } from '../../lib/listContinue.js'
import { isNumpadEnterKey } from '../../lib/numpadEnter.js'
import { asteriskPairEdit } from '../../lib/asteriskPair.js'
import { isInsideWikiLink, maybeAutoResolveLink } from './linkAssist.js'

export function createKeyDown(context) {
  const {
    assistRef,
    typewriterZone,
    recenterCaret,
    fileSuggest,
    setFileSuggest,
    selectFileSuggestItem,
    updateFileSuggest,
    snippetSuggest,
    setSnippetSuggest,
    selectSnippetSuggestItem,
    updateSnippetSuggest,
    snippetSpaceExpandEnabled,
    detectExactSnippetMatch,
    activeSnippets,
    applySnippetMatch,
    toggleSnippetSuggest,
    openSnippetModalWithSelection,
    snippetStopsRef,
    openFootnoteBox,
    openFindBar,
    openDictModal,
    dictMap,
    docIndex,
    saveOpenFile,
    emitChange,
    shortcuts,
    sortFlip,
    aiChatDoc,
    asteriskFreshRef,
  } = context

  function handleKeyDown(e) {
    const textarea = e.currentTarget
    // 각주 편집 상자 안(assistRef)에서는 본문 전용인 것(타자기 위치, 각주 상자 열기, 찾기, 저장)을 건너뛴다.
    const inBox = assistRef.current !== null
    if (!inBox && typewriterZone && isTypewriterNavKey(e.key)) requestAnimationFrame(recenterCaret)
    if (fileSuggest) {
      if (e.key === 'ArrowDown' && !e.altKey) {
        e.preventDefault()
        setFileSuggest((s) => s && { ...s, activeIndex: Math.min(s.activeIndex + 1, s.items.length - 1) })
        return
      }
      if (e.key === 'ArrowUp' && !e.altKey) {
        e.preventDefault()
        setFileSuggest((s) => s && { ...s, activeIndex: Math.max(s.activeIndex - 1, 0) })
        return
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && fileSuggest.items.length > 0) {
        e.preventDefault()
        selectFileSuggestItem(fileSuggest.items[fileSuggest.activeIndex])
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setFileSuggest(null)
        return
      }
    }
    if (snippetSuggest) {
      if (e.key === 'ArrowDown' && !e.altKey) {
        e.preventDefault()
        // navigated: 방향키로 후보를 직접 골랐다는 표시 — 코드블록 안에서 Enter 가 확정할지 가르는 기준.
        setSnippetSuggest((s) => s && { ...s, navigated: true, activeIndex: Math.min(s.activeIndex + 1, s.items.length - 1) })
        return
      }
      if (e.key === 'ArrowUp' && !e.altKey) {
        e.preventDefault()
        setSnippetSuggest((s) => s && { ...s, navigated: true, activeIndex: Math.max(s.activeIndex - 1, 0) })
        return
      }
      if (snippetSuggest.mode === 'browse' && !e.ctrlKey && !e.metaKey && !e.altKey && /^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1
        if (idx < snippetSuggest.items.length) {
          e.preventDefault()
          selectSnippetSuggestItem(snippetSuggest.items[idx])
          return
        }
      }
      // 코드블록 안에서는 방향키로 고르기 전의 Enter 는 확정하지 않고 줄바꿈으로 둔다(팝업은 닫음).
      // Tab 은 어디서나 확정. 이유는 lib/snippetMatch.js 의 enterAcceptsSuggestion.
      const inCodeBlock = isInLanguageCodeFenceAt(textarea.value, textarea.selectionStart)
      if (e.key === 'Enter' && !enterAcceptsSuggestion({ inCodeBlock, navigated: !!snippetSuggest.navigated })) {
        setSnippetSuggest(null)
      } else if ((e.key === 'Enter' || e.key === 'Tab') && snippetSuggest.items.length > 0) {
        e.preventDefault()
        selectSnippetSuggestItem(snippetSuggest.items[snippetSuggest.activeIndex])
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setSnippetSuggest(null)
        return
      }
    }
    // 스페이스바 자동 치환(snippetSpaceExpandEnabled) — 팝업(snippetSuggestEnabled)과는
    // 독립적으로 켜고 끌 수 있음. 정확히 일치하는 후보가 하나면 그 자리에서 바로 치환하고,
    // 길이가 같은 후보가 여럿(카테고리만 다른 동일 제목)이면 숫자 선택 팝업을 띄움. 타이핑
    // 중 추천 팝업(filter 모드)이 이미 떠 있어도 막지 않음 — Galpi 원본도 스페이스를 누르면
    // 그 팝업은 닫고 나서 정확 일치 검사를 그대로 이어감(이 줄이 없으면 제목과 정확히
    // 일치하는 접두사 팝업이 항상 먼저 떠 있는 상태라 스페이스바 치환이 사실상 평생 발동을
    // 못 함 — 실제로 이 버그로 처음 구현했을 때 스페이스바 치환이 전혀 동작하지 않았음).
    if (snippetSpaceExpandEnabled && e.key === ' ' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
      if (snippetSuggest) setSnippetSuggest(null)
      const match = detectExactSnippetMatch(textarea, activeSnippets, { auto: true })
      if (match) {
        e.preventDefault()
        applySnippetMatch(match)
        return
      }
    }
    // Alt+Enter — Galpi의 isManual 수동 치환 포팅. snippetSpaceExpandEnabled 설정과
    // 무관하게 항상 동작함(툴바의 "상용구 삽입"과 같은 성격의 수동 트리거). 정확히 일치하는
    // 후보가 없으면 아무 표시 없이 그냥 평소 Alt+Enter처럼 줄바꿈이 들어감(Galpi 원본도
    // 이 경우 e.preventDefault()를 안 불러서 기본 동작이 그대로 진행됨 — 여기서도 동일).
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key === 'Enter') {
      if (snippetSuggest) setSnippetSuggest(null)
      const match = detectExactSnippetMatch(textarea, activeSnippets)
      if (match) {
        e.preventDefault()
        applySnippetMatch(match)
        return
      }
    }
    // Alt+T / Alt+Shift+T — 갈피와 같은 상용구 단축키(판별은 snippetShortcuts.js).
    //  Alt+T: 상용구 모달 열기. 선택된 텍스트가 있으면 새 상용구의 "본문" 칸에 미리 채움.
    //  Alt+Shift+T: 타이핑 중 추천 팝업 켜기/끄기(켜졌는지는 툴바 마술봉 버튼 색으로 보임).
    const snippetShortcut = matchSnippetShortcut(e)
    if (snippetShortcut) {
      e.preventDefault()
      if (snippetShortcut === 'toggle-suggest') {
        toggleSnippetSuggest()
        setSnippetSuggest(null)
      } else {
        openSnippetModalWithSelection()
      }
      return
    }
    // Alt+E — 커서가 있는 각주([* ...])를 여러 줄 편집 상자로 연다(각주 안이 아니면 아무것도 하지 않고 키를 그대로 둔다).
    if (!inBox && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.code === 'KeyE' || e.key.toLowerCase() === 'e') && !e.nativeEvent.isComposing) {
      if (openFootnoteBox()) {
        e.preventDefault()
        return
      }
    }
    // Alt+Shift+H — 한자(사전) 등록. 선택된 텍스트가 있으면 그걸 "원문" 칸에 미리 채운 채로
    // 사전 모달을 열어서, 선택 → 단축키 → 한자만 입력하고 저장으로 바로 등록할 수 있게 함.
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'h') {
      e.preventDefault()
      const { selectionStart, selectionEnd } = textarea
      const selected = selectionStart !== selectionEnd ? textarea.value.slice(selectionStart, selectionEnd) : ''
      openDictModal(selected)
      return
    }
    // Alt+H — 고유명사 사전 순환치환(다른 Alt+Shift+H 단축키와 안 겹치게 Shift 안 눌렸을
    // 때만). 매치가 없어도 이 앱 안에서 예약된 조합으로 취급해 항상 여기서 소비한다.
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key.toLowerCase() === 'h') {
      e.preventDefault()
      const pos = textarea.selectionStart
      if (pos !== textarea.selectionEnd) return
      const result = resolveCycleReplacement(textarea.value.slice(0, pos), dictMap)
      if (!result) return
      const start = pos - result.matchLength
      replaceRange(textarea, start, pos, result.replacement, emitChange)
      requestAnimationFrame(() => {
        textarea.focus()
        const newPos = start + result.replacement.length
        textarea.setSelectionRange(newPos, newPos)
      })
      return
    }
    // Ctrl+F 찾기 / Ctrl+Shift+F 찾아 바꾸기 — caps lock 등으로 e.key 대소문자가 꼬일 수
    // 있어 toLowerCase 비교 + shiftKey로 모드를 가름(대문자 F 자체에 기대지 않음).
    if (!inBox && (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      openFindBar(e.shiftKey ? 'replace' : 'find')
      return
    }
    // Ctrl+S/B/U — Caps Lock이 켜진 상태에서는 e.key가 's' 대신 'S'로 오는데(Caps Lock은
    // 글자 키에 한해 Shift와 똑같이 대소문자를 뒤집음) 예전엔 여기서 소문자만 비교하고
    // 있었음 — 그래서 "처음엔 되다가 쓰다 보면 갑자기 안 됨, 그러다 또 됨" 현상이 실제로
    // Caps Lock이 켜져 있던 동안엔 이 세 단축키가 전부 조용히 무시되고 있었던 것. Ctrl+F와
    // 똑같이 toLowerCase 비교로 통일.
    if (!inBox && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      // Docs already autosave 800ms after the last keystroke — Ctrl+S here
      // only needs to stop the browser's own "Save Page As" dialog and,
      // since the user reached for it anyway, save immediately instead of
      // making them wait out the debounce.
      e.preventDefault()
      saveOpenFile()
      return
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault()
      // 굵게 — 글을 선택했으면 감싼 뒤 커서는 닫는 ''' 바깥 오른쪽에 둔다. 선택이 없으면 '''|''' 가운데(글을 써야
      // 하므로). 닫는 ''' 앞에서 → 키를 누르면 ''' 를 한 번에 건너뛴다(아래 atomicStep).
      wrapSelection(textarea, "'''", "'''", emitChange, { caretAfter: true })
      return
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'u') {
      e.preventDefault()
      wrapSelection(textarea, '__', '__', emitChange)
      return
    }
    // Alt+←/→ — 줄 처음/끝으로 이동(Home/End 키가 없는 노트북용), Alt+Shift+←/→ 는 거기까지 선택.
    // 이 키는 창 "뒤로 가기" 로도 쓰일 수 있어서 항상 기본 동작을 막는다. 규칙은 lib/lineEdge.js.
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault()
      const r = moveToLineEdge(
        textarea.value,
        textarea.selectionStart,
        textarea.selectionEnd,
        textarea.selectionDirection,
        e.key === 'ArrowLeft' ? 'start' : 'end',
        e.shiftKey,
      )
      textarea.setSelectionRange(r.start, r.end, r.direction)
      updateFileSuggest()
      updateSnippetSuggest()
      return
    }
    // ```yml 코드블록 안: 줄 앞 공백 구간에서 Backspace 는 2칸씩 지운다(lib/yamlEdit.js).
    if (e.key === 'Backspace' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && !e.nativeEvent.isComposing) {
      const edit = yamlBackspaceEdit(textarea.value, textarea.selectionStart, textarea.selectionEnd)
      if (edit) {
        e.preventDefault()
        replaceRange(textarea, edit.from, edit.to, '', emitChange)
        return
      }
    }
    // ←/→, Shift+←/→, Backspace, Delete — 굵게 표시 ''' 와 줄 맨 앞 들여쓰기(공백 4칸)를 한 덩어리로 움직이고 지운다.
    // 한글 조합 중에는 건드리지 않는다. 마우스 클릭으로 ''' 사이에 커서를 놓는 것은 막을 수 없다. 규칙은 lib/atomicTokens.js.
    if (!e.ctrlKey && !e.altKey && !e.metaKey && !e.nativeEvent.isComposing) {
      const { value, selectionStart, selectionEnd, selectionDirection } = textarea
      const hasSelection = selectionStart !== selectionEnd
      const arrow = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
      const erase = e.shiftKey ? 0 : e.key === 'Backspace' ? -1 : e.key === 'Delete' ? 1 : 0
      if (arrow !== 0 && (e.shiftKey || !hasSelection)) {
        const backward = hasSelection && selectionDirection === 'backward'
        const focus = hasSelection && !backward ? selectionEnd : selectionStart
        const anchor = hasSelection && !backward ? selectionStart : hasSelection ? selectionEnd : selectionStart
        const target = atomicStep(value, focus, arrow, { tokens: !isInCodeFenceAt(value, focus) })
        if (target !== null) {
          e.preventDefault()
          if (e.shiftKey) {
            textarea.setSelectionRange(Math.min(anchor, target), Math.max(anchor, target), target < anchor ? 'backward' : 'forward')
          } else {
            textarea.setSelectionRange(target, target)
          }
          updateFileSuggest()
          updateSnippetSuggest()
          return
        }
      }
      if (erase !== 0 && !hasSelection) {
        const range = atomicDeleteRange(value, selectionStart, erase, { tokens: !isInCodeFenceAt(value, selectionStart) })
        if (range) {
          e.preventDefault()
          replaceRange(textarea, range.from, range.to, '', emitChange)
          return
        }
      }
    }
    // Ctrl+/ — 코드블록(```) 안에서 현재 줄(선택했으면 걸친 줄 전체)을 주석 처리하고, 이미 주석이면 푼다.
    // 주석 기호는 코드블록의 언어(```sql -> --, ```js -> //)를 따른다(규칙은 lib/codeComment.js). 슬래시는
    // 키보드 배열에 따라 e.key 가 다를 수 있어 물리 키(e.code)도 본다. 코드블록 밖이면 null 이라 지나간다.
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === '/' || e.code === 'Slash' || e.code === 'NumpadDivide')) {
      const direction = textarea.selectionDirection
      const edit = toggleCommentEdit(textarea.value, textarea.selectionStart, textarea.selectionEnd)
      if (edit) {
        e.preventDefault()
        replaceRange(textarea, edit.from, edit.to, edit.insert, emitChange)
        requestAnimationFrame(() => {
          textarea.focus()
          textarea.setSelectionRange(edit.selStart, edit.selEnd, direction)
        })
        return
      }
    }
    // Ctrl+` — 선택에 걸친 줄들을 이름순(가나다·ABC·숫자 크기순)으로 정렬하고, 이미 오름차순이면 내림차순으로 뒤집는다. 선택이
    // 없거나 한 줄뿐이거나 코드블록 여는·닫는 줄이 들어 있으면 sortLinesEdit 가 null 을 줘서 지나간다(규칙은 lib/lineSort.js).
    // 백틱은 키보드 배열에 따라 e.key 가 다를 수 있어 물리 키(e.code)도 본다.
    if (matchesShortcut(e.nativeEvent, shortcuts['line.sort'])) {
      const edit = sortLinesEdit(textarea.value, textarea.selectionStart, textarea.selectionEnd, { flip: sortFlip })
      e.preventDefault()
      if (edit) {
        replaceRange(textarea, edit.from, edit.to, edit.insert, emitChange)
        requestAnimationFrame(() => {
          textarea.focus()
          textarea.setSelectionRange(edit.selStart, edit.selEnd)
        })
      }
      return
    }
    // Ctrl+Shift+` — 선택에 걸친 줄들을 "묶음" 단위로 이름순 정렬한다(맨 윗줄 글자 기준, 딸린 줄은 함께 움직임). 묶음은 들여쓰기나
    // 목록 표시(*, 1.)·빈 줄로 나뉜다(규칙은 lib/blockSort.js). Shift 가 눌리면 US 배열에서 e.key 가 '~' 가 되므로 물리 키(e.code)도 본다.
    if (matchesShortcut(e.nativeEvent, shortcuts['line.blockSort'])) {
      const edit = blockSortEdit(textarea.value, textarea.selectionStart, textarea.selectionEnd, { flip: sortFlip })
      e.preventDefault()
      if (edit) {
        replaceRange(textarea, edit.from, edit.to, edit.insert, emitChange)
        requestAnimationFrame(() => {
          textarea.focus()
          textarea.setSelectionRange(edit.selStart, edit.selEnd)
        })
      }
      return
    }
    // Alt+↑/↓ — 현재 줄(선택했으면 선택에 걸친 줄 전체)을 위·아래 줄과 자리를 바꾼다(VS Code 의 줄 이동). 추천 팝업이 떠 있어도(팝업의 ↑/↓ 는 Alt 가 없을 때만 후보를 고른다) 줄을 옮기고, 팝업은 닫는다. 맨 윗줄·맨 아랫줄에서는 아무 일도 없다.
    // 규칙은 lib/lineMove.js. 한글 조합 중 여부는 nativeEvent 에 있다. 선택 방향(앞->뒤/뒤->앞)은 옮긴 뒤에도 유지한다.
    const lineMoveDirection = isLineMoveKey(e.nativeEvent, { up: shortcuts['line.moveUp'], down: shortcuts['line.moveDown'] })
    if (lineMoveDirection !== null) {
      e.preventDefault()
      setFileSuggest(null)
      setSnippetSuggest(null)
      const selectionDirection = textarea.selectionDirection
      const edit = moveLinesEdit(textarea.value, textarea.selectionStart, textarea.selectionEnd, lineMoveDirection)
      if (edit) {
        replaceRange(textarea, edit.from, edit.to, edit.insert, emitChange)
        requestAnimationFrame(() => {
          textarea.focus()
          textarea.setSelectionRange(edit.selStart, edit.selEnd, selectionDirection)
        })
      }
      return
    }
    // Ctrl+D — 현재 줄(선택했으면 선택에 걸친 줄 전체)을 아래에 복제한다. MySQL Workbench 의 줄 복제와 같고
    // 문서 어디서나 된다(처음에는 코드블록 안만 됐다). 한글 입력 상태에서는 e.key 가 자모일 수 있어 물리 키
    // (e.code)도 본다. 복제하면 코드블록(```) 구조가 깨지는 줄(여는 줄만, 닫는 줄만 등)이면 duplicateLinesEdit 이
    // null 을 줘서 아무것도 안 하고 지나간다.
    if (matchesShortcut(e.nativeEvent, shortcuts['line.duplicate'])) {
      const edit = duplicateLinesEdit(textarea.value, textarea.selectionStart, textarea.selectionEnd)
      if (edit) {
        e.preventDefault()
        replaceRange(textarea, edit.insertAt, edit.insertAt, edit.insertText, emitChange)
        requestAnimationFrame(() => {
          textarea.focus()
          textarea.setSelectionRange(edit.selStart, edit.selEnd)
        })
        return
      }
    }
    // Ctrl+Shift+Alt+- — 취소선. code로 체크(물리 키 기준) — Shift가 눌린 상태에서는
    // 키보드 배열에 따라 e.key가 '-'가 아니라 '_' 등으로 올 수 있어 code가 더 안전함.
    if (e.ctrlKey && e.shiftKey && e.altKey && (e.code === 'Minus' || e.code === 'NumpadSubtract')) {
      e.preventDefault()
      wrapSelection(textarea, '~~', '~~', emitChange)
      return
    }
    // Tab — 여러 줄을 선택했으면 걸친 줄 전체를 들여쓰고, Shift+Tab 은 내어쓴다(선택이 없어도 현재 줄).
    // 그 밖에는 커서 자리에 공백 4칸. 규칙은 lib/lineIndent.js.
    if (e.key === 'Tab') {
      e.preventDefault()
      // 상용구를 펼친 직후에는 Tab 이 남은 {#} 자리로 건너뛴다(예: /접기 → 제목 칸에서 Tab → 내용 칸). 갈 자리가 없으면 평소 Tab.
      if (!e.shiftKey && snippetStopsRef.current && textarea.selectionStart === textarea.selectionEnd) {
        const jump = nextStop(snippetStopsRef.current.stops, textarea.selectionStart)
        if (jump) {
          snippetStopsRef.current.stops = jump.rest
          textarea.setSelectionRange(jump.stop, jump.stop)
          return
        }
        snippetStopsRef.current = null
      }
      const direction = textarea.selectionDirection
      // ```yml / ```yaml 코드블록 안에서는 들여쓰기 한 칸이 공백 2칸이다(YAML 은 탭 문자를 쓸 수 없다). 규칙은 lib/yamlEdit.js.
      const inYaml = isInYamlFenceAt(textarea.value, textarea.selectionStart)
      const edit = indentLinesEdit(textarea.value, textarea.selectionStart, textarea.selectionEnd, e.shiftKey, inYaml ? YAML_INDENT_UNIT : undefined)
      if (edit) {
        if (edit.insert !== textarea.value.slice(edit.from, edit.to)) {
          replaceRange(textarea, edit.from, edit.to, edit.insert, emitChange)
        }
        requestAnimationFrame(() => {
          textarea.focus()
          textarea.setSelectionRange(edit.selStart, edit.selEnd, direction)
        })
        return
      }
      replaceRange(textarea, textarea.selectionStart, textarea.selectionEnd, inYaml ? ' '.repeat(YAML_INDENT_UNIT) : INDENT, emitChange)
      return
    }
    // 숫자패드 Enter: 그 자리에 [br](줄 안 줄바꿈)을 넣는다(lib/numpadEnter.js). 그냥 Enter·Shift+Enter 는 그대로다. 아래 위키 링크·목록 이어쓰기 처리가 숫자패드
    // Enter 도 Enter 로 받으므로 그보다 먼저 본다. 한글 조합 중에는 건드리지 않는다. 입력칸의 되돌리기가 이어지도록 replaceRange 로 넣는다.
    if (isNumpadEnterKey(e) && !e.nativeEvent.isComposing) {
      e.preventDefault()
      replaceRange(textarea, textarea.selectionStart, textarea.selectionEnd, '[br]', emitChange)
      return
    }
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey && isInsideWikiLink(textarea)) {
      // Enter while the cursor sits right before the ]] closing an open
      // [[문서명 — almost always true right after typing [[, since that
      // auto-pairs to [[|]] — jumps past the ]] and resolves the link
      // (same as if ]] had just been typed) instead of splitting the
      // still-open [[...]] across two lines, which would break it.
      e.preventDefault()
      const newPos = textarea.selectionStart + 2
      textarea.setSelectionRange(newPos, newPos)
      maybeAutoResolveLink(textarea, docIndex, emitChange)
      updateFileSuggest()
      updateSnippetSuggest()
      return
    }
    // `* 항목`·`1. 항목`·`> 인용` 줄에서 Enter — 아래 줄에 같은 표시(`* `, 다음 번호, `> `)를 이어 만들고, 표시만 있는 빈 줄에서 Enter 하면
    // 그 표시를 지워 목록·인용을 끝낸다. 표시 없이 들여쓴 줄은 같은 들여쓰기를 이어주고(코드블록 안에서는 이것만 한다), 들여쓰기만 있는
    // 줄에서 Enter 하면 들여쓰기가 지워진다. 한글 조합 중 Enter(글자 확정)는 건드리지 않는다. 규칙은 lib/listContinue.js.
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !e.nativeEvent.isComposing) {
      const edit = yamlEnterEdit(textarea.value, textarea.selectionStart, textarea.selectionEnd) ?? listContinueEdit(textarea.value, textarea.selectionStart, textarea.selectionEnd)
      if (edit) {
        e.preventDefault()
        replaceRange(textarea, edit.from, edit.to, edit.insert, emitChange)
        requestAnimationFrame(() => {
          textarea.focus()
          textarea.setSelectionRange(edit.caret, edit.caret)
        })
        return
      }
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      const { selectionStart, selectionEnd, value } = textarea
      // 줄에 ``` 가 완성되면(백틱 2개 뒤에 세 번째를 침) 아래 줄에 닫는 ``` 를 같이 넣고
      // 커서는 여는 ``` 바로 뒤에 둔다 — 언어 이름(```sql)을 이어 쓰고 Enter 하면 두 줄 사이로
      // 들어간다. 이미 열린 코드블록 안에서 치는 ``` 는 닫는 줄이라 건드리지 않는다(규칙은
      // lib/codeFence.js 의 fenceAutoCloseEdit).
      if (e.key === '`') {
        const edit = fenceAutoCloseEdit(value, selectionStart, selectionEnd)
        if (edit) {
          e.preventDefault()
          replaceRange(textarea, selectionStart, selectionEnd, edit.insert, emitChange)
          requestAnimationFrame(() => {
            textarea.focus()
            textarea.setSelectionRange(selectionStart + edit.caret, selectionStart + edit.caret)
          })
          return
        }
      }
      // 별표 짝 맞추기("AI챗" 폴더 문서만). 방금 짝을 만든 자리는 기억해 두었다가 바로 이어서 치는 별표(굵게)·공백(목록 표시)에만 쓴다.
      const asteriskFresh = asteriskFreshRef.current
      if (e.key !== 'Shift') asteriskFreshRef.current = -1
      if (aiChatDoc && (e.key === '*' || e.key === ' ')) {
        const edit = asteriskPairEdit(value, selectionStart, selectionEnd, e.key, asteriskFresh)
        if (edit) {
          e.preventDefault()
          if (edit.type === 'move') {
            textarea.setSelectionRange(edit.caret, edit.caret)
            return
          }
          replaceRange(textarea, edit.from, edit.to, edit.insert, emitChange)
          textarea.setSelectionRange(edit.selStart, edit.selEnd)
          if (edit.fresh) asteriskFreshRef.current = edit.selStart
          requestAnimationFrame(() => {
            textarea.focus()
            textarea.setSelectionRange(edit.selStart, edit.selEnd)
          })
          return
        }
      }
      if (AUTO_PAIR_CLOSERS.has(e.key) && selectionStart === selectionEnd && value[selectionStart] === e.key) {
        e.preventDefault()
        const newPos = selectionStart + 1
        textarea.setSelectionRange(newPos, newPos)
        // Stepping over an already-there closer (see the comment above
        // AUTO_PAIR_CLOSERS) only moves the cursor — no text actually
        // changes, so no input/emitChange event fires. That's exactly how a
        // real person types "]]" to close a [[문서명]] (the opener already
        // auto-inserted both closing brackets; typing "]" twice just walks
        // past them) — so without this, manually typing out the closing
        // brackets never triggered the auto-resolve rewrite, only pasting
        // a whole "[[...]]" at once did. Harmless no-op for any other
        // closer/context; it only ever matches right after "]]". Same
        // reasoning applies to the [[파일: suggestion popup below — closing
        // it here too, since stepping past ]] this way needs the same
        // explicit nudge emitChange would otherwise give it for free.
        maybeAutoResolveLink(textarea, docIndex, emitChange)
        updateFileSuggest()
        updateSnippetSuggest()
        return
      }
      if (Object.prototype.hasOwnProperty.call(AUTO_PAIRS, e.key)) {
        e.preventDefault()
        const closer = AUTO_PAIRS[e.key]
        if (selectionStart !== selectionEnd) {
          wrapSelection(textarea, e.key, closer, emitChange)
        } else {
          replaceRange(textarea, selectionStart, selectionEnd, `${e.key}${closer}`, emitChange)
          requestAnimationFrame(() => {
            textarea.focus()
            textarea.setSelectionRange(selectionStart + 1, selectionStart + 1)
          })
        }
      }
    }
  }

  return handleKeyDown
}
