// Fallback implementation of window.api used only when the app runs as a
// plain web page (e.g. `npm run dev` in a browser) without the Electron
// preload bridge. Backed by an in-memory tree so the UI is fully previewable
// without a real filesystem/Electron shell.

import { isSaveConflict } from '../../shared/saveConflict.js'
import { applyDictChange } from '../../shared/dictText.js'
import { isSnapshotId, pickSnapshotsToPrune, shouldSnapshot, snapshotTimeMs, uniqueSnapshotId } from '../../shared/docHistory.js'
import { createHttpApi } from './httpApi.js'
import { clearStoredToken, getStoredToken, usesHttpApi } from './mobileMode.js'

const SAMPLE_ROOT = '/mock/workspace'

const sampleDocs = {
  [`${SAMPLE_ROOT}/문법 테스트.md`]: `[목차]

=개요=
나무위키 문법 확장 테스트 문서입니다.

'''굵게'''(namu), **굵게**(md), ''기울임''(namu), *기울임*(md), __밑줄__, ~~취소선~~(namu), --취소선--(확장), ^^위첨자^^, ,,아래첨자,,

{{{+3 큰 글씨}}} / {{{-2 작은 글씨}}} / {{{#e91e63 색깔 글씨}}}

==목록==
* 사과
* 바나나
** 저장고
*** 냉동실
1. 첫째
2. 둘째

==인용==
> 인용문 1단계
>> 인용문 2단계

==표==
||<bgcolor=#eef0fb><:>이름||<bgcolor=#eef0fb><:>비고||
||목호||<-2>드래곤 타입 파트너||
||성호||강철/에스퍼||

==접기==
{{{#!folding 더 보기
숨겨진 내용입니다. '''굵게'''도 됩니다.
}}}

==코드==
{{{
plain code block
줄바꿈 유지됨
}}}

----
=구분선 4단계=
----
-----
------
-------

[[다른 문서]] 링크는 아직 클릭이 안 됩니다.

#테스트 #나무위키문법
`,
}

// Folders created via createFolder but not (yet) holding any doc — tracked
// separately since sampleDocs alone can't represent an empty directory.
// Pre-seeded with the store/workFolder.js auto-category/작품-스캐폴드 trigger
// folders (소설/웹툰/만화/포켓몬스터) plus 포켓몬스터/전국도감 (도감 번호
// 입력칸 트리거) so testing those features in the browser preview doesn't
// need recreating them by hand every reload.
const sampleFolders = new Set([
  `${SAMPLE_ROOT}/소설`,
  `${SAMPLE_ROOT}/웹툰`,
  `${SAMPLE_ROOT}/만화`,
  `${SAMPLE_ROOT}/포켓몬스터`,
  `${SAMPLE_ROOT}/포켓몬스터/전국도감`,
])

// Mirrors electron/fileSystem.js's scanTree: builds a real nested tree from
// path strings instead of always putting every doc directly under the root,
// so folders (including empty ones) actually show up and nest correctly —
// dot-prefixed segments (.wikidesk-categories 등) are skipped, same as the
// real scanTree hiding those dedicated spaces from the regular file tree.
function buildTree() {
  const nodeByPath = new Map()
  const root = { type: 'dir', name: 'workspace', path: SAMPLE_ROOT, children: [] }
  nodeByPath.set(SAMPLE_ROOT, root)

  function ensureDir(dirPath) {
    if (nodeByPath.has(dirPath)) return nodeByPath.get(dirPath)
    const parentPath = dirPath.slice(0, dirPath.lastIndexOf('/'))
    const parent = ensureDir(parentPath)
    const node = { type: 'dir', name: dirPath.slice(dirPath.lastIndexOf('/') + 1), path: dirPath, children: [] }
    parent.children.push(node)
    nodeByPath.set(dirPath, node)
    return node
  }

  const isHidden = (relPath) => relPath.split('/').some((seg) => seg.startsWith('.'))

  const dirPaths = [...sampleFolders].filter((p) => !isHidden(p.slice(SAMPLE_ROOT.length + 1)))
  dirPaths.sort((a, b) => a.split('/').length - b.split('/').length)
  for (const dirPath of dirPaths) ensureDir(dirPath)

  for (const docPath of Object.keys(sampleDocs)) {
    const relPath = docPath.slice(SAMPLE_ROOT.length + 1)
    if (isHidden(relPath)) continue
    const dir = docPath.slice(0, docPath.lastIndexOf('/'))
    const parent = ensureDir(dir)
    parent.children.push({
      type: 'file',
      name: docPath.slice(docPath.lastIndexOf('/') + 1).replace(/\.md$/, ''),
      path: docPath,
    })
  }

  function sortChildren(node) {
    node.children.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1
      return a.name.localeCompare(b.name, 'ko')
    })
    for (const child of node.children) if (child.type === 'dir') sortChildren(child)
  }
  sortChildren(root)

  return [root]
}

