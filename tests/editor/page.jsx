// Copyright (c) dendr000. MIT License.
// 편집창 시험용 화면. 진짜 EditorPane 과 진짜 스토어를 띄우고, 파일은 가짜(mockApi)를 쓴다. electronMain.mjs 가 이 화면에 키를 보낸다.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import '../../src/index.css'
import '../../src/App.css'
import { DragCopy } from '../../src/components/DragCopy.jsx'
import { EditorPane } from '../../src/components/EditorPane.jsx'
import { openRegion } from '../../src/lib/magnifierRegion.js'
import { installMouseUndo } from '../../src/lib/mouseUndo.js'
import { installRightClickPaste } from '../../src/lib/rightClickPaste.js'
import { hasPasteText } from '../../shared/clipboardPaste.js'
import { buildScopeWordIndex } from '../../src/lib/scopeWords.js'
import { useAppStore } from '../../src/store/useAppStore.js'

const ROOT = '/mock/workspace'
const CARET = '¦'
const SEL_START = '«'
const SEL_END = '»'

// 사전·이미지·상용구·문서 색인은 시험마다 같은 가짜 값으로 시작한다.
const snippet = (category, title, content) => [`${category}/${title}`, { category, title, content, path: `/snip/${category}/${title}.md` }]
const FIXTURE = {
  workspacePath: ROOT,
  dictMap: new Map([['용', ['龍', '勇']], ['東方', ['동방']], ['동방', ['東方']]]),
  imageIndex: Object.fromEntries(['가로등', '나무', '나무그늘'].map((name) => [name, { name, ext: '.png', path: `/img/${name}.png`, dataUrl: 'data:,' }])),
  docIndex: {
    치고마: [{ path: `${ROOT}/0891 치고마.md`, name: '0891 치고마' }],
    우라별칭: [{ path: `${ROOT}/0892 우라오스.md`, name: '0892 우라오스' }],
    같은이름: [{ path: `${ROOT}/같은이름.md`, name: '같은이름' }],
    둘: [{ path: `${ROOT}/가/둘.md`, name: '1 둘' }, { path: `${ROOT}/나/둘.md`, name: '2 둘' }],
  },
  snippetIndex: Object.fromEntries([
    snippet('인사', 'hello', '안녕하세요'),
    snippet('인사', 'help', '도와주세요 {#} 부탁합니다'),
    snippet('명령', '/칸', '[{#}|{#}|{#}]'),
    snippet('명령', '/표', '{!표}'),
    snippet('명령', '/그라', '{!그라데이션}'),
    snippet('명령', '/분류', '{!분류}'),
    snippet('명령', '/모름', '{!모르는것}'),
    snippet('갑', 'same', '갑의 글'),
    snippet('을', 'same', '을의 글'),
    snippet('C', 'printf', 'printf();'),
    snippet('SQL', 'sel', 'SELECT {#} FROM {#}'),
  ]),
  scopeWordIndex: null,
  snippetSuggestEnabled: true,
  snippetSpaceExpandEnabled: true,
  editorLineNumbers: true,
  headingHighlight: true,
  footnoteColor: true,
  typewriterZone: 0,
  sortFlip: false,
}

const initial = useAppStore.getState()
let calls = []
let answers = []
let count = 0
let region = null // { rect, view } 영역 확대창
let clip = '' // 가짜 클립보드. 진짜 클립보드(쓰는 사람이 복사해 둔 것)는 읽지도 바꾸지도 않는다.

Object.defineProperty(navigator, 'clipboard', { value: { readText: async () => clip, writeText: async (text) => { clip = text } } })
// 진짜 앱에서는 메인 프로세스(clipboard:paste)가 하는 일
const fakePaste = async (singleLine) => {
  if (hasPasteText(clip, singleLine)) document.execCommand('insertText', false, clip)
}
installRightClickPaste(document, () => (useAppStore.getState().rightClickPaste ? fakePaste : null))
installMouseUndo(document, () => useAppStore.getState().mouseUndo)
const execCommand = document.execCommand.bind(document)
document.execCommand = (command, ...rest) => {
  if (command !== 'copy') return execCommand(command, ...rest)
  const el = document.activeElement
  clip = el?.tagName === 'TEXTAREA' ? el.value.slice(el.selectionStart, el.selectionEnd) : getSelection().toString()
  return true
}
const root = createRoot(document.getElementById('root'))

