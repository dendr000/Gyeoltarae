import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { PlaylistModal } from './PlaylistModal.jsx'
import { TableEditorModal } from './TableEditorModal.jsx'
import { GradientEditorModal } from './GradientEditorModal.jsx'
import { FindReplaceBar } from './FindReplaceBar.jsx'
import { useAppStore } from '../store/useAppStore.js'
import { getApi } from '../lib/api.js'
import { getEditorScroll, setEditorScroll } from '../lib/scrollMemory.js'
import { canTypewrite, typewriterScrollTop } from '../lib/typewriterScroll.js'
import { isAiChatDoc } from '../lib/asteriskPair.js'
import { FootnoteEditBox } from './FootnoteEditBox.jsx'
import { useHorizontalWheelScroll } from './useHorizontalWheelScroll.js'
import { insertBlockText } from './editor/insertText.js'
import { maybeAutoResolveLink } from './editor/linkAssist.js'
import { getContentTopOffset } from './editor/caretPosition.js'
import { renderHighlightLines } from './editor/highlightLines.jsx'
import { useGutter } from './editor/useGutter.js'
import { useFileSuggest } from './editor/useFileSuggest.js'
import { useSnippetSuggest } from './editor/useSnippetSuggest.js'
import { useFindBar } from './editor/useFindBar.js'
import { useFootnoteBox } from './editor/useFootnoteBox.js'
import { useInsertActions } from './editor/useInsertActions.js'
import { createKeyDown } from './editor/editorKeyDown.js'
import { EditorToolbar } from './editor/EditorToolbar.jsx'
import { toEditorOffset, toEditorText } from '../lib/editorText.js'
import { FileSuggestMenu, SnippetSuggestMenu } from './editor/SuggestMenus.jsx'