// Mirrors electron/fileSystem.js's NEW_DOC_TEMPLATE.
const NEW_DOC_TEMPLATE = '[[분류:]]\n'

const CATEGORIES_DIR_NAME = '.wikidesk-categories'
const DATA_DIR_NAME = '.wikidesk-data'
const SNIPPETS_DIR_NAME = '.wikidesk-snippets'
const AUTO_CATEGORY_FILE = '.wikidesk-auto-category.json' // electron/fileSystem.js 의 AUTO_CATEGORY_FILE_NAME 과 같다
const FOLDER_SCAFFOLD_FILE = '.wikidesk-folder-scaffold.json' // electron/fileSystem.js 의 FOLDER_SCAFFOLD_FILE_NAME 과 같다
const DEFAULT_TEMPLATE_FILE ='.wikidesk-default-template.json' // electron/fileSystem.js 의 DEFAULT_TEMPLATE_FILE_NAME 과 같다
const TEMPLATES_DIR_NAME = '.wikidesk-templates'
const IMAGES_DIR_NAME = '.wikidesk-images'
const DOC_EXT = '.md'

// 사전(.wikidesk-dict/사전.txt) is a single flat file, not a tree of docs
// like everything else here — its own tiny in-memory stand-in rather than
// forcing it through the sampleDocs path-keyed map the other spaces share.
let sampleDictText = ''

// name -> {name, ext, path, dataUrl}. No real Electron file dialog exists in
// the browser preview, so importImage below fakes one with a hidden
// <input type="file"> and reads the picked file straight into a data URL.
const sampleImages = new Map()

// Mirrors electron/fileSystem.js's IMAGE_MIME_TYPES, needed here to build a
// data URL for importImageData (drag & drop) — FileTree.jsx only hands this
// the raw base64 payload, not a ready-made data URL, so the mock has to
// know the mime type itself the same way the real main process does.
const IMAGE_MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
}

// 음악(mp3)은 실제 앱처럼 목록에 dataUrl 을 싣지 않고 readAudio 로 읽는다(base64 는 이 가짜 API 안에서만 쓰는 보관용).
function mockMediaEntry(workspacePath, name, ext, base64) {
  const entry = { name, ext, path: `${workspacePath}/${IMAGES_DIR_NAME}/${name}${ext}` }
  if (ext.toLowerCase() === '.mp3') return { ...entry, kind: 'audio', base64 }
  return { ...entry, dataUrl: `data:${IMAGE_MIME_TYPES[ext.toLowerCase()] ?? 'application/octet-stream'};base64,${base64}` }
}

// 문서 이력(가짜): 문서 경로 -> [{ id, content }] (오래된 것 먼저). 규칙은 실제 앱과 같은 shared/docHistory.js 를 쓴다.
const sampleHistory = new Map()

function moveMockHistory(oldPath, newPath) {
  if (oldPath === newPath) return
  // 옮길 곳에 이미 있는 기록은 지운 문서의 것이라 따로 둔다(electron/docHistory.js 의 moveHistory 와 같다).
  if (sampleHistory.has(newPath)) sampleHistory.set(`${newPath}.지운문서-${Date.now()}`, sampleHistory.get(newPath))
  sampleHistory.delete(newPath)
  if (!sampleHistory.has(oldPath)) return
  sampleHistory.set(newPath, sampleHistory.get(oldPath))
  sampleHistory.delete(oldPath)
}

function pushMockSnapshot(filePath, content, now) {
  const list = sampleHistory.get(filePath) ?? []
  const id = uniqueSnapshotId(now, list.map((s) => s.id))
  list.push({ id, content })
  list.sort((a, b) => (a.id < b.id ? -1 : 1))
  const drop = new Set(pickSnapshotsToPrune(list.map((s) => s.id)))
  sampleHistory.set(filePath, list.filter((s) => !drop.has(s.id)))
  return id
}