// App.jsx 가 편집창을 쓰는 모양과 같다.
function Page() {
  const rawText = useAppStore((s) => s.rawText)
  const openPath = useAppStore((s) => s.openPath)
  const updateText = useAppStore((s) => s.updateText)
  return (
    <div className="app-content" style={{ width: 900, height: 600, display: 'flex' }}>
      <EditorPane text={rawText} onChange={updateText} disabled={!openPath} />
      {/* 읽기 화면 흉내(드래그 복사 시험). 편집창 오른쪽 아래에 띄운다. */}
      <div className="viewer-scroll" style={{ position: 'fixed', left: 0, top: 620, width: 400, height: 60, font: '16px/24px monospace' }}>
        <div>alpha beta</div>
        <button type="button">누름</button>
      </div>
      <DragCopy />
    </div>
  )
}

const area = () => document.querySelector('.editor-textarea')
const box = () => document.querySelector('.footnote-edit-input')

// 글에 커서(¦)나 선택(«…») 표시를 넣고 뺀다.
function parseMarked(marked) {
  const caret = marked.indexOf(CARET)
  if (caret !== -1) return { text: marked.replace(CARET, ''), start: caret, end: caret }
  const start = marked.indexOf(SEL_START)
  const end = marked.indexOf(SEL_END)
  if (start === -1) return { text: marked, start: marked.length, end: marked.length }
  return { text: marked.replace(SEL_START, '').replace(SEL_END, ''), start, end: end - 1 }
}

function mark(el) {
  const { value, selectionStart: a, selectionEnd: b } = el
  return a === b ? `${value.slice(0, a)}${CARET}${value.slice(a)}` : `${value.slice(0, a)}${SEL_START}${value.slice(a, b)}${SEL_END}${value.slice(b)}`
}

// 긴 글은 커서가 있는 줄과 전체 줄 수만 남긴다.
function brief(marked) {
  if (marked.length <= 300) return marked
  const lines = marked.split('\n')
  return `(모두 ${lines.length}줄) ${lines.filter((line) => /[¦«»]/.test(line)).join('\n')}`
}

function focusName() {
  const el = document.activeElement
  if (el === area()) return '본문'
  if (el === box()) return '각주 상자'
  if (el?.classList.contains('find-bar-input')) return el.placeholder.startsWith('바꿀') ? '바꿀 내용 칸' : '찾기 칸'
  return el && el !== document.body ? (el.className || el.tagName) : '없음'
}

function popup() {
  const menu = document.querySelector('.file-suggest-menu')
  if (!menu) return undefined
  const items = [...menu.querySelectorAll('.file-suggest-item')]
  return {
    종류: menu.classList.contains('snippet-suggest-menu') ? '상용구' : '이미지',
    후보: items.map((el) => (el.classList.contains('active') ? '> ' : '') + [...el.querySelectorAll('span')].map((s) => s.textContent).join(' ')),
    위치: Math.round(parseFloat(menu.style.top)),
  }
}

