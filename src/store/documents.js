// Copyright (c) dendr000. MIT License.
// 문서와 폴더: 만들기·이름 바꾸기·옮기기·삭제, 링크와 분류 따라 고치기
import { getApi } from '../lib/api.js'
import { expandTemplateBody } from '../lib/wikiParser.js'
import { stripLeadingNumber } from '../lib/displayName.js'
import { rewriteDocLinks, simulateDocIndex } from '../lib/docLinkRewrite.js'
import { NO_TEMPLATE, chooseStartTemplate } from '../lib/defaultTemplate.js'
import { errorText } from '../lib/errorText.js'
import { removeFromDisk } from './removeFromDisk.js'
import { syncRewrittenDocs } from './docSaving.js'
import { SCAFFOLD_TRIGGER_NAMES, WORK_FOLDER_SCAFFOLD, WORK_FOLDER_OPEN_DOC, PROTAGONIST_LINK_SUBFOLDER, PROTAGONIST_DOC_PREFIX, basename, dirnameOf, findWorkFolderContext, buildAutoCategoryNames, applyAutoCategoryTags, applyKeywordCategories, writeAutoCategoryTags, writeWorkDocStart, protagonistCategoryName, categoryNameForPath, rewriteCategoryPrefix } from './workFolder.js'
import { isPathUnder, rewriteTabPath, flattenFiles, findNodeByPath, collectDocMoves } from './docPaths.js'