// Shared by renameFile (same dir, new name) and moveFile (new dir, same
// name) below — both are really "swap this path prefix for a new one,
// carrying every descendant doc/folder along with it," same as a real
// filesystem rename/move carries a directory's whole subtree.
function movePathPrefix(oldPath, newPath) {
  const isFolder = sampleFolders.has(oldPath)
  if (!isFolder) {
    sampleDocs[newPath] = sampleDocs[oldPath]
    delete sampleDocs[oldPath]
    moveMockHistory(oldPath, newPath)
    return newPath
  }
  sampleFolders.delete(oldPath)
  sampleFolders.add(newPath)
  const oldPrefix = `${oldPath}/`
  const newPrefix = `${newPath}/`
  for (const folderPath of [...sampleFolders]) {
    if (folderPath.startsWith(oldPrefix)) {
      sampleFolders.delete(folderPath)
      sampleFolders.add(newPrefix + folderPath.slice(oldPrefix.length))
    }
  }
  for (const docPath of Object.keys(sampleDocs)) {
    if (docPath.startsWith(oldPrefix)) {
      sampleDocs[newPrefix + docPath.slice(oldPrefix.length)] = sampleDocs[docPath]
      delete sampleDocs[docPath]
      moveMockHistory(docPath, newPrefix + docPath.slice(oldPrefix.length))
    }
  }
  return newPath
}