window.editorTest = {
  setup({ start, folder = '문서', state = {}, answers: prepared = [], docs = null, disabled = false, clipboard = '' }) {
    count += 1
    calls = []
    clip = clipboard
    region?.view.close()
    region = null
    answers = [...prepared]
    const { text, start: from, end } = parseMarked(start)
    const record = (name, result) => (...args) => {
      calls.push([name, ...args])
      return result?.()
    }
    flushSync(() => root.render(null))
    useAppStore.setState(
      {
        ...initial,
        ...FIXTURE,
        ...(docs && { scopeWordIndex: buildScopeWordIndex(Object.fromEntries(Object.entries(docs).map(([p, content]) => [`${ROOT}/${p}`, { content }])), ROOT) }),
        ...state,
        openPath: disabled ? null : `${ROOT}/${folder}/시험${count}.md`,
        activeTabId: `시험${count}`,
        rawText: text,
        rebuildIndexes: async () => {},
        saveOpenFile: record('저장'),
        openDictModal: record('사전 창'),
        openSnippetModal: record('상용구 창'),
        showNotice: record('알림'),
        importImage: record('이미지 고르기', async () => answers.shift() ?? null),
        requestPrompt: async (config) => {
          calls.push(['입력 창', config.title])
          return answers.shift() ?? null
        },
      },
      true,
    )
    flushSync(() => root.render(<StrictMode><Page key={count} /></StrictMode>))
    if (!disabled) {
      area().focus()
      area().setSelectionRange(from, end)
    }
  },
  state: () => useAppStore,
  setClip(text) {
    clip = text
  },
  cellPoint([r, c]) {
    const box = document.querySelector(`[data-cell="${r}:${c}"] input`).getBoundingClientRect()
    return [box.left + box.width / 2, box.top + box.height / 2]
  },
  openRegion(rect) {
    region = { rect, view: openRegion({ rect }) }
  },
  // 원래 화면의 점이 확대창 안에서 보이는 자리
  regionPoint([x, y]) {
    const { rect, view } = region
    const panel = view.host.getBoundingClientRect()
    return [panel.left + ((x - rect.x) / rect.width) * panel.width, panel.top + ((y - rect.y) / rect.height) * panel.height]
  },
  // 눈에 보이는 결과. 비어 있는 것은 빼서 기록을 짧게 한다.
  result(extra = []) {
    const el = area()
    const s = useAppStore.getState()
    const find = document.querySelector('.find-bar')
    const out = { 글: brief(mark(el)) }
    if (el.selectionStart !== el.selectionEnd && el.selectionDirection === 'backward') out.거꾸로선택 = true
    if (s.rawText !== el.value) out.앱상태의글 = s.rawText
    const focus = focusName()
    if (focus !== '본문') out.포커스 = focus
    if (popup()) out.팝업 = popup()
    if (find) out.찾기 = { 칸: [...find.querySelectorAll('textarea')].map((t) => t.value), 개수: find.querySelector('.find-bar-count').textContent }
    if (document.querySelector('.footnote-edit-chip')) out.각주단추 = true
    if (box()) out.각주상자 = mark(box())
    if (document.querySelector('.modal-panel')) out.창 = document.querySelector('.modal-header')?.textContent
    if (calls.length) out.부른것 = calls
    if (s.lineMarks[s.openPath]?.length) out.줄강조 = s.lineMarks[s.openPath]
    if (extra.includes('스크롤')) out.스크롤 = [Math.round(el.scrollTop), Math.round(document.querySelector('.editor-highlight-backdrop').scrollTop)]
    if (extra.includes('각주상자위치')) out.각주상자위치 = Math.round(document.querySelector('.footnote-edit-box').getBoundingClientRect().top)
    if (extra.includes('배경')) out.배경 = [...document.querySelectorAll('.editor-highlight-backdrop > div')].map((d) => `${d.className}: ${d.innerHTML}`)
    if (extra.includes('추천설정')) out.추천설정 = s.snippetSuggestEnabled
    if (extra.includes('클립보드')) out.클립보드 = [clip, document.querySelector('.drag-copy-notice')?.textContent ?? '안내 없음']
    if (extra.includes('표칸')) out.표칸 = [...document.querySelectorAll('.table-editor-grid tr')].map((tr) => [...tr.querySelectorAll('td[data-cell] input')].map((input) => input.value).join(' / ')).filter(Boolean)
    if (extra.includes('찾은글')) out.찾은글 = [...(CSS.highlights.get('find-current') ?? [])].map((r) => r.toString())
    return out
  },
}
