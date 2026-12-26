// Copyright (c) dendr000. MIT License.
// 상용구 파일을 읽어 색인(snippetIndex)을 만들고, 바뀐 것만 다시 읽는다
import { loadSnippetEntries, shouldShowSnippetLoad } from '../lib/snippetLoad.js'

export function isSnippetPath(changedPath) {
  return typeof changedPath === 'string' && /[\\/]\.wikidesk-snippets([\\/]|$)/.test(changedPath)
}

// 파일 여러 개를 한 번에 읽는 함수(메인의 files:readMany). 없는 옛 API 면 하나씩 읽는다.
function readManyOf(api) {
  if (api.readFiles) return (paths) => api.readFiles(paths)
  return (paths) => Promise.all(paths.map((filePath) => api.readFile(filePath).catch(() => null)))
}

function withSnippetTexts(index, texts) {
  const changed = Object.entries(index).filter(([, entry]) => texts.has(entry.path) && texts.get(entry.path) !== entry.content)
  if (changed.length === 0) return index
  return { ...index, ...Object.fromEntries(changed.map(([key, entry]) => [key, { ...entry, content: texts.get(entry.path) }])) }
}

export function createSnippetIndex({ get, set }) {
  // 가장 최근에 시작한 상용구 불러오기의 번호. 더 새로운 불러오기가 시작되면 옛 불러오기는 다음 chunk 에서 멈춘다(같은 파일을 두 번 읽거나 옛 결과가 새 결과를 덮지 않게).
  let snippetLoadGeneration = 0

  // 전체를 읽는 동안 바뀐 상용구의 새 글(경로 -> 글). 읽기가 끝나면 그 위에 덮어, 먼저 읽어 둔 옛 글로 돌아가지 않게 한다.
  const snippetTextsWhileLoading = new Map()

  // 감시기가 알려 준 상용구 폴더의 변화: 글이 바뀐 파일들과, 만들거나 지운 것이 있었는지.
  let watchSnippetPaths = new Set()

  let watchSnippetsDirty = false
  function noteSnippetChange(eventType, path) {
    if (eventType === 'change') watchSnippetPaths.add(path)
    else watchSnippetsDirty = true
  }

  // 모아 둔 변화를 처리한다. 이미 아는 상용구의 글만 바뀌었으면 그 파일들만 다시 읽고 false. 전체를 다시 읽어야 하면(만들기·지우기·순서 파일) true.
  async function takeSnippetChanges(api) {
    const paths = [...watchSnippetPaths]
    const dirty = watchSnippetsDirty
    watchSnippetPaths = new Set()
    watchSnippetsDirty = false
    if (dirty) return true
    if (paths.length === 0) return false
    const known = new Set(Object.values(get().snippetIndex).map((entry) => entry.path))
    return !paths.every((path) => known.has(path)) || !(await rereadSnippets(api, paths))
  }

  // 색인에 있는 상용구들의 글을 새 글로 바꾼다. texts 는 Map(경로 -> 글)이고, 상용구가 아닌 경로는 무시한다.
  function applySnippetTexts(texts) {
    for (const [path, text] of texts) if (isSnippetPath(path)) snippetTextsWhileLoading.set(path, text)
    const { snippetIndex } = get()
    const next = withSnippetTexts(snippetIndex, texts)
    if (next !== snippetIndex) set({ snippetIndex: next })
  }

  // 상용구 파일 몇 개만 다시 읽는다. 하나라도 읽지 못하면(그사이 지워진 경우 등) false.
  async function rereadSnippets(api, paths) {
    const contents = await readManyOf(api)(paths)
    applySnippetTexts(new Map(paths.map((path, i) => [path, contents[i]]).filter(([, text]) => typeof text === 'string')))
    return contents.every((text) => typeof text === 'string')
  }

  // 상용구 파일들을 100개 안팎씩 나눠 읽어 색인을 만든다(lib/snippetLoad.js). 많으면 읽는 동안 헤더에 진행 표시(snippetLoad)를 띄우고, 끝나거나 실패하면 반드시 끈다.
  // 나눌 때마다 한 틱 쉬어서 창이 계속 응답하게 한다. 더 새로운 불러오기가 시작되면 null 을 돌려준다(이 결과는 버려야 한다).
  async function readSnippetsWithProgress(api, items, orderTexts) {
    const generation = ++snippetLoadGeneration
    const total = items.length
    const show = shouldShowSnippetLoad(total)
    snippetTextsWhileLoading.clear()
    if (show) set({ snippetLoad: { done: 0, total } })
    try {
      const index = await loadSnippetEntries({
        readFiles: readManyOf(api),
        items,
        orderTexts,
        onProgress: (done) => {
          if (show && generation === snippetLoadGeneration) set({ snippetLoad: { done, total } })
        },
        shouldCancel: () => generation !== snippetLoadGeneration,
        yieldFn: () => new Promise((resolve) => setTimeout(resolve, 0)),
      })
      return index && withSnippetTexts(index, snippetTextsWhileLoading)
    } finally {
      if (show && generation === snippetLoadGeneration) set({ snippetLoad: null })
    }
  }

  return { noteSnippetChange, takeSnippetChanges, applySnippetTexts, readSnippetsWithProgress }
}
