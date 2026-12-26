// 제작자(Creator): dendr000 · 制作者: dendr000 · المُنشئ: dendr000
// hex: 43726561746f723a2064656e6472303030 ("Creator: dendr000")
import { create } from 'zustand'
import { getApi } from '../lib/api.js'
import { shiftMarks } from '../lib/lineMarks.js'
import { createDocSaving } from './docSaving.js'
import { createSettings } from './settings.js'
import { createSnippetIndex } from './snippetIndex.js'
import { createSnippets } from './snippets.js'
import { createDict } from './dict.js'
import { createDialogs } from './dialogs.js'
import { createTabs } from './tabs.js'
import { createIndexes, createReindexer } from './indexes.js'
import { createSpaces } from './spaces.js'
import { createImages } from './images.js'
import { createDocuments } from './documents.js'
import { createWorkspace, persistOpenTabs } from './workspace.js'

// 앱 상태(zustand). 기능별 조각을 한 스토어로 합친다. 조각은 set 과 get 으로만 서로의 상태와 동작을 쓴다.

const { noteSnippetChange, takeSnippetChanges, applySnippetTexts, readSnippetsWithProgress } = createSnippetIndex({
  get: () => useAppStore.getState(),
  set: (patch) => useAppStore.setState(patch),
})
const { reindexSoon, indexed } = createReindexer({ get: () => useAppStore.getState() })

// 열어 둔 문서의 저장(docSaving.js).
const saving = createDocSaving({
  get: () => useAppStore.getState(),
  set: (patch) => useAppStore.setState(patch),
  getApi,
  onSaved: onDocSaved,
  onReloaded: shiftMarksOf,
})

export const useAppStore = create((set, get) => ({
  ...createSettings(set, get),
  ...createDialogs(set, get),
  ...createWorkspace(set, get, { saving, noteSnippetChange, takeSnippetChanges }),
  ...createIndexes(set, get, { readSnippetsWithProgress }),
  ...createTabs(set, get, { saving, indexed }),
  ...createDocuments(set, get, { saving }),
  ...createSpaces(set, get),
  ...createImages(set, get, { applySnippetTexts }),
  ...createSnippets(set, get, { saveDoc: (path) => saving.saveDoc(path), readSnippetsWithProgress }),
  ...createDict(set, get),
}))

persistOpenTabs(useAppStore)

// 저장한 문서가 상용구면 그 상용구의 글만 바꾸고, 나머지 색인은 뒤에서 새로 만든다.
function onDocSaved(path, text) {
  applySnippetTexts(new Map([[path, text]]))
  reindexSoon()
}

// 문서의 글이 밖에서 바뀐 글로 바뀌면 줄 강조도 같은 글에 붙어 있도록 옮긴다.
function shiftMarksOf(path, before, after) {
  const { lineMarks } = useAppStore.getState()
  if (lineMarks[path]?.length) useAppStore.setState({ lineMarks: { ...lineMarks, [path]: shiftMarks(lineMarks[path], before, after) } })
}
