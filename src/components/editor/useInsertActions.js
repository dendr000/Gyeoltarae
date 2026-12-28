// Copyright (c) dendr000. MIT License.
// 도구 모음과 상용구 동작이 쓰는 삽입: 꾸미기, 표·그라데이션·재생목록 창, 분류·별칭·자료·틀·이미지.
import { useState } from 'react'
import { useAppStore } from '../../store/useAppStore.js'
import { replaceRange, wrapSelection } from '../../lib/textareaEdit.js'
import { insertLinePrefix, insertBlockText } from './insertText.js'
import { buildPlaylist, findPlaylistBlock } from '../../lib/playlistBlock.js'
import { findTableBlock } from './tableBlock.js'

export function useInsertActions({ textareaRef, text, onChange }) {
  const [tableModal, setTableModal] = useState(null)
  const [gradientModal, setGradientModal] = useState(null)
  const [playlistModal, setPlaylistModal] = useState(null) // 고치는 목록(findPlaylistBlock) 또는 새 목록이면 {}
  const requestPrompt = useAppStore((s) => s.requestPrompt)
  const importImage = useAppStore((s) => s.importImage)

  function openTableEditor() {
    const textarea = textareaRef.current
    if (!textarea) return
    const cursorPos = textarea.selectionStart
    const existing = findTableBlock(text, cursorPos)
    if (existing) {
      const headerRow = existing.rows[0]?.filter((c) => !c.mergedInto).every((c) => c.header) ?? false
      setTableModal({
        range: [existing.blockStart, existing.blockEnd],
        initialRows: existing.rows.map((row) =>
          row.map(({ text, bg, color, align, bold, colspan, rowspan, mergedInto, extraAttrs }) => ({
            text,
            bg,
            color,
            align,
            bold,
            colspan,
            rowspan,
            mergedInto,
            extraAttrs,
          })),
        ),
        initialHeaderRow: headerRow,
      })
    } else {
      setTableModal({ range: [cursorPos, cursorPos], initialRows: null, initialHeaderRow: true })
    }
  }

  function confirmTableEditor(markup) {
    const [start, end] = tableModal.range
    const textarea = textareaRef.current
    replaceRange(textarea, start, end, markup, onChange)
    setTableModal(null)
    requestAnimationFrame(() => {
      textarea.focus()
      const pos = start + markup.length
      textarea.setSelectionRange(pos, pos)
    })
  }

  // 커서가 재생목록 안이면 그 목록을 고치고, 아니면 새 목록을 커서 자리에 넣는다.
  function openPlaylistEditor() {
    const textarea = textareaRef.current
    // text 가 아니라 입력 칸의 글에서 찾는다: 줄바꿈이 CRLF 인 문서는 text 의 자리와 커서 자리가 어긋난다.
    if (textarea) setPlaylistModal(findPlaylistBlock(textarea.value, textarea.selectionStart) ?? {})
  }

  function cancelPlaylist() {
    setPlaylistModal(null)
    textareaRef.current?.focus()
  }

  function confirmPlaylist(playlist) {
    const { start, end } = playlistModal
    const markup = buildPlaylist(playlist)
    setPlaylistModal(null)
    if (start === undefined) return blockInsert(markup)
    const textarea = textareaRef.current
    replaceRange(textarea, start, end, markup, onChange)
    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(start + markup.length, start + markup.length)
    })
  }

  function handleColorPicked(hex) {
    wrapSelection(textareaRef.current, `{{{${hex} `, '}}}', onChange)
  }

  const wrap = (before, after = before) => wrapSelection(textareaRef.current, before, after, onChange)
  const linePrefix = (prefix) => insertLinePrefix(textareaRef.current, prefix, onChange)
  const blockInsert = (block) => insertBlockText(textareaRef.current, onChange, block)

  async function insertCategory() {
    const result = await requestPrompt({
      title: '분류 추가',
      fields: [{ key: 'name', label: '분류 이름', placeholder: '예: 포켓몬/세계관' }],
    })
    if (result?.name) blockInsert(`[[분류:${result.name}]]`)
  }

  async function insertAlias() {
    const result = await requestPrompt({
      title: '별칭 추가',
      fields: [
        {
          key: 'name',
          label: '별칭',
          placeholder: '예: 치고마 (검색만 이 문서로 연결 — 화면엔 안 보임)',
        },
      ],
    })
    if (result?.name) blockInsert(`[[별칭:${result.name}]]`)
  }

  async function insertDataRef() {
    const result = await requestPrompt({
      title: '자료 불러오기',
      fields: [
        { key: 'type', label: '유형', placeholder: '예: 기술, 특성' },
        { key: 'name', label: '이름', placeholder: '예: 번개펀치' },
      ],
    })
    if (result?.type && result?.name) blockInsert(`[[자료:${result.type}/${result.name}]]`)
  }

  async function insertTemplateCall() {
    const result = await requestPrompt({
      title: '틀 불러오기',
      fields: [
        { key: 'name', label: '틀 이름', placeholder: '예: 포켓몬정보상자' },
        { key: 'params', label: '매개변수 (선택) — 이름=값, 쉼표로 구분', placeholder: '예: 이름=피카츄, 타입=전기', required: false },
      ],
    })
    if (!result?.name) return
    const paramList = result.params
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
    const paramsMarkup = paramList.map((p) => `|${p}`).join('')
    blockInsert(`{{틀:${result.name}${paramsMarkup}}}`)
  }

  // Opens the native file picker (via the store, which delegates to
  // electron/main.js) and, once something's actually been imported, inserts
  // the reference right away — no separate naming step needed since the
  // picked file's own name becomes the registered image name.
  async function insertImageRef() {
    const name = await importImage()
    if (name) blockInsert(`[[파일:${name}]]`)
  }

  return {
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
  }
}