export function EditorPane({ text: rawText, onChange, disabled }) {
  // 아래에서는 모두 편집창과 자리가 같은 이 글을 쓴다. 원문을 그대로 쓰면 줄바꿈이 CRLF 인 문서에서 엉뚱한 자리를 고친다.
  const text = useMemo(() => toEditorText(rawText), [rawText])
  const textareaRef = useRef(null)
  const backdropRef = useRef(null)
  // 툴바 위에서 마우스 휠을 굴리면 좌우로 스크롤(스크롤바를 잡지 않아도 됨).
  const toolbarRef = useRef(null)
  useHorizontalWheelScroll(toolbarRef, !disabled)
  // 메뉴 "설정" > 정렬 단축키 "다시 누르면 뒤집기". 꺼져 있으면(기본) 정렬 단축키는 항상 오름차순이다.
  const sortFlip = useAppStore((s) => s.sortFlip)
  // 메뉴 "설정" > 타자기 스크롤: 0 = 끔(기본), 1~5 = 글 쓰는 줄이 머물 구역(편집창 세로 5등분, 1 맨 위쪽 ~ 5 맨 아래쪽).
  const typewriterZone = useAppStore((s) => s.typewriterZone)
  // 설정 메뉴 > 단축키…에서 바꾼 키(기능 id -> 조합). 줄 이동·복제·정렬 키 처리가 이것을 본다(lib/shortcuts.js).
  const shortcuts = useAppStore((s) => s.shortcuts)
  // 줄 왼쪽 여백(줄 번호·줄 강조 점)
  const {
    editorLineNumbers,
    setEditorLineNumbers,
    toggleLineMark,
    lineMarks,
    gutterHover,
    setGutterHover,
    gutterHit,
  } = useGutter({ textareaRef, backdropRef })
  // 메뉴 "설정" > "제목 강조": 꺼 두면 제목 줄(=제목=)에 배경을 얹지 않는다(기본 켜짐).
  const headingHighlight = useAppStore((s) => s.headingHighlight)
  const footnoteColor = useAppStore((s) => s.footnoteColor)
  const highlightLines = useMemo(
    () => renderHighlightLines(text, lineMarks, headingHighlight, footnoteColor),
    [text, lineMarks, headingHighlight, footnoteColor],
  )
  const saveOpenFile = useAppStore((s) => s.saveOpenFile)
  const docIndex = useAppStore((s) => s.docIndex)
  const imageIndex = useAppStore((s) => s.imageIndex)
  const dictMap = useAppStore((s) => s.dictMap)
  const openPath = useAppStore((s) => s.openPath)
  const workspacePath = useAppStore((s) => s.workspacePath)
  // 최상위 폴더 "AI챗" 안의 문서에서만 별표(*)를 치면 짝(**)을 맞춰 준다(규칙: lib/asteriskPair.js). asteriskFreshRef 는 방금 짝을 만든 자리(커서 위치)이다.
  const aiChatDoc = isAiChatDoc(openPath, workspacePath)
  const asteriskFreshRef = useRef(-1)
  const editorJumpOffset = useAppStore((s) => s.editorJumpOffset)
  const clearEditorJump = useAppStore((s) => s.clearEditorJump)
  const openDictModal = useAppStore((s) => s.openDictModal)
  const activeTabId = useAppStore((s) => s.activeTabId)

  // 각주 편집 상자가 열려 있으면 그 입력칸이 "지금 글을 고치는 곳"이다(상자는 FootnoteEditBox 가 등록). 상용구·링크 도우미가 본문과
  // 상자에서 같은 함수를 쓰도록, 고치는 입력칸(getArea)과 글 바꾸기(emitChange)를 한 곳에서 고른다.
  const assistRef = useRef(null)
  const getArea = () => assistRef.current?.area ?? textareaRef.current
  const emitChange = (value) => (assistRef.current ? assistRef.current.setValue(value) : onChange(value))

  // 기능마다 상태와 동작을 묶은 조각들(components/editor)
  const {
    fileSuggest,
    setFileSuggest,
    updateFileSuggest,
    selectFileSuggestItem,
  } = useFileSuggest({ getArea, emitChange, imageIndex })
  const {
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
  } = useSnippetSuggest({ textareaRef, assistRef, getArea, emitChange })
  const {
    findBar,
    setFindBar,
    openFindBar,
    closeFindBar,
    updateFindQuery,
    findNext,
    findPrev,
    replaceCurrentMatch,
    replaceAllMatches,
  } = useFindBar({ textareaRef, backdropRef, text, onChange })
  const {
    footnoteChip,
    setFootnoteChip,
    footnoteBox,
    setFootnoteBox,
    updateFootnoteChip,
    openFootnoteBox,
    applyFootnoteBox,
    cancelFootnoteBox,
  } = useFootnoteBox({ textareaRef, disabled, onChange })
  const {
    tableModal,
    setTableModal,
    gradientModal,
    setGradientModal,
    openTableEditor,
    confirmTableEditor,
    playlistModal,
    cancelPlaylist,
    openPlaylistEditor,
    confirmPlaylist,
    handleColorPicked,
    wrap,
    linePrefix,
    blockInsert,
    insertCategory,
    insertAlias,
    insertDataRef,
    insertTemplateCall,
    insertImageRef,
  } = useInsertActions({ textareaRef, text, onChange })

  useEffect(() => {
    snippetActionsRef.current = {
      표: openTableEditor,
      그라데이션: () => setGradientModal({ mode: 'text' }),
      이미지: insertImageRef,
      재생목록: openPlaylistEditor,
      자료: insertDataRef,
      틀: insertTemplateCall,
      분류: insertCategory,
      별칭: insertAlias,
    }
  })

  // Switching to a different document should never leave a stale suggestion
  // popup floating over the new one — but this must key on openPath, not
  // text, since text also changes on every ordinary keystroke (that's the
  // case updateFileSuggest/updateSnippetSuggest is supposed to keep it open for).
  useEffect(() => {
    setFileSuggest(null)
    setSnippetSuggest(null)
    setFindBar(null)
    setFootnoteChip(null)
    setFootnoteBox(null)
    snippetStopsRef.current = null
  }, [openPath])

  // 이미지 공간 우클릭 "문서에 넣기" — 클립보드를 거치지 않고 커서 자리에 단독 줄로 넣는다(스토어 editorInsertRequest). 받으면 바로 지워서 한 번만 넣는다.
  // 효과(렌더 직후) 안에서 바로 넣으면 리액트가 입력 칸의 값을 옛 글로 되돌려 버려서(글자를 넣은 직후 옛 값으로 다시 저장됨) 한 틱 미룬다.
  const editorInsertRequest = useAppStore((s) => s.editorInsertRequest)
  const clearEditorInsert = useAppStore((s) => s.clearEditorInsert)
  useEffect(() => {
    if (!editorInsertRequest) return undefined
    const request = editorInsertRequest
    const timer = setTimeout(() => {
      const textarea = textareaRef.current
      if (textarea && !disabled) insertBlockText(textarea, onChange, request.text)
      clearEditorInsert(request.id)
    }, 0)
    return () => clearTimeout(timer)
  }, [editorInsertRequest, disabled, onChange, clearEditorInsert])

  // 탭 전환 시 에디터 스크롤 위치 복원 — activeTabId가 바뀔 때만(타이핑으로 text가 바뀔
  // 때마다는 아님) 그 탭에서 마지막으로 기억해 둔 위치로 되돌림. 실제 저장은 아래
  // textarea의 onScroll에서 매 스크롤마다 scrollMemory.js에 직접 씀 — 리액트 상태를 거치지
  // 않아 리렌더를 안 일으킴(이유는 scrollMemory.js 자체 주석 참고).
  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    const restored = getEditorScroll(activeTabId)
    textarea.scrollTop = restored
    if (backdropRef.current) backdropRef.current.scrollTop = restored
  }, [activeTabId])

  // 제목 줄 강조 배경이 실제 글자와 다른 줄에 겹쳐 보이던 버그 — 뒤에 깔린 하이라이트
  // 배경판(backdropRef)과 실제 textarea는 서로 다른 DOM 요소라 scrollTop을 따로
  // 들고 있는데, 지금까지는 textarea의 onScroll 이벤트가 실제로 발생할 때만 둘을
  // 맞췄음. 그런데 글자를 입력해서 내용 길이가 바뀌면(특히 커서를 따라 textarea가
  // 자동으로 스크롤될 때) 배경판 쪽 scrollHeight가 그 순간 아직 새 내용 기준으로
  // 다 안 커져 있어서 scrollTop을 못 따라가고 멈춰버리는 경우가 있었음 — "스크롤을
  // 위로 올렸다가 내리면 정상으로 보인다"는 제보가 바로 이 증상(수동 스크롤이
  // onScroll을 다시 발생시켜 그제서야 맞춰짐). text가 바뀔 때마다(탭 전환 포함) 커밋
  // 직후(페인트 전)에 textarea의 "지금 실제" scrollTop을 배경판에 강제로 다시
  // 맞춰서, 이벤트를 놓치는 경우가 있어도 다음 렌더에서 바로 복구되게 함.
  useLayoutEffect(() => {
    const textarea = textareaRef.current
    const backdrop = backdropRef.current
    if (!textarea || !backdrop) return
    backdrop.scrollTop = textarea.scrollTop
    backdrop.scrollLeft = textarea.scrollLeft
  }, [text])

  // Freshly created 문서/틀/자료/분류 open with no content yet — auto-focus
  // the editor so typing works immediately instead of requiring a manual
  // click into it. This doubles as the fix for a Windows-only Electron bug
  // (see FileTree.jsx's beginRename comment): a plain click into the
  // textarea right after a prompt modal closes or a sidebar item opens a
  // new document can look focused (blinking caret) while the OS never
  // actually routes keyboard input to it. refocusMainWindow() resyncs that,
  // but — same reasoning as PromptModal.jsx's own effect — the textarea
  // must be re-focused explicitly once that IPC round-trip actually
  // resolves; relying on the window regaining focus alone isn't enough.
  // Scoped to only-when-empty so opening an existing document to read it
  // doesn't steal focus away from the viewer pane.
  useEffect(() => {
    if (disabled) return
    const textarea = textareaRef.current
    if (!textarea || textarea.value) return
    // Immediate attempt first (same idea as a plain `autoFocus` — cheap,
    // and correct as long as the window isn't currently desynced), then a
    // second one once refocusMainWindow's IPC round-trip actually resolves,
    // which is the one that matters when it is.
    textarea.focus()
    getApi()
      .refocusWindow?.()
      ?.then(() => textarea.focus())
  }, [openPath, disabled])

  // A heading's [편집] link in the viewer (see ViewerPane.jsx's
  // handleWikiContentClick and wikiParser.js's editableOffsets) sets this
  // via requestEditorJump — a one-shot "jump the editor here, then forget
  // it" the same way promptRequest/resolvePrompt already works in this
  // store, since the offset is only meaningful once. Used to approximate the
  // target scroll position from a plain newline count, which undercounts
  // badly once any paragraph above the target is long enough to visually
  // wrap onto more than one line (routine in prose-heavy documents) — every
  // wrapped row past the first was invisible to a newline count, so the jump
  // landed short by however many wrapped rows came before it. Reusing the
  // same caret-mirror technique the autocomplete popups already use
  // (getContentTopOffset) measures the real, wrap-aware pixel position
  // instead.
  useEffect(() => {
    if (editorJumpOffset == null) return
    const textarea = textareaRef.current
    if (!textarea) return
    const offset = Math.min(toEditorOffset(rawText, editorJumpOffset), textarea.value.length)
    const contentTop = getContentTopOffset(textarea, offset)
    textarea.scrollTop = Math.max(0, contentTop - textarea.clientHeight / 3)
    if (backdropRef.current) backdropRef.current.scrollTop = textarea.scrollTop
    textarea.focus()
    textarea.setSelectionRange(offset, offset)
    clearEditorJump()
  }, [editorJumpOffset, clearEditorJump, rawText])

  // 타자기 스크롤 — 커서 줄의 가운데가 편집창의 고른 구역(typewriterZone)에 오도록 편집창을 스크롤한다. 끔(0)이면 아무것도 하지 않는다.
  // 글을 쓸 때는 onChange 에서 바로(브라우저가 스크롤을 맞춘 직후, 그려지기 전에) 부르고, 커서를 옮기는 키는 다음 프레임에(키의 기본
  // 동작으로 커서가 옮겨진 뒤) 부른다. 마우스 클릭·휠 스크롤에는 반응하지 않는다. 계산 규칙은 lib/typewriterScroll.js.
  function recenterCaret() {
    if (!typewriterZone) return
    const textarea = textareaRef.current
    if (!textarea || textarea.disabled || !canTypewrite(textarea.value.length)) return
    // 선택을 늘리는 중이면 움직이는 쪽 끝(방향이 뒤쪽이면 시작, 아니면 끝)을 따라간다.
    const caret = textarea.selectionDirection === 'backward' ? textarea.selectionStart : textarea.selectionEnd
    const target = typewriterScrollTop({
      caretTop: getContentTopOffset(textarea, caret),
      lineHeight: parseFloat(window.getComputedStyle(textarea).lineHeight) || 20,
      clientHeight: textarea.clientHeight,
      scrollHeight: textarea.scrollHeight,
      zone: typewriterZone,
    })
    if (target === null || Math.abs(target - textarea.scrollTop) < 1) return
    textarea.scrollTop = target
    if (backdropRef.current) backdropRef.current.scrollTop = target
  }

  const handleKeyDown = createKeyDown({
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
  })

  // 각주 편집 상자가 본문과 같은 입력 도우미(상용구 팝업·괄호 자동 닫기·링크 보조 등)를 쓰게 하는 연결. 규칙은 모두 위의 본문 함수를 그대로 쓴다.
  const footnoteAssist = {
    register: (target) => {
      assistRef.current = target
      if (!target) {
        setFileSuggest(null)
        setSnippetSuggest(null)
      }
    },
    onKeyDown: (e) => handleKeyDown(e),
    onChange: (e, setValue) => {
      trackSnippetStops(e.target)
      const rewrote = maybeAutoResolveLink(e.target, docIndex, setValue)
      if (!rewrote) setValue(e.target.value)
      updateFileSuggest()
      updateSnippetSuggest()
    },
    onCursorMove: () => {
      updateFileSuggest()
      updateSnippetSuggest()
    },
    onBlur: () => {
      setFileSuggest(null)
      setSnippetSuggest(null)
    },
  }

  return (
    <div className="editor-pane">
      {!disabled && (
        <EditorToolbar
          toolbarRef={toolbarRef}
          wrap={wrap}
          linePrefix={linePrefix}
          blockInsert={blockInsert}
          handleColorPicked={handleColorPicked}
          setGradientModal={setGradientModal}
          openTableEditor={openTableEditor}
          insertCategory={insertCategory}
          insertAlias={insertAlias}
          insertDataRef={insertDataRef}
          insertTemplateCall={insertTemplateCall}
          insertImageRef={insertImageRef}
          openPlaylistEditor={openPlaylistEditor}
          openSnippetBrowser={openSnippetBrowser}
          openSnippetModalWithSelection={openSnippetModalWithSelection}
          snippetSuggestEnabled={snippetSuggestEnabled}
          toggleSnippetSuggest={toggleSnippetSuggest}
          editorLineNumbers={editorLineNumbers}
          setEditorLineNumbers={setEditorLineNumbers}
        />
      )}
      <div className={`editor-text-wrap${editorLineNumbers ? ' with-gutter' : ''}`}>
        <div ref={backdropRef} className="editor-highlight-backdrop" aria-hidden="true">
          {highlightLines}
        </div>
        <textarea
          ref={textareaRef}
          className={`editor-textarea${gutterHover ? ' in-gutter' : ''}`}
          value={text}
          disabled={disabled}
          placeholder={
            disabled
              ? ''
              : '=제목=\n\n나무위키 스타일 문법으로 작성하세요.\n\'\'\'굵게\'\'\', __밑줄__, ~~취소선~~, \'\'기울임\'\'\n[* 각주 내용]\n* 목록\n> 인용\n||=칸1=||=칸2=||\n||값1||값2||\n#태그1 #태그2\n\n위 툴바 버튼으로도 문법을 몰라도 서식을 넣을 수 있습니다.'
          }
          onChange={(e) => {
            trackSnippetStops(e.target)
            const rewrote = maybeAutoResolveLink(e.target, docIndex, onChange)
            if (!rewrote) onChange(e.target.value)
            updateFileSuggest()
            updateSnippetSuggest()
            updateFootnoteChip()
            recenterCaret()
          }}
          onKeyDown={handleKeyDown}
          onMouseMove={(e) => {
            const hit = gutterHit(e)
            setGutterHover((prev) => {
              if (!hit) return prev === null ? prev : null
              return prev && prev.line === hit.line && prev.top === hit.top && prev.on === hit.on ? prev : hit
            })
          }}
          onMouseLeave={() => setGutterHover(null)}
          onMouseDown={(e) => {
            // 줄 여백의 점을 누르면 그 줄 강조를 켜고 끈다(제목 줄은 항상 켜져 있어서 바뀌지 않는다). 글 커서는 옮기지 않는다.
            const hit = gutterHit(e)
            if (!hit) return
            e.preventDefault()
            if (e.button !== 0) return // 우클릭은 아무것도 하지 않는다(붙여넣기도 rightClickPaste.js 가 건너뛴다)
            if (!hit.heading) {
              toggleLineMark(hit.line)
              setGutterHover({ ...hit, on: !hit.on }) // 눌러서 켜졌으면 빈 점 대신 채워진 점이 보이게(마우스를 움직이기 전에도)
            }
          }}
          onClick={() => {
            updateFileSuggest()
            updateSnippetSuggest()
            updateFootnoteChip()
          }}
          onKeyUp={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
              updateFileSuggest()
              updateSnippetSuggest()
            }
            if (!e.altKey && !e.ctrlKey && !e.metaKey && e.key !== 'Escape') updateFootnoteChip()
          }}
          onBlur={() => {
            setFileSuggest(null)
            setSnippetSuggest(null)
            setFootnoteChip(null)
          }}
          onScroll={(e) => {
            setEditorScroll(activeTabId, e.target.scrollTop)
            setGutterHover(null)
            setFootnoteChip((prev) => (prev === null ? prev : null))
            if (backdropRef.current) backdropRef.current.scrollTop = e.target.scrollTop
          }}
          spellCheck={false}
        />
        {editorLineNumbers && gutterHover && !gutterHover.on && (
          <div className="editor-gutter-dot" style={{ top: gutterHover.top + 9 }} aria-hidden="true" />
        )}
      </div>
      {findBar && (
        <FindReplaceBar
          state={findBar}
          onQueryChange={updateFindQuery}
          onReplaceQueryChange={(replaceQuery) => setFindBar((prev) => prev && { ...prev, replaceQuery })}
          onNext={findNext}
          onPrev={findPrev}
          onReplaceOne={replaceCurrentMatch}
          onReplaceAll={replaceAllMatches}
          onClose={closeFindBar}
        />
      )}
      {fileSuggest && (
        <FileSuggestMenu fileSuggest={fileSuggest} imageIndex={imageIndex} selectFileSuggestItem={selectFileSuggestItem} />
      )}
      {footnoteChip && !footnoteBox && (
        <button
          type="button"
          className="footnote-edit-chip"
          style={{ top: footnoteChip.top, left: footnoteChip.left }}
          title="이 각주를 여러 줄 상자에서 고칩니다 (Alt+E)"
          onMouseDown={(e) => {
            e.preventDefault()
            openFootnoteBox()
          }}
        >
          각주 편집 <kbd>Alt+E</kbd>
        </button>
      )}
      {footnoteBox && (
        <FootnoteEditBox
          key={`${footnoteBox.fn.start}:${footnoteBox.fn.end}`}
          initialValue={footnoteBox.value}
          top={footnoteBox.top}
          left={footnoteBox.left}
          assist={footnoteAssist}
          onOpenDict={openDictModal}
          onOpenSnippetModal={openSnippetModal}
          onApply={applyFootnoteBox}
          onCancel={cancelFootnoteBox}
        />
      )}
      {snippetSuggest && (
        <SnippetSuggestMenu snippetSuggest={snippetSuggest} selectSnippetSuggestItem={selectSnippetSuggestItem} />
      )}
      {tableModal && (
        <TableEditorModal
          initialRows={tableModal.initialRows}
          initialHeaderRow={tableModal.initialHeaderRow}
          onCancel={() => setTableModal(null)}
          onConfirm={confirmTableEditor}
        />
      )}
      {playlistModal && <PlaylistModal initial={playlistModal} onCancel={cancelPlaylist} onConfirm={confirmPlaylist} />}
      {gradientModal && (
        <GradientEditorModal
          initialMode={gradientModal.mode}
          onCancel={() => setGradientModal(null)}
          onConfirm={(markup) => {
            blockInsert(markup)
            setGradientModal(null)
          }}
        />
      )}
    </div>
  )
}