export function createDocuments(set, get, { saving }) {
  // 폴더 이름을 바꾸거나 옮긴 뒤 그 문서들의 분류를 새 이름으로 고친다. 열린 탭의 글도 함께 고친다(안 그러면 그 탭이 저장되면서 옛 분류로 되돌린다).
  // 폴더는 이미 바뀌었으므로, 고치지 못한 문서가 있어도 멈추지 않고 나머지를 마친 뒤 알린다.
  async function retagDocs(paths, oldName, newName) {
    if (!oldName || !newName || oldName === newName) return
    const api = getApi()
    const retag = (text) => rewriteCategoryPrefix(text, oldName, newName)
    const failed = []
    for (const path of paths) {
      try {
        await saving.saveDoc(path) // 저장 중이던 새 글을 아래에서 읽은 옛 글로 덮지 않게
        const content = await api.readFile(path)
        const updated = retag(content)
        if (updated !== content) await api.writeFile(path, updated)
        set((s) => syncRewrittenDocs(s, new Map([[path, updated]]), retag))
      } catch (err) {
        console.error('분류를 고치지 못했습니다', path, err)
        failed.push(basename(path).replace(/\.md$/i, ''))
      }
    }
    if (failed.length === 0) return
    const more = failed.length > 1 ? ` 외 ${failed.length - 1}개` : ''
    get().showNotice(`"${failed[0]}"${more} 문서의 분류를 "${newName}" 으로 바꾸지 못했습니다. 문서를 열어 직접 고쳐 주세요.`)
  }

  return {
    // skeletonTemplateName is a "글양식" — a one-time starting point copied
    // from an existing 틀 document (its @매개변수@/{{{매개변수}}} tokens
    // resolved to their defaults and its {{{#!if}}} blocks evaluated with no
    // parameters passed, same as expandTemplateBody with an empty params
    // object), unlike a normal {{틀:이름}} call which stays live. This
    // mirrors how MediaWiki-family wikis reuse template documents for both
    // live transclusion and subst:-style one-time copying instead of keeping
    // two separate systems.
    async createDoc(dirPath, name, skeletonTemplateName) {
      const api = getApi()
      const filePath = await api.createFile(dirPath, name)
      // 시작 내용 우선순위: 사용자가 고른 글양식 > 폴더 기본 틀 설정(폴더 우클릭 "기본 틀 설정…", 가장 가까운 윗 폴더) >
      // 기본 빈 분류 줄. 입력창에서 "틀을 쓰지 않음"(NO_TEMPLATE)을 고르면 폴더 설정을 건너뛰고 빈 분류 줄로 시작한다
      // (규칙은 lib/defaultTemplate.js).
      // 그 위에 ① 작품 폴더의 구조 기반 자동 분류 ② 폴더의 "자동 분류"(읽어들일 글자, lib/autoCategory.js)를 차례로
      // 얹는다. 기본 내용 그대로면(바뀐 게 없으면) 다시 쓰지 않는다.
      const { workspacePath, templateIndex } = get()
      const folderDefault =
        skeletonTemplateName === NO_TEMPLATE ? null : await api.readDefaultTemplate?.(workspacePath, dirPath)
      const choice = chooseStartTemplate({
        explicit: skeletonTemplateName,
        folderDefaultName: folderDefault?.template,
        templateIndex,
      })
      const workFolderNames = buildAutoCategoryNames(dirPath)
      let initial // 기본 빈 분류 줄일 때만: 만들자마자 들어 있던 내용(바뀌었는지 비교용)
      let content
      if (choice.template) {
        content = applyAutoCategoryTags(expandTemplateBody(choice.template.rawText, {}), workFolderNames)
      } else {
        initial = await api.readFile(filePath)
        content = applyAutoCategoryTags(initial, workFolderNames)
      }
      content = await applyKeywordCategories(api, get().workspacePath, dirPath, name, content)
      if (content !== initial) await api.writeFile(filePath, content)
      await get().refreshTree()
      await get().rebuildIndexes()
      await get().openFile(filePath, name)
    },

    // 폴더의 "기본 틀"(새 문서를 만들 때 자동으로 고를 글양식 이름)을 저장한다. 빈 이름이면 해제. 폴더 안의 숨김 파일에
    // 저장되어 폴더를 옮기거나 이름을 바꿔도 따라간다(electron/fileSystem.js 의 writeDefaultTemplate).
    async saveDefaultTemplate(folderPath, templateName) {
      await getApi().writeDefaultTemplate(folderPath, templateName)
    },

    // 폴더의 "새 폴더 구성"(하위 폴더를 만들 때 자동으로 만들 문서 이름 목록)을 저장한다. 빈 목록이면 해제.
    async saveFolderScaffold(folderPath, files) {
      await getApi().writeFolderScaffold(folderPath, files)
    },

    // 폴더의 "자동 분류" 설정(읽어들일 글자 목록)을 저장한다. 빈 목록이면 해제. 폴더 안의 숨김 파일에 저장되어
    // 폴더를 옮기거나 이름을 바꿔도 따라간다(electron/fileSystem.js 의 writeAutoCategory).
    async saveAutoCategory(folderPath, keywords) {
      await getApi().writeAutoCategory(folderPath, keywords)
    },

    // Drag-and-dropped .md/.txt files: create each as a new doc (content
    // included) in dirPath, then open the last one imported.
    async importFiles(dirPath, files) {
      const api = getApi()
      let lastPath = null
      let lastName = null
      for (const { name, content } of files) {
        const filePath = await api.createFile(dirPath, name)
        await api.writeFile(filePath, content)
        lastPath = filePath
        lastName = name
      }
      await get().refreshTree()
      await get().rebuildIndexes()
      if (lastPath) await get().openFile(lastPath, lastName)
    },

    async createFolder(dirPath, name) {
      if (SCAFFOLD_TRIGGER_NAMES.has(basename(dirPath))) {
        await get().createWorkFolder(dirPath, name)
        return
      }
      const api = getApi()
      // 폴더에 "새 폴더 구성"이 설정돼 있으면(lib/folderScaffold.js) 새 폴더 안에 그 문서들을 만들고 첫 문서를 연다.
      const scaffoldFiles = (await api.readFolderScaffold?.(dirPath)) ?? []
      const startContents = scaffoldFiles.length > 0 ? ((await api.readFolderScaffoldContents?.(dirPath)) ?? {}) : {}
      const folderPath = await api.createFolder(dirPath, name)
      if (scaffoldFiles.length === 0) {
        await get().refreshTree()
        return
      }
      let firstPath = null
      try {
        for (const docName of scaffoldFiles) {
          const filePath = await api.createFile(folderPath, docName)
          if (firstPath === null) firstPath = filePath
          // 설정에 시작 글이 적힌 문서는 기본 분류 줄 대신 그 글로 시작한다(lib/folderScaffold.js).
          if (Object.hasOwn(startContents, docName)) await api.writeFile(filePath, startContents[docName])
          await writeAutoCategoryTags(api, filePath, folderPath)
        }
      } finally {
        // 중간에 실패해도 이미 만들어진 폴더·문서가 트리에 보이도록 갱신한다.
        await get().refreshTree()
        await get().rebuildIndexes()
      }
      // 탭 제목은 실제로 만들어진 파일 이름에서 얻는다(이름이 겹쳐 ' (1)' 이 붙었을 수 있다).
      await get().openFile(firstPath, basename(firstPath).replace(/\.md$/i, ''))
    },

    // Auto-scaffold triggered by createFolder when the parent is 소설/웹툰/만화:
    // 01 주인공(+능력/아이템), 02 등장인물(+00 주인공·4 색 이름 문서), 03 사전(+설정), 04 기록(빈 폴더)
    // subfolders — 작품 이름과 같은 개요 문서는 만들지 않는다. 끝나면 00 주인공 문서를 연다.
    async createWorkFolder(dirPath, name) {
      const api = getApi()
      const folderPath = await api.createFolder(dirPath, name)
      let openPath = null
      for (const [subName, docNames] of Object.entries(WORK_FOLDER_SCAFFOLD)) {
        const subPath = await api.createFolder(folderPath, subName)
        for (const docName of docNames) {
          const filePath = await api.createFile(subPath, docName)
          await writeWorkDocStart(api, filePath, subPath)
          if (subName === WORK_FOLDER_OPEN_DOC[0] && docName === WORK_FOLDER_OPEN_DOC[1]) openPath = filePath
        }
      }
      await get().refreshTree()
      await get().rebuildIndexes()
      if (openPath) await get().openFile(openPath, basename(openPath).replace(/\.md$/i, ''))
    },

    // filePath may be a folder — deleting one takes everything nested under
    // it with it, so the currently open doc needs clearing if it was inside
    // (not just an exact path match, which only covers deleting that one
    // open file itself).
    async deleteFile(filePath) {
      const removed = await get().removeFile(filePath, basename(filePath).replace(/\.md$/i, ''))
      if (removed) get().closeTabsUnderPath(filePath)
      // 폴더를 지우다 중간에 실패했으면 일부만 남았을 수 있어, 실패했을 때도 목록은 다시 읽는다.
      await get().refreshTree()
      if (removed) await get().rebuildIndexes()
      return removed
    },

    // 디스크에서 지우는 일을 한 곳에서 한다(removeFromDisk.js). 지웠으면 true.
    removeFile(filePath, name) {
      const saveOpenDocs = () =>
        Promise.all(saving.dirtyPaths().filter((path) => path === filePath || isPathUnder(path, filePath)).map((path) => saving.saveDoc(path)))
      return removeFromDisk({ api: getApi(), state: get(), name, filePath, saveOpenDocs })
    },

    // 이름을 바꾸거나 옮기기 전에, 그 문서(폴더면 안의 문서들)를 가리키는 [[링크]] 가 몇 개 문서에 몇 군데 있는지 센다(확인창에 보이려고). 아무것도 바꾸지 않는다.
    // kind: 'rename' (newName 필요) | 'move' (destDirPath 필요). 새 이름은 만들어 본 것이라 실제 저장 이름(금지 글자 정리 등)과 조금 다를 수 있다.
    planDocLinkUpdate({ kind, filePath, type, newName, destDirPath }) {
      const sep = filePath.includes('\\') ? '\\' : '/'
      const base = kind === 'move' ? destDirPath : dirnameOf(filePath)
      const leaf = kind === 'move' ? filePath.split(/[\\/]/).pop() : type === 'dir' ? newName : `${newName}.md`
      const newPath = `${base}${sep}${leaf}`
      const moves = collectDocMoves(get().tree, filePath, newPath, type)
      if (moves.size === 0 || newPath === filePath) return { docs: 0, links: 0 }
      const { docIndex, searchIndex, rawText, openPath } = get()
      const newIndex = simulateDocIndex(docIndex, moves)
      let docs = 0
      let links = 0
      for (const [path, entry] of Object.entries(searchIndex)) {
        const text = path === openPath ? rawText : entry.content
        const { count } = rewriteDocLinks(text, { oldIndex: docIndex, newIndex, moves })
        if (count > 0) {
          docs += 1
          links += count
        }
      }
      return { docs, links }
    },

    // 이름을 바꾼 뒤(또는 옮긴 뒤) 다른 문서의 [[링크]] 를 새 이름으로 고쳐 저장한다. 고치기 전의 글은 문서 기록에 사본으로 남기고,
    // 열려 있는 탭의 글도 맞춘다. oldIndex 는 바꾸기 전의 문서 색인, moves 는 Map(옛 경로 -> 새 경로). 바꾼 { docs, links } 를 돌려준다.
    async applyDocLinkUpdate(oldIndex, moves) {
      const api = getApi()
      await get().flushActiveTabToDisk()
      const newIndex = simulateDocIndex(oldIndex, moves)
      const rewritten = new Map()
      let links = 0
      for (const [path, entry] of Object.entries(get().searchIndex)) {
        // 열어 둔 문서는 색인보다 화면의 글이 새롭다(저장 직후에는 색인이 아직 옛 글일 수 있다).
        const known = saving.docAt(path)?.rawText ?? entry.content
        if (typeof known !== 'string' || !known.includes('[[')) continue
        let content
        try {
          content = await api.readFile(path)
        } catch {
          continue
        }
        const result = rewriteDocLinks(content, { oldIndex, newIndex, moves })
        if (result.count === 0) continue
        await api.snapshotDocNow?.(path)
        await api.writeFile(path, result.content)
        rewritten.set(path, result.content)
        links += result.count
      }
      if (rewritten.size === 0) return { docs: 0, links: 0 }
      await get().rebuildIndexes() // 색인의 글도 새 글로(이어서 이름을 바꿀 때 링크 개수를 옛 글로 세지 않게)
      // 열려 있는 탭의 글도 방금 쓴 글로 바꾼다(안 그러면 그 탭이 나중에 저장되면서 옛 링크로 되돌려 버린다).
      set((s) => syncRewrittenDocs(s, rewritten, (text) => rewriteDocLinks(text, { oldIndex, newIndex, moves }).content))
      return { docs: rewritten.size, links }
    },

    async renameFile(filePath, newName, type, { updateLinks = false } = {}) {
      const api = getApi()
      const oldCategoryName = type === 'dir' ? categoryNameForPath(filePath) : null
      const oldProtagonistCategory = type === 'file' ? protagonistCategoryName(dirnameOf(filePath), basename(filePath)) : null
      const linkBefore = updateLinks ? { oldIndex: get().docIndex, tree: get().tree } : null
      const newPath = await api.renameFile(filePath, newName)
      // 이름을 바꾼 파일/폴더를 가리키던 탭이 있으면(지금 보고 있는 탭이든 배경 탭이든, 폴더면
      // 그 안에 중첩된 파일을 가리키던 탭까지) 경로를 같이 갱신 — 안 그러면 그 탭은 이제
      // 존재하지 않는 옛 경로를 계속 들고 있다가, 나중에 그 탭에서 저장할 때 엉뚱한(이미 사라진)
      // 경로에 파일을 새로 만들어버림. 이름이 바뀐 그 파일 자신을 가리키던 탭만 제목/표시
      // 이름도 같이 바뀜 — 중첩된 파일은 자기 파일명은 그대로고 경로 앞부분만 바뀐 것뿐이라서.
      set((state) => {
        const tabs = state.tabs.map((t) => {
          const rewritten = rewriteTabPath(t.openPath, filePath, newPath)
          if (rewritten === t.openPath) return t
          const isSelf = t.openPath === filePath
          return { ...t, id: `file:${rewritten}`, openPath: rewritten, ...(isSelf ? { title: stripLeadingNumber(newName), openName: newName } : {}) }
        })
        const rewrittenActive = rewriteTabPath(state.openPath, filePath, newPath)
        if (rewrittenActive === state.openPath) return { tabs }
        const isActiveSelf = state.openPath === filePath
        return { tabs, openPath: rewrittenActive, activeTabId: `file:${rewrittenActive}`, ...(isActiveSelf ? { openName: newName } : {}) }
      })
      await get().refreshTree()
      if (oldCategoryName) {
        const files = flattenFiles(findNodeByPath(get().tree, newPath)?.children ?? [])
        await retagDocs(files.map((file) => file.path), oldCategoryName, categoryNameForPath(newPath))
      }
      // '00 <주인공 이름>' 문서의 이름이 바뀌면(주인공 폴더 이름을 바꿔 따라온 경우 포함) 그 문서의 주인공 분류도 새 이름으로 바꾼다.
      if (oldProtagonistCategory) {
        await retagDocs([newPath], oldProtagonistCategory, protagonistCategoryName(dirnameOf(newPath), basename(newPath)))
      }
      // 작품 폴더 바로 밑 폴더의 이름을 바꾸면, 같은 작품 폴더 밑 '등장인물/00 <이전 이름>'
      // 문서가 있을 때 그 문서도 같이 따라가서 이름이 바뀜 — 그 문서가 정확히 그 폴더가 대표하는
      // 캐릭터 자리라는 의미. 폴더 이름이 "주인공"인지를 보는 대신 "짝이 되는 00 문서가 실제로
      // 있는지"로 판별해서, 처음 '주인공'에서 '유성호'로 바꾼 뒤 다시 '민준'으로 바꿔도 계속
      // 따라감(예전엔 폴더 이름이 정확히 '주인공'일 때만 동작해서 두 번째 변경부터 끊겼음).
      // 그런 문서가 없으면(지웠거나 이름을 직접 바꿔 뒀으면) 아무것도 하지 않음.
      if (type === 'dir') {
        const parentPath = dirnameOf(newPath)
        if (findWorkFolderContext(parentPath)?.relSubPath === '') {
          const parentNode = findNodeByPath(get().tree, parentPath)
          const linkFolder = parentNode?.children?.find((c) => c.type === 'dir' && stripLeadingNumber(c.name) === PROTAGONIST_LINK_SUBFOLDER)
          const oldDocName = `${PROTAGONIST_DOC_PREFIX}${stripLeadingNumber(basename(filePath))}`
          const doc = linkFolder?.children?.find((c) => c.type === 'file' && c.name === oldDocName)
          if (doc) {
            // 폴더 이름은 이미 바뀌었으므로, 문서가 못 따라가도(같은 이름의 문서가 있는 경우 등) 멈추지 않고 알린 뒤 나머지를 마친다.
            try {
              await get().renameFile(doc.path, `${PROTAGONIST_DOC_PREFIX}${stripLeadingNumber(newName)}`, 'file')
            } catch (err) {
              get().showNotice(`폴더 이름은 바꿨지만 "${doc.name}" 문서의 이름은 바꾸지 못했습니다. ${errorText(err)}`)
            }
          }
        }
      }
      await get().rebuildIndexes()
      if (linkBefore) return get().applyDocLinkUpdate(linkBefore.oldIndex, collectDocMoves(linkBefore.tree, filePath, newPath, type))
      return null
    },

    // 폴더/문서를 다른 위치로 옮김(우클릭 메뉴의 "다른 위치로 이동…") — 이름은 그대로 두고
    // 부모 폴더만 바뀐다는 점만 빼면 renameFile과 거의 같은 절차(탭 경로 갱신, 분류 태그
    // 캐스케이드)를 그대로 따름.
    async moveFile(filePath, destDirPath, type, { updateLinks = false } = {}) {
      const api = getApi()
      const oldCategoryName = type === 'dir' ? categoryNameForPath(filePath) : null
      const linkBefore = updateLinks ? { oldIndex: get().docIndex, tree: get().tree } : null
      const newPath = await api.moveFile(filePath, destDirPath)
      set((state) => {
        const tabs = state.tabs.map((t) => {
          const rewritten = rewriteTabPath(t.openPath, filePath, newPath)
          return rewritten === t.openPath ? t : { ...t, id: `file:${rewritten}`, openPath: rewritten }
        })
        const rewrittenActive = rewriteTabPath(state.openPath, filePath, newPath)
        if (rewrittenActive === state.openPath) return { tabs }
        return { tabs, openPath: rewrittenActive, activeTabId: `file:${rewrittenActive}` }
      })
      await get().refreshTree()
      if (oldCategoryName) {
        const files = flattenFiles(findNodeByPath(get().tree, newPath)?.children ?? [])
        await retagDocs(files.map((file) => file.path), oldCategoryName, categoryNameForPath(newPath))
      }
      await get().rebuildIndexes()
      if (linkBefore) return get().applyDocLinkUpdate(linkBefore.oldIndex, collectDocMoves(linkBefore.tree, filePath, newPath, type))
      return null
    },
  }
}
