// Copyright (c) dendr000. MIT License.
// 이미지: 등록·이름 바꾸기·삭제
import { getApi } from '../lib/api.js'
import { hasImageRef, renameImageRefs } from '../lib/imageRefs.js'
import { syncRewrittenDocs } from './docSaving.js'

export function createImages(set, get, { applySnippetTexts }) {
  return {
    // Opens a native file picker (main process side — see electron/main.js)
    // and copies whatever's chosen into the workspace's dedicated image space.
    // Returns the registered name (for callers that want to insert
    // [[파일:이름]] right away, e.g. the editor toolbar), or null if the user
    // canceled the picker.
    // kind('image' | 'audio')를 주면 고르는 창에 그 종류만 보인다. 없으면(편집창 도구 모음) 둘 다.
    async importImage(kind) {
      const api = getApi()
      const { workspacePath } = get()
      if (!workspacePath) return null
      const imported = await api.importImage(workspacePath, kind)
      if (!imported) return null
      await get().rebuildIndexes()
      return imported.name
    },

    // Deletes just the image file. Documents that still reference it via
    // [[파일:이름]] will show the "파일 없음" placeholder again.
    async deleteImage(name) {
      const entry = get().imageIndex[name]
      if (!entry?.path) return false
      if (!(await get().removeFile(entry.path, name))) return false
      await get().rebuildIndexes()
      return true
    },

    // Bulk drag & drop from Explorer (see FileTree.jsx's handleDrop) —
    // imports every file one at a time (each needs its own name-collision
    // check against what's already registered, including earlier files in
    // this same drop) and rebuilds indexes once at the end rather than after
    // each one.
    async importImageFiles(files) {
      const api = getApi()
      const { workspacePath } = get()
      if (!workspacePath || files.length === 0) return
      for (const { name, base64 } of files) {
        await api.importImageData(workspacePath, name, base64)
      }
      await get().rebuildIndexes()
    },

    // Renames just the image file (keeps its extension — see fileSystem.js's
    // renameImage). Same as delete: existing [[파일:이름]] references using
    // the old name just go back to showing the "파일 없음" placeholder,
    // they're not rewritten.
    // 이미지 이름을 바꾸고, 문서에 이미 쓰여 있는 [[파일:옛이름]] 참조도 새 이름으로 같이 바꾼다(lib/imageRefs.js). 바꾼 문서 수를 돌려준다.
    async renameImage(oldName, newName) {
      const api = getApi()
      const { workspacePath } = get()
      if (!workspacePath) return 0
      // 열어 둔 문서의 저장 안 된 글이 아래에서 디스크 글을 고칠 때 덮어써지거나 되돌려지지 않도록 먼저 저장한다.
      await get().flushActiveTabToDisk()
      const renamed = await api.renameImage(workspacePath, oldName, newName)
      const finalName = renamed?.name ?? newName
      const changed = finalName !== oldName ? await get().rewriteImageReferences(oldName, finalName) : 0
      await get().rebuildIndexes()
      return changed
    },

    // 문서·틀·자료·분류 페이지·상용구 중 oldName 이미지를 참조하는 글을 찾아 newName 으로 바꿔 저장하고, 열려 있는 탭의 글도 같이 맞춘다. 바꾼 개수를 돌려준다.
    async rewriteImageReferences(oldName, newName) {
      const api = getApi()
      const state = get()
      const candidates = new Map() // 경로 -> 색인에 있는 글(후보를 빨리 가리는 용도, 실제 글은 디스크에서 다시 읽는다)
      for (const [path, entry] of Object.entries(state.searchIndex)) candidates.set(path, entry.content)
      for (const entry of Object.values(state.templateIndex)) if (entry.path) candidates.set(entry.path, entry.rawText)
      for (const entry of Object.values(state.dataIndex)) if (entry.path) candidates.set(entry.path, entry.rawText)
      for (const entry of Object.values(state.categoryIndex)) if (entry.pagePath) candidates.set(entry.pagePath, entry.pageRawText)
      for (const entry of Object.values(state.snippetIndex)) candidates.set(entry.path, entry.content)
      // 지금 열어 둔 탭의 글과 화면에 열린 문서의 글(색인보다 새로울 수 있다)도 후보에 넣는다.
      for (const tab of state.tabs) if (tab.openPath) candidates.set(tab.openPath, tab.rawText)
      if (state.openPath) candidates.set(state.openPath, state.rawText) // 화면에 열린 문서의 지금 글(탭 스냅샷보다 새롭다)

      const rewritten = new Map() // 경로 -> 바뀐 글
      for (const [path, indexed] of candidates) {
        if (typeof indexed !== 'string' || !hasImageRef(indexed, oldName)) continue
        let content
        try {
          content = await api.readFile(path)
        } catch {
          continue
        }
        const updated = renameImageRefs(content, oldName, newName)
        if (updated === content) continue
        await api.writeFile(path, updated)
        rewritten.set(path, updated)
      }
      if (rewritten.size === 0) return 0
      applySnippetTexts(rewritten)

      // 열려 있는 탭의 글을 방금 쓴 글로 바꾼다(안 그러면 그 탭이 나중에 저장되면서 옛 참조로 되돌려 버린다).
      set((s) => syncRewrittenDocs(s, rewritten, (text) => renameImageRefs(text, oldName, newName)))
      return rewritten.size
    },
  }
}
