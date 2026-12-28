// Copyright (c) dendr000. MIT License.
// 작업 폴더 전체를 읽어 만드는 색인(분류·자료·틀·이미지·검색·문서 링크)
import { getApi } from '../lib/api.js'
import { extractCategories, extractDataRefs, extractTemplateRefs, extractAliases } from '../lib/wikiParser.js'
import { stripLeadingNumber } from '../lib/displayName.js'
import { parseDictText } from '../lib/dictCycle.js'
import { selectLoadableItems, summarizeSnippetFolders } from '../lib/snippetScope.js'
import { buildScopeWordIndex } from '../lib/scopeWords.js'
import { flattenFiles } from './docPaths.js'

export function createIndexes(set, get, { readSnippetsWithProgress }) {
  // 색인을 만들기 시작한 순서와 마지막으로 내보낸 번호. 먼저 시작한 것이 늦게 끝나 새 색인을 덮지 않게 한다.
  let indexStarted = 0
  let indexPublished = 0

  return {
    // { [categoryName]: { members: [{path,name}], parents: [name], pagePath, pageRawText } }
    categoryIndex: {},
    // { [`${type}/${name}`]: { type, name, path, rawText, usedBy: [{path,name}] } }
    dataIndex: {},
    // { [name]: { name, path, rawText, usedBy: [{path,name}] } }
    templateIndex: {},
    // { [path]: { content, aliases } } for every regular workspace document —
    // built as a side effect of rebuildIndexes' own read-every-file pass (no
    // extra I/O), kept around so title/content/[[별칭:...]] search doesn't
    // need to re-read from disk.
    searchIndex: {},
    // { [name or stripLeadingNumber(name)]: [{path, name}, ...] } — how
    // [[문서명]] wikilinks resolve to a real document. See rebuildIndexes.
    docIndex: {},
    // { [name]: { name, ext, path, dataUrl } }(음악은 dataUrl 대신 kind: 'audio') — every registered image
    // ([[파일:이름]]), read as a data URL so the viewer can render it with no
    // extra IPC round trip. See rebuildIndexes and importImage/deleteImage.
    imageIndex: {},

    // One pass over every workspace document builds all three dedicated-space
    // indexes at once (each doc is only read from disk once):
    //  - categoryIndex: [[분류:이름]] tags (→ members) + every file in
    //    .wikidesk-categories (→ that category's own page: description +
    //    its own parent categories)
    //  - dataIndex: [[자료:유형/이름]] refs (→ usedBy) + every file in
    //    .wikidesk-data (→ that entry's stored fields)
    //  - templateIndex: {{틀:이름...}}/[include(이름...)] refs (→ usedBy) +
    //    every file in .wikidesk-templates (→ that template's raw body, used
    //    both for the sidebar view and to actually expand calls at render time)
    // 상용구는 1만 개가 넘을 수 있어 기본으로는 다시 읽지 않는다. 상용구를 만들거나 지운 곳만 { snippets: 'reload' } 로 부른다.
    async rebuildIndexes({ snippets = 'keep' } = {}) {
      const api = getApi()
      const { workspacePath } = get()
      if (!workspacePath) return
      const order = ++indexStarted
      const files = flattenFiles(get().tree)

      // [[문서명]] wikilinks resolve against this: keyed by both a doc's real
      // file name and (when it has a leading order number like "0891 치고마")
      // its number-stripped display name too, so [[치고마]] finds it without
      // the link author needing to know/type the number. Each key maps to a
      // list since more than one doc can share a name (or a stripped name) —
      // the renderer treats >1 as ambiguous rather than guessing.
      const docIndex = {}
      const indexDoc = (key, file) => {
        if (!key) return
        if (!docIndex[key]) docIndex[key] = []
        if (!docIndex[key].some((d) => d.path === file.path)) {
          docIndex[key].push({ path: file.path, name: file.name })
        }
      }
      for (const file of files) {
        indexDoc(file.name, file)
        const stripped = stripLeadingNumber(file.name)
        if (stripped !== file.name) indexDoc(stripped, file)
      }

      const categoryIndex = {}
      const ensureCategory = (name) => {
        if (!categoryIndex[name]) {
          categoryIndex[name] = { members: [], parents: [], pagePath: null, pageName: null, pageRawText: '' }
        }
        return categoryIndex[name]
      }

      const dataIndex = {}
      const ensureData = (type, name) => {
        const key = `${type}/${name}`
        if (!dataIndex[key]) {
          dataIndex[key] = { type, name, path: null, rawText: '', usedBy: [] }
        }
        return dataIndex[key]
      }

      const templateIndex = {}
      const ensureTemplate = (name) => {
        if (!templateIndex[name]) {
          templateIndex[name] = { name, path: null, rawText: '', usedBy: [] }
        }
        return templateIndex[name]
      }

      const searchIndex = {}
      for (const file of files) {
        let content = ''
        try {
          content = await api.readFile(file.path)
        } catch {
          continue
        }
        const aliases = extractAliases(content)
        searchIndex[file.path] = { content, aliases }
        // A document's [[별칭:이름]] tags resolve [[문서명]] wikilinks the
        // same as its real (or number-stripped) file name does — so a Pokémon
        // that only ever appears as one line in its evolved form's article
        // (real namu wiki style: no separate "0891 치고마" stub, [[별칭:치고마]]
        // declared inside "0892 우라오스" instead) still makes [[치고마]] and
        // the auto "]]"-triggered rewrite in EditorPane.jsx resolve straight
        // to that real document, with no dummy file required.
        for (const alias of aliases) indexDoc(alias, file)
        for (const cat of extractCategories(content)) {
          ensureCategory(cat).members.push({ path: file.path, name: file.name })
        }
        for (const ref of extractDataRefs(content)) {
          ensureData(ref.type, ref.name).usedBy.push({ path: file.path, name: file.name })
        }
        for (const name of extractTemplateRefs(content)) {
          ensureTemplate(name).usedBy.push({ path: file.path, name: file.name })
        }
      }

      const categoryPages = await api.scanCategories(workspacePath)
      for (const page of categoryPages) {
        let content = ''
        try {
          content = await api.readFile(page.path)
        } catch {
          continue
        }
        const entry = ensureCategory(page.name)
        entry.pagePath = page.path
        entry.pageName = page.name
        entry.pageRawText = content
        entry.parents = extractCategories(content)
      }

      const dataEntries = await api.scanData(workspacePath)
      for (const item of dataEntries) {
        let content = ''
        try {
          content = await api.readFile(item.path)
        } catch {
          continue
        }
        const entry = ensureData(item.type, item.name)
        entry.path = item.path
        entry.rawText = content
      }

      const templates = await api.scanTemplates(workspacePath)
      for (const item of templates) {
        let content = ''
        try {
          content = await api.readFile(item.path)
        } catch {
          continue
        }
        const entry = ensureTemplate(item.name)
        entry.path = item.path
        entry.rawText = content
      }

      // 고유명사 사전 — one flat file, re-read fresh from disk every rebuild
      // same as everything else here. 화면에서 찾고 순환 치환하는 데만 쓴다(저장은 bulkAddDictEntries 의 설명 참고).
      const dictMap = parseDictText(await api.readDict(workspacePath))

      // Images carry their own content (a data URL) straight from scanImages
      // rather than a separate per-entry readFile pass — there's no text body
      // to read, and reading the binary is what building that data URL
      // already did on the main-process side.
      const imageEntries = await api.scanImages(workspacePath)
      const imageIndex = {}
      for (const item of imageEntries) {
        imageIndex[item.name] = item
      }

      // 폴더 범위 영어 단어 색인 — 추천이 켜져 있을 때만 만든다(문서 전체를 한 번 훑는 계산이라서).
      const scopeWordIndex = get().scopeWordSuggestEnabled ? buildScopeWordIndex(searchIndex, workspacePath) : null
      // 상용구를 뺀 나머지 색인을 먼저 내보낸다 — 상용구가 수천 개여서 오래 걸려도 검색·문서 링크·분류 같은 것은 바로 쓸 수 있다.
      // 만드는 사이 작업 폴더가 바뀌었으면 옛 폴더의 색인이라 버리고, 나중에 시작한 색인이 이미 나왔으면 이것은 내보내지 않는다.
      if (get().workspacePath !== workspacePath) return
      if (order > indexPublished) {
        indexPublished = order
        set({ categoryIndex, dataIndex, templateIndex, searchIndex, docIndex, imageIndex, dictMap, scopeWordIndex })
      }

      // 상용구 — same shape as 자료 above, keyed by "카테고리/제목" (a title
      // can legitimately repeat across different categories).
      if (snippets === 'keep') return
      const snippetItems = await api.scanSnippets(workspacePath)
      // 폴더별 순서 목록(_순서.txt, lib/snippetOrder.js)을 한 번에 받아 폴더마다 해석해 둔다. 후보에
      // rank(목록에서의 위치, 작을수록 위)를 붙여 추천 팝업이 SELECT 를 SET 보다 위에 올리게 하는 데 쓴다.
      const snippetOrderTexts = (await api.readSnippetOrders?.(workspacePath)) ?? {}
      // 체크를 푼 폴더(폴더별 사용 탭)는 파일을 읽지 않는다 — 시작이 빨라진다. 폴더 목록(snippetFolders)에는 그대로 남겨 다시 켤 수 있게 한다.
      set({ snippetFolders: summarizeSnippetFolders(snippetItems) })
      const snippetIndex = await readSnippetsWithProgress(api, selectLoadableItems(snippetItems, get().disabledSnippetFolders), snippetOrderTexts)
      if (snippetIndex) set({ snippetIndex }) // null 이면 더 새로운 불러오기가 시작됐다는 뜻이라 이 결과는 버린다
    },
  }
}

export function createReindexer({ get }) {
  // 저장한 뒤 뒤에서 도는 색인 갱신(reindexSoon). 도는 중에 또 저장되면 끝난 뒤 한 번만 더 돈다.
  let indexing = null
  let indexAgain = false

  // 저장 뒤 색인을 뒤에서 새로 만든다. 도는 중이면 끝난 뒤 한 번만 더 돈다(저장할 때마다 겹쳐 돌지 않게).
  function reindexSoon() {
    indexAgain = true
    indexing ??= (async () => {
      while (indexAgain) {
        indexAgain = false
        try {
          await get().rebuildIndexes()
        } catch (err) {
          console.error('색인 갱신 실패', err)
        }
      }
      indexing = null
    })()
  }

  return { reindexSoon, indexed: () => indexing }
}