export function createMockApi() {
  let workspace = null
  const watchListeners = new Set()
  let mockSettings = { sortFlip: false, typewriterZone: 0, headingHighlight: true, footnoteColor: true, restoreTabs: true, countNewlines: false, magnifierSize: 'normal', rightClickPaste: true, mouseUndo: true, dragCopy: 'viewer' }
  const settingsListeners = new Set()
  const historyOpenListeners = new Set()
  const linkCheckOpenListeners = new Set()
  const mobileOpenListeners = new Set()
  const mockMobile = { running: false, port: 4390, token: '0'.repeat(48) }

  return {
    async chooseWorkspace() {
      workspace = SAMPLE_ROOT
      return workspace
    },
    async getLastWorkspace() {
      workspace = SAMPLE_ROOT
      return workspace
    },
    async scanWorkspace() {
      return buildTree()
    },
    async readFile(filePath) {
      return sampleDocs[filePath] ?? ''
    },
    async writeFile(filePath, content, { expected } = {}) {
      const disk = sampleDocs[filePath]
      if (isSaveConflict({ disk, expected, next: content })) return { conflict: true, disk }
      const now = new Date()
      const newest = sampleHistory.get(filePath)?.at(-1)
      if (shouldSnapshot({ previous: sampleDocs[filePath], next: content, lastSnapshotMs: newest ? snapshotTimeMs(newest.id) : null, nowMs: now.getTime() })) {
        pushMockSnapshot(filePath, sampleDocs[filePath], now)
      }
      sampleDocs[filePath] = content
      return { conflict: false }
    },
    async listDocHistory(filePath) {
      return [...(sampleHistory.get(filePath) ?? [])].reverse().map((s) => ({ id: s.id, size: new TextEncoder().encode(s.content).length }))
    },
    async readDocHistory(filePath, id) {
      if (!isSnapshotId(id)) return null
      return sampleHistory.get(filePath)?.find((s) => s.id === id)?.content ?? null
    },
    async snapshotDocNow(filePath, content) {
      const current = content ?? sampleDocs[filePath]
      if (!current) return null
      const newest = sampleHistory.get(filePath)?.at(-1)
      if (newest?.content === current) return newest.id
      return pushMockSnapshot(filePath, current, new Date())
    },
    async createFile(dirPath, name) {
      const filePath = `${dirPath}/${name}.md`
      sampleDocs[filePath] = NEW_DOC_TEMPLATE
      return filePath
    },
    async deleteFile(filePath) {
      if (sampleFolders.has(filePath)) {
        sampleFolders.delete(filePath)
        const prefix = `${filePath}/`
        for (const folderPath of [...sampleFolders]) {
          if (folderPath.startsWith(prefix)) sampleFolders.delete(folderPath)
        }
        for (const docPath of Object.keys(sampleDocs)) {
          if (docPath.startsWith(prefix)) delete sampleDocs[docPath]
        }
      } else {
        delete sampleDocs[filePath]
        for (const [name, entry] of sampleImages) {
          if (entry.path === filePath) sampleImages.delete(name)
        }
      }
      return { trashed: true }
    },
    async renameFile(oldPath, newName) {
      const dir = oldPath.slice(0, oldPath.lastIndexOf('/'))
      const isFolder = sampleFolders.has(oldPath)
      const newPath = isFolder ? `${dir}/${newName}` : `${dir}/${newName}.md`
      if (newPath !== oldPath && (newPath in sampleDocs || sampleFolders.has(newPath))) {
        throw new Error(`같은 폴더에 "${newName}" ${isFolder ? '폴더가' : '문서가'} 이미 있습니다. 다른 이름을 써 주세요.`)
      }
      return movePathPrefix(oldPath, newPath)
    },
    // Mirrors electron/fileSystem.js's movePath — keeps the same name, just
    // swaps the parent directory. Shares movePathPrefix with renameFile
    // above since both are really "swap this path prefix for a new one,
    // carrying every descendant doc/folder along with it"; only how the new
    // path is built differs (new name vs. new parent).
    async moveFile(sourcePath, destDirPath) {
      if (destDirPath === sourcePath || destDirPath.startsWith(`${sourcePath}/`)) {
        throw new Error('폴더를 자기 자신이나 하위 폴더로 옮길 수 없습니다.')
      }
      const name = sourcePath.slice(sourcePath.lastIndexOf('/') + 1)
      const destPath = `${destDirPath}/${name}`
      if (destPath === sourcePath) return sourcePath
      return movePathPrefix(sourcePath, destPath)
    },
    async createFolder(parentPath, name) {
      const folderPath = `${parentPath}/${name}`
      sampleFolders.add(folderPath)
      return folderPath
    },
    async scanCategories(workspacePath) {
      const prefix = `${workspacePath}/${CATEGORIES_DIR_NAME}/`
      return Object.keys(sampleDocs)
        .filter((p) => p.startsWith(prefix))
        .map((p) => ({ type: 'file', name: p.slice(prefix.length, -DOC_EXT.length), path: p }))
        .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
    },
    async ensureCategoryPage(workspacePath, categoryName) {
      const filePath = `${workspacePath}/${CATEGORIES_DIR_NAME}/${categoryName}${DOC_EXT}`
      if (!(filePath in sampleDocs)) sampleDocs[filePath] = ''
      return filePath
    },
    async scanData(workspacePath) {
      const prefix = `${workspacePath}/${DATA_DIR_NAME}/`
      return Object.keys(sampleDocs)
        .filter((p) => p.startsWith(prefix))
        .map((p) => {
          const rest = p.slice(prefix.length, -DOC_EXT.length)
          const slash = rest.indexOf('/')
          return { type: rest.slice(0, slash), name: rest.slice(slash + 1), path: p }
        })
        .sort((a, b) => a.type.localeCompare(b.type, 'ko') || a.name.localeCompare(b.name, 'ko'))
    },
    async ensureDataEntry(workspacePath, type, name) {
      const filePath = `${workspacePath}/${DATA_DIR_NAME}/${type}/${name}${DOC_EXT}`
      if (!(filePath in sampleDocs)) sampleDocs[filePath] = ''
      return filePath
    },
    // 폴더별 자동 분류 설정 — electron/fileSystem.js 의 readAutoCategory/writeAutoCategory 와 같은 규칙
    // (폴더 안의 숨김 파일, 가장 가까운 윗 폴더의 설정, ownOnly 는 자기 폴더만, 빈 목록은 해제).
    async readAutoCategory(workspacePath, dirPath, ownOnly = false) {
      const keywordsOf = (folder) => {
        try {
          const data = JSON.parse(sampleDocs[`${folder}/${AUTO_CATEGORY_FILE}`] ?? 'null')
          return Array.isArray(data?.keywords) ? data.keywords.filter((k) => typeof k === 'string' && k.trim()) : []
        } catch {
          return []
        }
      }
      if (ownOnly) {
        const keywords = keywordsOf(dirPath)
        return keywords.length > 0 ? { folderPath: dirPath, keywords } : null
      }
      let current = dirPath
      while (current === workspacePath || current.startsWith(`${workspacePath}/`)) {
        const keywords = keywordsOf(current)
        if (keywords.length > 0) return { folderPath: current, keywords }
        if (current === workspacePath) break
        current = current.slice(0, current.lastIndexOf('/'))
      }
      return null
    },
    async writeAutoCategory(folderPath, keywords) {
      const cleaned = [...new Set(keywords.map((k) => String(k).trim()).filter(Boolean))]
      const key = `${folderPath}/${AUTO_CATEGORY_FILE}`
      if (cleaned.length === 0) delete sampleDocs[key]
      else sampleDocs[key] = JSON.stringify({ keywords: cleaned })
    },
    // 폴더별 기본 틀 설정 — electron/fileSystem.js 의 readDefaultTemplate/writeDefaultTemplate 와 같은 규칙
    // (폴더 안의 숨김 파일, 가장 가까운 윗 폴더의 설정, ownOnly 는 자기 폴더만, 빈 이름은 해제).
    async readDefaultTemplate(workspacePath, dirPath, ownOnly = false) {
      const templateOf = (folder) => {
        try {
          const data = JSON.parse(sampleDocs[`${folder}/${DEFAULT_TEMPLATE_FILE}`] ?? 'null')
          return typeof data?.template === 'string' && data.template.trim() ? data.template.trim() : null
        } catch {
          return null
        }
      }
      if (ownOnly) {
        const template = templateOf(dirPath)
        return template ? { folderPath: dirPath, template } : null
      }
      let current = dirPath
      while (current === workspacePath || current.startsWith(`${workspacePath}/`)) {
        const template = templateOf(current)
        if (template) return { folderPath: current, template }
        if (current === workspacePath) break
        current = current.slice(0, current.lastIndexOf('/'))
      }
      return null
    },
    async writeDefaultTemplate(folderPath, templateName) {
      const name = String(templateName ?? '').trim()
      const key = `${folderPath}/${DEFAULT_TEMPLATE_FILE}`
      if (!name) delete sampleDocs[key]
      else sampleDocs[key] = JSON.stringify({ template: name })
    },
    // 폴더별 새 폴더 구성 설정 — electron/fileSystem.js 의 readFolderScaffold/writeFolderScaffold 와 같은 규칙
    // (폴더 안의 숨김 파일, 그 폴더 자신의 설정만, 빈 목록은 해제).
    async readFolderScaffold(folderPath) {
      try {
        const data = JSON.parse(sampleDocs[`${folderPath}/${FOLDER_SCAFFOLD_FILE}`] ?? 'null')
        return Array.isArray(data?.files) ? data.files.filter((n) => typeof n === 'string' && n.trim()).map((n) => n.trim()) : []
      } catch {
        return []
      }
    },
    async readFolderScaffoldContents(folderPath) {
      try {
        const contents = JSON.parse(sampleDocs[`${folderPath}/${FOLDER_SCAFFOLD_FILE}`] ?? 'null')?.contents
        if (!contents || typeof contents !== 'object' || Array.isArray(contents)) return {}
        return Object.fromEntries(Object.entries(contents).filter(([, v]) => typeof v === 'string'))
      } catch {
        return {}
      }
    },
    async writeFolderScaffold(folderPath, files) {
      const cleaned = [...new Set((files ?? []).map((n) => String(n).trim()).filter(Boolean))]
      const key = `${folderPath}/${FOLDER_SCAFFOLD_FILE}`
      if (cleaned.length === 0) delete sampleDocs[key]
      else {
        const all = await this.readFolderScaffoldContents(folderPath)
        const contents = Object.fromEntries(Object.entries(all).filter(([n]) => cleaned.includes(n)))
        sampleDocs[key] = JSON.stringify(Object.keys(contents).length > 0 ? { files: cleaned, contents } : { files: cleaned })
      }
    },
    // 폴더별 순서 목록 파일(_순서.txt) 내용 — electron/fileSystem.js 의 readSnippetOrders 와 같은 모양.
    async readSnippetOrders(workspacePath) {
      const prefix = `${workspacePath}/${SNIPPETS_DIR_NAME}/`
      const suffix = '/_순서.txt'
      const orders = {}
      for (const [p, text] of Object.entries(sampleDocs)) {
        if (!p.startsWith(prefix) || !p.endsWith(suffix)) continue
        const category = p.slice(prefix.length, -suffix.length)
        if (category && !category.includes('/')) orders[category] = text
      }
      return orders
    },
    // 파일 여러 개를 한꺼번에 읽는다(메인의 files:readMany 와 같다). 못 읽은 파일은 null.
    async readFiles(paths) {
      const out = []
      for (const filePath of paths) {
        try {
          out.push(await this.readFile(filePath))
        } catch {
          out.push(null)
        }
      }
      return out
    },
    async scanSnippets(workspacePath) {
      const prefix = `${workspacePath}/${SNIPPETS_DIR_NAME}/`
      return Object.keys(sampleDocs)
        .filter((p) => p.startsWith(prefix) && p.endsWith(DOC_EXT))
        .map((p) => {
          const rest = p.slice(prefix.length, -DOC_EXT.length)
          const slash = rest.indexOf('/')
          return { category: rest.slice(0, slash), title: rest.slice(slash + 1), path: p }
        })
        .sort((a, b) => a.category.localeCompare(b.category, 'ko') || a.title.localeCompare(b.title, 'ko'))
    },
    async findSnippet(workspacePath, category, title) {
      const filePath = `${workspacePath}/${SNIPPETS_DIR_NAME}/${category}/${title}${DOC_EXT}`
      return filePath in sampleDocs ? filePath : null
    },
    async ensureSnippet(workspacePath, category, title) {
      const filePath = `${workspacePath}/${SNIPPETS_DIR_NAME}/${category}/${title}${DOC_EXT}`
      if (!(filePath in sampleDocs)) sampleDocs[filePath] = ''
      return filePath
    },
    async readDict() {
      return sampleDictText
    },
    async updateDict(_workspacePath, change) {
      const { text, added, removed } = applyDictChange(sampleDictText, change)
      sampleDictText = text
      return { added, removed }
    },
    async scanTemplates(workspacePath) {
      const prefix = `${workspacePath}/${TEMPLATES_DIR_NAME}/`
      return Object.keys(sampleDocs)
        .filter((p) => p.startsWith(prefix))
        .map((p) => ({ type: 'file', name: p.slice(prefix.length, -DOC_EXT.length), path: p }))
        .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
    },
    async ensureTemplate(workspacePath, name) {
      const filePath = `${workspacePath}/${TEMPLATES_DIR_NAME}/${name}${DOC_EXT}`
      if (!(filePath in sampleDocs)) sampleDocs[filePath] = ''
      return filePath
    },
    async scanImages() {
      return [...sampleImages.values()]
    },
    async readAudio(_workspacePath, name) {
      const entry = sampleImages.get(name)
      if (entry?.kind !== 'audio') throw new Error(`음악 파일을 찾을 수 없습니다: ${name}`)
      return entry.base64
    },
    async importImage(workspacePath, kind) {
      return new Promise((resolve) => {
        const input = document.createElement('input')
        input.type = 'file'
        input.accept = kind === 'audio' ? '.mp3' : kind === 'image' ? 'image/*' : 'image/*,.mp3'
        input.onchange = () => {
          const file = input.files?.[0]
          if (!file) {
            resolve(null)
            return
          }
          const reader = new FileReader()
          reader.onload = () => {
            const dotIdx = file.name.lastIndexOf('.')
            const ext = dotIdx === -1 ? '' : file.name.slice(dotIdx)
            const baseName = (dotIdx === -1 ? file.name : file.name.slice(0, dotIdx)) || '이미지'
            let name = baseName
            let counter = 1
            while (sampleImages.has(name)) {
              name = `${baseName} (${counter})`
              counter += 1
            }
            const entry = mockMediaEntry(workspacePath, name, ext, reader.result.split(',')[1])
            sampleImages.set(name, entry)
            resolve(entry)
          }
          reader.readAsDataURL(file)
        }
        input.click()
      })
    },
    async importImageData(workspacePath, fileName, base64Data) {
      const dotIdx = fileName.lastIndexOf('.')
      const ext = dotIdx === -1 ? '' : fileName.slice(dotIdx)
      const baseName = (dotIdx === -1 ? fileName : fileName.slice(0, dotIdx)) || '이미지'
      let name = baseName
      let counter = 1
      while (sampleImages.has(name)) {
        name = `${baseName} (${counter})`
        counter += 1
      }
      const entry = mockMediaEntry(workspacePath, name, ext, base64Data)
      sampleImages.set(name, entry)
      return entry
    },
    async renameImage(workspacePath, oldName, newName) {
      const entry = sampleImages.get(oldName)
      if (!entry) throw new Error(`이미지를 찾을 수 없습니다: ${oldName}`)
      const safeName = newName.trim() || oldName
      let name = safeName
      let counter = 1
      while (name !== oldName && sampleImages.has(name)) {
        name = `${safeName} (${counter})`
        counter += 1
      }
      sampleImages.delete(oldName)
      const updated = { ...entry, name, path: `${workspacePath}/${IMAGES_DIR_NAME}/${name}${entry.ext}` }
      sampleImages.set(name, updated)
      return updated
    },
    // No-op in the browser preview — the window-focus desync this works
    // around is a real-Electron/Windows-only bug (see electron/main.js).
    async refocusWindow() {},
    onWatchEvent(callback) {
      watchListeners.add(callback)
      return () => watchListeners.delete(callback)
    },
    // 메뉴 "설정"의 값(정렬 뒤집기, 타자기 스크롤 구역). 브라우저 미리보기에는 메뉴가 없어서 __setSettings 로 직접 바꿔 가며 확인한다.
    async getSettings() {
      return { ...mockSettings }
    },
    onSettingsChanged(callback) {
      settingsListeners.add(callback)
      return () => settingsListeners.delete(callback)
    },
    __setSettings(next) {
      mockSettings = { ...mockSettings, ...next }
      for (const listener of settingsListeners) listener({ ...mockSettings })
    },
    onMenuChooseWorkspace() {
      return () => {}
    },
    onMenuOpenShortcuts() {
      return () => {}
    },
    onMenuOpenDocCheck() {
      return () => {}
    },
    // 브라우저 미리보기에는 메뉴가 없어서 __openLinkCheck() 로 직접 연다.
    // 모바일 접속 창(브라우저 미리보기용 가짜 상태). 실제 서버는 앱(Electron)에서만 켜진다.
    async getMobileStatus() {
      return { enabled: mockMobile.running, running: mockMobile.running, port: mockMobile.port, addresses: [{ ip: '192.168.0.10', url: `http://192.168.0.10:${mockMobile.port}` }], error: '' }
    },
    async setMobileEnabled(enabled) {
      mockMobile.running = enabled === true
      return this.getMobileStatus()
    },
    async setMobilePort(port) {
      const n = Number(port)
      if (!Number.isInteger(n) || n < 1024 || n > 65535) throw new Error('포트는 1024 ~ 65535 사이의 숫자여야 합니다')
      mockMobile.port = n
      return this.getMobileStatus()
    },
    async getMobileToken() {
      return mockMobile.token
    },
    async newMobileToken() {
      mockMobile.token = 'f'.repeat(48)
      return mockMobile.token
    },
    onMenuOpenMobileAccess(callback) {
      mobileOpenListeners.add(callback)
      return () => mobileOpenListeners.delete(callback)
    },
    __openMobileAccess() {
      for (const listener of mobileOpenListeners) listener()
    },
    onMenuOpenLinkCheck(callback) {
      linkCheckOpenListeners.add(callback)
      return () => linkCheckOpenListeners.delete(callback)
    },
    __openLinkCheck() {
      for (const listener of linkCheckOpenListeners) listener()
    },
    // 브라우저 미리보기에는 메뉴가 없어서 __openDocHistory() 로 직접 연다(__setSettings 와 같은 방식).
    onMenuOpenDocHistory(callback) {
      historyOpenListeners.add(callback)
      return () => historyOpenListeners.delete(callback)
    },
    __openDocHistory() {
      for (const listener of historyOpenListeners) listener()
    },
    onBeforeClose() {
      return () => {}
    },
    answerBeforeClose() {},
    onMenuOpenSnippetLoad() {
      return () => {}
    },
    __isMock: true,
  }
}

export function getApi() {
  if (typeof window !== 'undefined' && window.api) return window.api
  // 폰 브라우저: PC 의 내장 서버에서 읽기 전용으로 받는다(lib/httpApi.js).
  if (usesHttpApi()) {
    if (!getApi._http) {
      getApi._http = createHttpApi({
        getToken: getStoredToken,
        onUnauthorized: () => {
          clearStoredToken()
          window.location.reload()
        },
      })
    }
    return getApi._http
  }
  if (!getApi._mock) getApi._mock = createMockApi()
  return getApi._mock
}
