// Copyright (c) dendr000. MIT License.
// 문서 안 찾기·바꾸기.
import { useEffect, useState } from 'react'
import { replaceRange } from '../../lib/textareaEdit.js'
import { findAllMatches, isMatchCurrent, nearestMatchIndex, replaceAllEdit } from '../../lib/docFind.js'
import { getContentTopOffset } from './caretPosition.js'
import { backdropPoint } from './highlightLines.jsx'

export function useFindBar({ textareaRef, backdropRef, text, onChange }) {
  const [findBar, setFindBar] = useState(null)

  // 매치 하나를 선택 영역으로 만들고([편집] 점프와 같은 getContentTopOffset 기법으로) 그
  // 위치가 보이게 스크롤 — 텍스트가에어리어엔 "이 매치들 전부 하이라이트" 같은 기능이
  // 없어서(플레인 텍스트 요소라 오버레이 없이는 불가능), 브라우저 기본 선택 하이라이트로
  // 현재 매치 하나만 표시하는 식으로 단순화함(대부분의 찾기 기능이 실제로 이렇게 동작함).
  //
  // 편집기로 포커스를 옮기지 않는다 — 옮기면 찾기 칸에서 글을 칠 때 첫 글자에서 포커스가 편집기로 넘어가 다음 글자가 문서의 선택된
  // 글을 덮어쓰고, Enter(다음 찾기)를 거듭 누르면 문서에 줄바꿈이 들어갔다(2026-10-15 발견). 포커스가 없는 입력칸은 선택 색이
  // 그려지지 않으므로, 현재 찾은 글은 아래 effect(find-current)가 편집기 뒤쪽 표시층에 따로 칠한다.
  function selectFindMatch(index, matches) {
    const textarea = textareaRef.current
    const match = matches[index]
    if (!textarea || !match) return
    textarea.setSelectionRange(match.start, match.end)
    const contentTop = getContentTopOffset(textarea, match.start)
    textarea.scrollTop = Math.max(0, contentTop - textarea.clientHeight / 3)
  }

  // 아래 여섯 함수 전부 setFindBar에 "prev => {...실제 치환/포커스 이동...}" 형태의
  // 업데이터를 넘기지 않도록 주의해서 짬 — React 18 StrictMode는 개발 모드에서 상태
  // 업데이터 함수를 일부러 두 번 호출해 부작용(side effect)을 잡아내는데, replaceRange나
  // selectFindMatch 같은 실제 DOM 조작을 업데이터 안에 넣으면 그 두 번째 호출이 이미 한 번
  // 치환된 텍스트를 기준으로 또 치환을 시도해서 결과가 꼬임(실제로 "모두 바꾸기"가 이 문제로
  // 처음엔 동작하지 않았음). 그래서 여기서는 항상: 현재 findBar 상태를 읽어 부작용을 먼저
  // 다 실행한 뒤, setFindBar에는 순수한 객체(또는 그 결과만 반영하는 업데이터)만 넘김.
  function openFindBar(mode) {
    const textarea = textareaRef.current
    const selectedText =
      textarea && textarea.selectionStart !== textarea.selectionEnd
        ? textarea.value.slice(textarea.selectionStart, textarea.selectionEnd)
        : ''
    const query = selectedText || findBar?.query || ''
    const matches = textarea ? findAllMatches(textarea.value, query) : []
    const currentIndex = nearestMatchIndex(matches, textarea?.selectionStart ?? 0)
    if (currentIndex !== -1) selectFindMatch(currentIndex, matches)
    setFindBar({ mode, query, replaceQuery: findBar?.replaceQuery ?? '', matches, currentIndex })
    // 이미 열려 있는 상태에서 Ctrl+F/Ctrl+Shift+F를 다시 눌렀을 때도(포커스가 그 사이 다시
    // 텍스트에어리어로 돌아가 있을 수 있음) 검색어 입력칸으로 포커스를 되돌려줌.
    requestAnimationFrame(() => {
      document.querySelector('.find-bar-input')?.focus()
      document.querySelector('.find-bar-input')?.select()
    })
  }

  // 현재 찾은 글을 편집기 뒤쪽 표시층(배경판)에 칠한다 — 찾기 칸에 포커스가 있어도 어디가 찾은 글인지 보이게 하려는 것이다.
  // CSS 사용자 지정 강조(CSS.highlights)로 칠하고(스타일: styles/editor-toolbar.css 의 ::highlight(find-current)), 찾기 바를 닫거나 글이 바뀌어 그 자리가
  // 더 이상 찾은 글이 아니면 지운다. 규칙: lib/docFind.js 의 isMatchCurrent·offsetToLineColumn.
  useEffect(() => {
    const backdrop = backdropRef.current
    const match = findBar?.matches[findBar.currentIndex]
    if (!backdrop || !isMatchCurrent(text, match, findBar?.query) || typeof Highlight === 'undefined' || !CSS.highlights) return undefined
    const start = backdropPoint(backdrop, text, match.start)
    const end = backdropPoint(backdrop, text, match.end)
    if (!start || !end) return undefined
    const range = document.createRange()
    range.setStart(...start)
    range.setEnd(...end)
    CSS.highlights.set('find-current', new Highlight(range))
    return () => CSS.highlights.delete('find-current')
  }, [findBar, text])

  function closeFindBar() {
    setFindBar(null)
    textareaRef.current?.focus()
  }

  function updateFindQuery(query) {
    const textarea = textareaRef.current
    const matches = textarea ? findAllMatches(textarea.value, query) : []
    const currentIndex = nearestMatchIndex(matches, textarea?.selectionStart ?? 0)
    if (currentIndex !== -1) selectFindMatch(currentIndex, matches)
    setFindBar((prev) => prev && { ...prev, query, matches, currentIndex })
  }

  function findNext() {
    if (!findBar || findBar.matches.length === 0) return
    const currentIndex = (findBar.currentIndex + 1) % findBar.matches.length
    selectFindMatch(currentIndex, findBar.matches)
    setFindBar((prev) => prev && { ...prev, currentIndex })
  }

  function findPrev() {
    if (!findBar || findBar.matches.length === 0) return
    const currentIndex = (findBar.currentIndex - 1 + findBar.matches.length) % findBar.matches.length
    selectFindMatch(currentIndex, findBar.matches)
    setFindBar((prev) => prev && { ...prev, currentIndex })
  }

  // replaceRange 는 편집기에 포커스를 줘야 글을 바꿀 수 있어서(execCommand), 바꾼 뒤에 포커스를 원래 입력칸으로 돌려 놓는다 —
  // 그러지 않으면 바꿀 내용 칸에서 Enter 를 거듭 눌렀을 때 두 번째부터 문서에 줄바꿈이 들어간다.
  function restoreFocus(element) {
    if (element && element !== textareaRef.current && element.isConnected) element.focus()
  }

  function replaceCurrentMatch() {
    const textarea = textareaRef.current
    if (!textarea || !findBar || findBar.currentIndex === -1) return
    const previousFocus = document.activeElement
    const { start, end } = findBar.matches[findBar.currentIndex]
    replaceRange(textarea, start, end, findBar.replaceQuery, onChange)
    const matches = findAllMatches(textarea.value, findBar.query)
    const currentIndex = nearestMatchIndex(matches, start + findBar.replaceQuery.length)
    if (currentIndex !== -1) selectFindMatch(currentIndex, matches)
    setFindBar((prev) => prev && { ...prev, matches, currentIndex })
    restoreFocus(previousFocus)
  }

  function replaceAllMatches() {
    const textarea = textareaRef.current
    if (!textarea || !findBar || findBar.matches.length === 0) return
    // 모두 바꾸기는 한 번의 편집으로 한다(lib/docFind.js 의 replaceAllEdit) — 줄바꿈처럼 매치가 수천 개여도 느리지 않고, Ctrl+Z 한 번으로
    // 전부 되돌아온다. 예전에는 매치마다 따로 바꿔서 매치 수만큼 느리고 되돌리기도 그만큼 눌러야 했다.
    const previousFocus = document.activeElement
    const edit = replaceAllEdit(textarea.value, findBar.matches, findBar.replaceQuery)
    if (edit) replaceRange(textarea, edit.from, edit.to, edit.insert, onChange)
    setFindBar((prev) => prev && { ...prev, matches: [], currentIndex: -1 })
    restoreFocus(previousFocus)
  }

  return {
    findBar,
    setFindBar,
    openFindBar,
    closeFindBar,
    updateFindQuery,
    findNext,
    findPrev,
    replaceCurrentMatch,
    replaceAllMatches,
  }
}
