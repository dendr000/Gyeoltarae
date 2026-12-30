// File-system helpers for the workspace tree: scanning, CRUD on .md documents.
import fs from 'node:fs'
import path from 'node:path'
import { decodeFileNameChars, encodeFileNameChars } from '../shared/fileNameChars.js'
import { writeFileWhole } from './atomicWrite.js'

const IGNORED_DIRS = new Set(['.git', 'node_modules', '.wikidesk-trash'])
const DOC_EXT = '.md'

// Windows forbids these in a single path segment (plus C0 control chars) —
// without this, naming a document e.g. "질문?" or "부제: 이야기" (both
// completely ordinary things to type) throws deep inside fs.writeFileSync/
// mkdirSync/renameSync with no handling anywhere between here and the UI,
// so the create/rename just silently does nothing from the user's side.
// Replacing instead of rejecting means the operation still succeeds.
// 상용구 제목은 이 규칙이 아니라 아래 %XX 인코딩을 쓰므로 이 정규식은 그쪽에서만 쓴다.
const ILLEGAL_FILENAME_CHARS_RE = /[<>:"/\\|?*\x00-\x1f]/g

// 못 쓰는 글자는 모양이 같은 전각 글자로 저장한다(":" -> "：", "/" -> "／" ...). 앱에 보여 줄 때는 scan* 함수들이
// decodeFileNameChars 로 원래 글자로 되돌린다(shared/fileNameChars.js). 예전에는 전부 "_" 로 바꿔서 되돌릴 수 없었다.
function sanitizeFileNameSegment(segment) {
  return encodeFileNameChars(segment).trim()
}

// For a plain file/folder name, where "/" is never meaningful.
function sanitizeFileName(name, fallback) {
  return sanitizeFileNameSegment(name ?? '') || fallback
}

// For a 분류/틀 name specifically, where "/" IS meaningful — 분류 for
// buildAutoCategoryNames' hierarchical names like "포켓몬스터/전국도감",
// 틀 for namu wiki-style sub-template names like "포켓몬스터/타입" (real
// namu wiki templates are routinely organized this way). Sanitize each
// segment but keep the slashes as real path separators.
function sanitizeCategoryName(name, fallback) {
  const cleaned = (name ?? '')
    .split('/')
    .map(sanitizeFileNameSegment)
    .filter(Boolean)
    .join('/')
  return cleaned || fallback
}

// 분류(category) page files live here instead of the regular workspace
// tree, so they get their own space in the sidebar rather than being mixed
// in among normal documents. Dot-prefixed, so scanTree's own "hide dotfiles"
// rule already keeps it out of the regular file tree for free.
export const CATEGORIES_DIR_NAME = '.wikidesk-categories'

// 자료(reusable data — moves, abilities, etc.) entries live here, one level
// deeper than categories: <워크스페이스>/.wikidesk-data/<유형>/<이름>.md.
// Same reasoning as categories — dot-prefixed so it's hidden from the
// regular tree and gets its own "자료" space in the sidebar instead.
export const DATA_DIR_NAME = '.wikidesk-data'

// 틀(template) documents live here, flat like categories — same reasoning:
// hidden from the regular tree, own "틀" space in the sidebar.
export const TEMPLATES_DIR_NAME = '.wikidesk-templates'

// 파일(image) uploads live here, flat like categories/templates — hidden
// from the regular tree, own "이미지" space in the sidebar. Unlike
// categories/data/templates (plain .md text), these are real binary image
// files copied in from wherever the user picked them.
export const IMAGES_DIR_NAME = '.wikidesk-images'

const IMAGE_MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
}

export const IMAGE_EXTENSIONS = Object.keys(IMAGE_MIME_TYPES)

// 음악도 이미지와 같은 공간에 두고 같은 문법([[파일:이름]])으로 쓴다. 이미지와 달리 목록에는 내용을 싣지 않고, 재생할 때 그 파일만 읽는다(readAudio).
export const AUDIO_EXTENSIONS = ['.mp3']

const isAudioExt = (ext) => AUDIO_EXTENSIONS.includes(ext.toLowerCase())
const isMediaFile = (entry) => entry.isFile() && [...IMAGE_EXTENSIONS, ...AUDIO_EXTENSIONS].includes(path.extname(entry.name).toLowerCase())

function isDocFile(name) {
  return name.toLowerCase().endsWith(DOC_EXT)
}

export function scanTree(dirPath) {
  function walk(currentPath) {
    const entries = fs.readdirSync(currentPath, { withFileTypes: true })
    const nodes = []
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      const fullPath = path.join(currentPath, entry.name)
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue
        nodes.push({
          type: 'dir',
          name: decodeFileNameChars(entry.name),
          path: fullPath,
          children: walk(fullPath),
        })
      } else if (entry.isFile() && isDocFile(entry.name)) {
        nodes.push({
          type: 'file',
          name: decodeFileNameChars(entry.name.slice(0, -DOC_EXT.length)),
          path: fullPath,
        })
      }
    }
    // Directories first, then files, both alphabetical (locale-aware for Korean).
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1
      return a.name.localeCompare(b.name, 'ko')
    })
    return nodes
  }
  return walk(dirPath)
}

export function readDoc(filePath) {
  return fs.readFileSync(filePath, 'utf-8')
}

// Every new document starts with just an empty 분류 tag ready to be filled
// in — no auto [목차]/"개요" heading (문서 대부분이 소제목 하나짜리로 끝나는
// 경우가 많아서, 안 쓸 때가 더 많은 틀을 기본으로 깔아두지 않음).
const NEW_DOC_TEMPLATE = '[[분류:]]\n'

export function createDoc(dirPath, name) {
  const safeName = sanitizeFileName(name, '새 문서')
  let filePath = path.join(dirPath, `${safeName}${DOC_EXT}`)
  let counter = 1
  while (fs.existsSync(filePath)) {
    filePath = path.join(dirPath, `${safeName} (${counter})${DOC_EXT}`)
    counter += 1
  }
  fs.writeFileSync(filePath, NEW_DOC_TEMPLATE, 'utf-8')
  return filePath
}

export function createFolder(dirPath, name) {
  const safeName = sanitizeFileName(name, '새 폴더')
  let folderPath = path.join(dirPath, safeName)
  let counter = 1
  while (fs.existsSync(folderPath)) {
    folderPath = path.join(dirPath, `${safeName} (${counter})`)
    counter += 1
  }
  fs.mkdirSync(folderPath, { recursive: true })
  return folderPath
}

// 두 경로가 디스크의 같은 것인가. Windows 에서 대소문자만 다른 이름은 같은 것을 가리킨다.
export function isSameEntry(a, b) {
  const [x, y] = [a, b].map((p) => fs.statSync(p, { bigint: true }))
  return x.dev === y.dev && x.ino === y.ino
}

// 같은 폴더에 그 이름이 이미 있으면 바꾸지 않고 오류를 낸다(renameSync 는 있던 문서를 말없이 덮는다). 자기 이름의 대소문자만 바꾸는 것은 된다.
export function renamePath(oldPath, newName) {
  const dir = path.dirname(oldPath)
  const isDoc = fs.statSync(oldPath).isFile()
  const currentName = isDoc ? path.basename(oldPath, DOC_EXT) : path.basename(oldPath)
  const safeName = sanitizeFileName(newName, currentName)
  const newPath = path.join(dir, isDoc ? `${safeName}${DOC_EXT}` : safeName)
  if (fs.existsSync(newPath) && !isSameEntry(oldPath, newPath)) {
    throw new Error(`같은 폴더에 "${decodeFileNameChars(safeName)}" ${isDoc ? '문서가' : '폴더가'} 이미 있습니다. 다른 이름을 써 주세요.`)
  }
  fs.renameSync(oldPath, newPath)
  return newPath
}

// Moves a file/folder to a different parent directory, keeping its own name
// (and, for a file, its real on-disk extension) as-is — a plain
// fs.renameSync across directories, same as renamePath uses within one.
// Guards against dropping a folder into itself or one of its own
// descendants (fs.renameSync would otherwise throw a confusing ENOTEMPTY/
// EINVAL, or on some platforms silently corrupt the tree), and — same
// reasoning as createFolder/createDoc — avoids clobbering an existing
// same-named entry at the destination by appending " (2)", " (3)", etc.
// instead of failing outright.
export function movePath(sourcePath, destDirPath) {
  const resolvedSource = path.resolve(sourcePath)
  const resolvedDest = path.resolve(destDirPath)
  if (resolvedDest === resolvedSource || resolvedDest.startsWith(`${resolvedSource}${path.sep}`)) {
    throw new Error('폴더를 자기 자신이나 하위 폴더로 옮길 수 없습니다.')
  }
  const name = path.basename(sourcePath)
  if (path.dirname(resolvedSource) === resolvedDest) return sourcePath
  const ext = path.extname(name)
  const stem = ext ? name.slice(0, -ext.length) : name
  let destPath = path.join(destDirPath, name)
  let counter = 1
  while (fs.existsSync(destPath)) {
    counter += 1
    destPath = path.join(destDirPath, `${stem} (${counter})${ext}`)
  }
  fs.renameSync(sourcePath, destPath)
  return destPath
}

export function categoriesDirPath(workspacePath) {
  return path.join(workspacePath, CATEGORIES_DIR_NAME)
}

// Every category page that already has a real file, for the sidebar's
// dedicated 분류 space and for rebuilding the category index. Category
// names can be hierarchical (e.g. "포켓몬스터/전국도감" — see
// workFolder.js's buildAutoCategoryNames), so this has to walk
// subdirectories too, not just list the top level — a page's name is
// reconstructed from its path relative to this root (slashes and all),
// the same shape buildAutoCategoryNames produces.
export function scanCategoryPages(workspacePath) {
  const root = categoriesDirPath(workspacePath)
  if (!fs.existsSync(root)) return []
  const results = []
  function walk(dir, relSegments) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(fullPath, [...relSegments, decodeFileNameChars(entry.name, { keepSlash: true })])
      } else if (entry.isFile() && isDocFile(entry.name)) {
        const name = [...relSegments, decodeFileNameChars(entry.name.slice(0, -DOC_EXT.length), { keepSlash: true })].join('/')
        results.push({ type: 'file', name, path: fullPath })
      }
    }
  }
  walk(root, [])
  return results.sort((a, b) => a.name.localeCompare(b.name, 'ko'))
}

// Get-or-create: a category has at most one page, keyed by its name, so
// re-requesting an existing category's page returns that same file instead
// of creating a "(1)" duplicate the way createDoc does for regular docs.
// mkdir targets the file's own parent (not just categoriesDirPath) since a
// hierarchical name like "포켓몬스터/전국도감" needs that "포켓몬스터"
// subfolder to exist first — without this, creating a description page for
// any nested category threw ENOENT.
export function ensureCategoryPage(workspacePath, categoryName) {
  const dir = categoriesDirPath(workspacePath)
  const safeName = sanitizeCategoryName(categoryName, '새 분류')
  const filePath = path.join(dir, `${safeName}${DOC_EXT}`)
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, '', 'utf-8')
  }
  return filePath
}

export function dataDirPath(workspacePath) {
  return path.join(workspacePath, DATA_DIR_NAME)
}

// Every data entry across every 유형 subfolder, for the sidebar's "자료"
// space and for rebuilding the data index.
export function scanDataEntries(workspacePath) {
  const root = dataDirPath(workspacePath)
  if (!fs.existsSync(root)) return []
  const entries = []
  for (const typeEntry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!typeEntry.isDirectory()) continue
    const typeDir = path.join(root, typeEntry.name)
    for (const fileEntry of fs.readdirSync(typeDir, { withFileTypes: true })) {
      if (!fileEntry.isFile() || !isDocFile(fileEntry.name)) continue
      entries.push({
        type: decodeFileNameChars(typeEntry.name, { keepSlash: true }),
        name: decodeFileNameChars(fileEntry.name.slice(0, -DOC_EXT.length), { keepSlash: true }),
        path: path.join(typeDir, fileEntry.name),
      })
    }
  }
  entries.sort((a, b) => a.type.localeCompare(b.type, 'ko') || a.name.localeCompare(b.name, 'ko'))
  return entries
}

// Get-or-create, keyed by (유형, 이름) — same "no (1) duplicates" reasoning
// as ensureCategoryPage.
export function ensureDataEntry(workspacePath, type, name) {
  const safeType = sanitizeFileName(type, '분류없음')
  const safeName = sanitizeFileName(name, '새 자료')
  const dir = path.join(dataDirPath(workspacePath), safeType)
  fs.mkdirSync(dir, { recursive: true })
  const filePath = path.join(dir, `${safeName}${DOC_EXT}`)
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, '', 'utf-8')
  }
  return filePath
}

// 상용구(text-expansion snippet) documents live here, one level deeper than
// categories, same shape as 자료: <워크스페이스>/.wikidesk-snippets/
// <카테고리>/<제목>.md — a snippet's file content IS the text it expands
// to (may contain a `{#}` cursor-placement marker, and/or any normal wiki
// markup, which just renders normally once inserted into a document).
// Same "카테고리/제목 조합 키" reasoning as 자료's "유형/이름" — the same
// title can exist in different categories as unrelated snippets.
export const SNIPPETS_DIR_NAME = '.wikidesk-snippets'

export function snippetsDirPath(workspacePath) {
  return path.join(workspacePath, SNIPPETS_DIR_NAME)
}

// Every snippet across every category subfolder, for the sidebar's "상용구"
// space and for rebuilding the snippet index. Structurally identical to
// scanDataEntries — see its own comment for why the shape has to be this.
// 파일 여러 개를 한꺼번에 읽는다(IPC 한 번). 못 읽은 파일은 null 이다. 파일마다 화면과 IPC 를 주고받으면 수천 개일 때 메인 프로세스가 계속 바빠 창이
// "응답 없음"이 되고, 반대로 수천 개를 한 번에 읽으면 그동안 메인이 통째로 멈춘다(처음 읽는 파일은 개당 수 ms) — 화면이 100개 안팎씩 나눠 부른다.
export function readManyFiles(paths) {
  return paths.map((filePath) => {
    try {
      return readDoc(filePath)
    } catch {
      return null
    }
  })
}

export function scanSnippets(workspacePath) {
  const root = snippetsDirPath(workspacePath)
  if (!fs.existsSync(root)) return []
  const entries = []
  for (const catEntry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!catEntry.isDirectory()) continue
    const catDir = path.join(root, catEntry.name)
    for (const fileEntry of fs.readdirSync(catDir, { withFileTypes: true })) {
      if (!fileEntry.isFile() || !isDocFile(fileEntry.name)) continue
      entries.push({
        category: decodeFileNameChars(catEntry.name, { keepSlash: true }),
        title: decodeSnippetFileName(fileEntry.name.slice(0, -DOC_EXT.length)),
        path: path.join(catDir, fileEntry.name),
      })
    }
  }
  entries.sort((a, b) => a.category.localeCompare(b.category, 'ko') || a.title.localeCompare(b.title, 'ko'))
  return entries
}

// 폴더별 "자동 분류" 설정 — 새 문서를 만들 때 폴더·문서 이름에서 읽어들일 글자 목록. 그 폴더 안의 숨김
// 파일 하나에 { "keywords": [...] } 로 저장해서, 폴더를 옮기거나 이름을 바꿔도 설정이 같이 따라간다.
// 읽는 규칙과 분류로 바꾸는 규칙은 src/lib/autoCategory.js(파일 이름도 같아야 하며 시험이 확인한다).
export const AUTO_CATEGORY_FILE_NAME = '.wikidesk-auto-category.json'

// 폴더 하나의 설정 파일에서 글자 목록을 읽는다. 파일이 없거나 망가졌거나 모양이 틀리면 빈 목록.
function readKeywordsOf(folderPath) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(folderPath, AUTO_CATEGORY_FILE_NAME), 'utf-8'))
    if (!Array.isArray(data?.keywords)) return []
    return data.keywords.filter((k) => typeof k === 'string' && k.trim()).map((k) => k.trim())
  } catch {
    return []
  }
}

// 문서를 만들 폴더(dirPath)에서 위로 올라가며 설정이 있는 가장 가까운 폴더를 찾는다 — { folderPath,
// keywords } 또는 null. 워크스페이스 밖으로는 올라가지 않는다. 여러 겹이면 가장 가까운 것 하나만(합치지
// 않음). ownOnly 이면 올라가지 않고 그 폴더 자신의 설정만 본다(설정 창에서 자기 설정을 보여 줄 때).
export function readAutoCategory(workspacePath, dirPath, ownOnly = false) {
  if (ownOnly) {
    const keywords = readKeywordsOf(dirPath)
    return keywords.length > 0 ? { folderPath: dirPath, keywords } : null
  }
  const root = path.resolve(workspacePath)
  let current = path.resolve(dirPath)
  for (;;) {
    const rel = path.relative(root, current)
    if (rel.startsWith('..') || path.isAbsolute(rel)) return null
    const keywords = readKeywordsOf(current)
    if (keywords.length > 0) return { folderPath: current, keywords }
    if (current === root) return null
    const parent = path.dirname(current)
    if (parent === current) return null
    current = parent
  }
}

// 설정을 쓴다. 정리(앞뒤 공백·빈 항목·중복 제거)한 목록이 비면 설정 파일을 지워서 자동 분류를 해제한다.
export function writeAutoCategory(folderPath, keywords) {
  const cleaned = [...new Set(keywords.map((k) => String(k).trim()).filter(Boolean))]
  const file = path.join(folderPath, AUTO_CATEGORY_FILE_NAME)
  if (cleaned.length === 0) {
    fs.rmSync(file, { force: true })
    return
  }
  writeFileWhole(file, `${JSON.stringify({ keywords: cleaned }, null, 2)}\n`)
}

// 폴더별 "기본 틀" 설정 — 새 문서를 만들 때 자동으로 고를 글양식(틀) 이름. 그 폴더 안의 숨김 파일 하나에
// { "template": "틀 이름" } 로 저장해서, 폴더를 옮기거나 이름을 바꿔도 설정이 같이 따라간다. 읽는 규칙(가장 가까운
// 윗 폴더의 설정, 여러 겹이면 하나만)은 자동 분류와 같다. 우선순위와 이름은 src/lib/defaultTemplate.js(파일 이름도 같아야
// 하며 시험이 확인한다).
export const DEFAULT_TEMPLATE_FILE_NAME = '.wikidesk-default-template.json'

// 폴더 하나의 설정 파일에서 틀 이름을 읽는다. 파일이 없거나 망가졌거나 모양이 틀리면 null.
function readTemplateNameOf(folderPath) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(folderPath, DEFAULT_TEMPLATE_FILE_NAME), 'utf-8'))
    return typeof data?.template === 'string' && data.template.trim() ? data.template.trim() : null
  } catch {
    return null
  }
}

// 문서를 만들 폴더(dirPath)에서 위로 올라가며 기본 틀이 설정된 가장 가까운 폴더를 찾는다 — { folderPath, template }
// 또는 null. 워크스페이스 밖으로는 올라가지 않는다. ownOnly 이면 올라가지 않고 그 폴더 자신의 설정만 본다.
export function readDefaultTemplate(workspacePath, dirPath, ownOnly = false) {
  if (ownOnly) {
    const template = readTemplateNameOf(dirPath)
    return template ? { folderPath: dirPath, template } : null
  }
  const root = path.resolve(workspacePath)
  let current = path.resolve(dirPath)
  for (;;) {
    const rel = path.relative(root, current)
    if (rel.startsWith('..') || path.isAbsolute(rel)) return null
    const template = readTemplateNameOf(current)
    if (template) return { folderPath: current, template }
    if (current === root) return null
    const parent = path.dirname(current)
    if (parent === current) return null
    current = parent
  }
}

// 설정을 쓴다. 이름이 비면(앞뒤 공백 제외) 설정 파일을 지워서 기본 틀을 해제한다.
export function writeDefaultTemplate(folderPath, templateName) {
  const name = String(templateName ?? '').trim()
  const file = path.join(folderPath, DEFAULT_TEMPLATE_FILE_NAME)
  if (!name) {
    fs.rmSync(file, { force: true })
    return
  }
  writeFileWhole(file, `${JSON.stringify({ template: name }, null, 2)}\n`)
}

// 폴더별 "새 폴더 구성" 설정 — 그 폴더 안에 하위 폴더를 만들 때 새 폴더 안에 자동으로 만들 문서 이름 목록. 그 폴더
// 안의 숨김 파일 하나에 { "files": [...] } 로 저장한다. 윗 폴더로 올라가며 찾지 않고 그 폴더 자신의 설정만 읽는다
// (설정 폴더 바로 아래에 만드는 폴더에만 적용). 규칙과 이름은 src/lib/folderScaffold.js(파일 이름도 같아야 하며 시험이 확인한다).
export const FOLDER_SCAFFOLD_FILE_NAME = '.wikidesk-folder-scaffold.json'

// 설정 파일에서 문서 이름 목록을 읽는다. 파일이 없거나 망가졌거나 모양이 틀리면 빈 목록. 문자열이 아닌 항목·빈 항목은 버린다.
export function readFolderScaffold(folderPath) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(folderPath, FOLDER_SCAFFOLD_FILE_NAME), 'utf-8'))
    if (!Array.isArray(data?.files)) return []
    return data.files.filter((n) => typeof n === 'string' && n.trim()).map((n) => n.trim())
  } catch {
    return []
  }
}

// 설정 파일의 "contents"(문서 이름 -> 그 문서의 시작 글). 적힌 문서는 기본 분류 줄 대신 이 글로 시작한다(빈 글이면 빈 문서).
// 없거나 망가졌으면 빈 객체. 글이 아닌 값은 버린다.
export function readFolderScaffoldContents(folderPath) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(folderPath, FOLDER_SCAFFOLD_FILE_NAME), 'utf-8'))
    const contents = data?.contents
    if (!contents || typeof contents !== 'object' || Array.isArray(contents)) return {}
    return Object.fromEntries(Object.entries(contents).filter(([, v]) => typeof v === 'string'))
  } catch {
    return {}
  }
}

// 설정을 쓴다. 목록이 비면 설정 파일을 지워서 해제한다. 이름이 남아 있는 문서의 시작 글(contents)은 그대로 둔다.
export function writeFolderScaffold(folderPath, files) {
  const cleaned = [...new Set((files ?? []).map((n) => String(n).trim()).filter(Boolean))]
  const file = path.join(folderPath, FOLDER_SCAFFOLD_FILE_NAME)
  if (cleaned.length === 0) {
    fs.rmSync(file, { force: true })
    return
  }
  const contents = Object.fromEntries(Object.entries(readFolderScaffoldContents(folderPath)).filter(([n]) => cleaned.includes(n)))
  const data = Object.keys(contents).length > 0 ? { files: cleaned, contents } : { files: cleaned }
  writeFileWhole(file, `${JSON.stringify(data, null, 2)}\n`)
}

// 각 상용구 폴더의 순서 목록 파일(추천 팝업의 후보 순서를 정함)의 내용 — { 폴더 이름: 글 }. 파일이 없는
// 폴더는 키가 없다. 규칙과 해석은 src/lib/snippetOrder.js(파일 이름도 같아야 하며 시험이 확인한다).
// 여기서는 읽기만 한다: 렌더러가 없는 파일을 읽으려 하면 IPC 오류가 쌓이므로 존재를 확인하고 읽는 건
// 메인 쪽이 맡는다. 패키징된 앱에는 src 가 들어가지 않아서 해석 코드를 가져다 쓸 수 없는 것도 이유.
export const SNIPPET_ORDER_FILE_NAME = '_순서.txt'

export function readSnippetOrders(workspacePath) {
  const root = snippetsDirPath(workspacePath)
  const orders = {}
  if (!fs.existsSync(root)) return orders
  for (const catEntry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!catEntry.isDirectory()) continue
    const orderPath = path.join(root, catEntry.name, SNIPPET_ORDER_FILE_NAME)
    if (fs.existsSync(orderPath)) orders[decodeFileNameChars(catEntry.name, { keepSlash: true })] = fs.readFileSync(orderPath, 'utf-8')
  }
  return orders
}

// 상용구는 "단축어 = 파일 이름"이라 단축어에 Windows 파일 이름에 못 쓰는 글자
// (* ? : / \ " < > | 와 제어 문자)가 들어갈 수 있다 — 예: "*" 를 "※" 로 바꾸는 상용구. 다른
// 이름들처럼 그 글자를 "_" 로 바꿔 저장하면(sanitizeFileName) 읽을 때 되돌릴 방법이 없어서
// 단축어가 "_" 로 보이고, 서로 다른 단축어("*" 와 "?")가 같은 "_.md" 로 겹쳐 앞의 것을 덮어쓰기까지
// 했다. 그래서 상용구만 되돌릴 수 있는 방식으로 인코딩한다: 못 쓰는 글자와 "%" 자신을
// "%XX"(아스키 코드 16진수 두 자리)로 바꿔 저장하고, 읽을 때 같은 규칙으로 되돌린다. "%" 도
// 인코딩하므로 단축어가 우연히 "%2A" 모양이어도 "*" 로 잘못 읽히지 않는다. 이미 "_.md" 같은
// 예전 방식으로 저장된 파일은 "%XX" 가 없으니 읽을 때 그대로 "_" 단축어로 남는다(호환).
//
// 대소문자도 같은 문제가 있다. Windows 는 "MYSQL.md" 와 "mysql.md" 를 같은 파일로 취급해서
// "mysql" 을 등록하면 이미 있는 "MYSQL" 상용구의 파일을 열어 내용을 덮어썼다(둘을 따로 등록할 수
// 없었음). 그래서 같은 폴더에 대소문자만 다른 이름이 이미 있을 때만, 새 상용구의 영문자 전부를
// "%XX"(유니코드 영문자는 "%uXXXX")로 인코딩한 이름으로 저장한다 — 영문자가 글자 그대로는 안
// 남고(16진수 표기만 대문자로 통일해 씀) "%" 자신도 항상 "%25" 로 인코딩되므로, 일반 이름이나
// 다른 인코딩 이름과 대소문자만 달라서 겹치는 일이 없다. 평소에는 이름을 그대로 쓰므로 예전
// 파일과 호환되고, 읽을 때는 같은 규칙으로 되돌린다.
const SNIPPET_NAME_UNESCAPE_RE = /%(25|2A|3F|3A|2F|5C|22|3C|3E|7C|[01][0-9A-F]|[46][1-9A-F]|[57][0-9A]|u[0-9A-F]{4})/g
const CASED_LETTER_RE = /[\p{Lu}\p{Ll}\p{Lt}]/gu

function encodeSnippetFileName(title, encodeLetters = false) {
  const hex = (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`
  const letterHex = (ch) => {
    const code = ch.codePointAt(0)
    if (code > 0xffff) return ch // 이 범위의 대소문자 글자는 인코딩하지 않음(실사용 거의 없음)
    return code < 0x80 ? hex(ch) : `%u${code.toString(16).toUpperCase().padStart(4, '0')}`
  }
  // "%" 를 먼저 — 뒤 단계가 만드는 "%2A" 같은 결과의 "%" 까지 다시 인코딩하면 안 되므로.
  // 영문자 인코딩은 못 쓰는 글자 인코딩보다 앞 — 뒤 단계가 만든 "%2A" 의 "A" 를 다시 건드리지 않게.
  let name = (title ?? '').replace(/%/g, hex)
  if (encodeLetters) name = name.replace(CASED_LETTER_RE, letterHex)
  return name.replace(ILLEGAL_FILENAME_CHARS_RE, hex).trim()
}

function decodeSnippetFileName(name) {
  return name.replace(SNIPPET_NAME_UNESCAPE_RE, (_m, code) =>
    String.fromCharCode(parseInt(code.startsWith('u') ? code.slice(1) : code, 16)),
  )
}

// (카테고리, 제목) 상용구가 있을 수 있는 자리: 폴더, 평소 파일 이름, 위 설명의 영문자 인코딩 파일 이름.
function snippetLocation(workspacePath, category, title) {
  return {
    dir: path.join(snippetsDirPath(workspacePath), sanitizeFileName(category, '공통')),
    plainName: `${encodeSnippetFileName(title) || '새 상용구'}${DOC_EXT}`,
    encodedName: `${encodeSnippetFileName(title, true) || '새 상용구'}${DOC_EXT}`,
  }
}

// 이미 있는 상용구의 파일 경로. 없으면 null(아무것도 만들지 않는다). 덮어쓰기 전에 있는지 보는 데 쓴다.
export function findSnippet(workspacePath, category, title) {
  const { dir, plainName, encodedName } = snippetLocation(workspacePath, category, title)
  if (!fs.existsSync(dir)) return null
  // readdir 는 저장된 그대로의 대소문자로 돌려주므로 정확한 이름 비교가 된다.
  const existing = fs.readdirSync(dir)
  const fileName = [plainName, encodedName].find((name) => existing.includes(name))
  return fileName ? path.join(dir, fileName) : null
}

// Get-or-create, keyed by (카테고리, 제목) — same "no (1) duplicates"
// reasoning as ensureDataEntry. 같은 제목의 파일이 이미 있으면 그 파일을 돌려주고, 새로 만들 때만 대소문자 충돌을 피한다.
export function ensureSnippet(workspacePath, category, title) {
  const found = findSnippet(workspacePath, category, title)
  if (found) return found
  const { dir, plainName, encodedName } = snippetLocation(workspacePath, category, title)
  fs.mkdirSync(dir, { recursive: true })
  const lowerPlain = plainName.toLowerCase()
  const fileName = fs.readdirSync(dir).some((name) => name.toLowerCase() === lowerPlain) ? encodedName : plainName
  fs.writeFileSync(path.join(dir, fileName), '', 'utf-8')
  return path.join(dir, fileName)
}

// 고유명사 사전 — a single flat file, one "원문(한자)" pair per line (same
// shape namu wiki/Galpi-style bulk-add already uses, adopted here as the
// storage format too so there's exactly one format to learn, and so
// copy-pasting an existing bulk list — from Galpi or anywhere else —
// straight into this file works with zero reformatting). Duplicate 원문
// lines are meaningful (homophones/multiple readings), not an error.
export const DICT_DIR_NAME = '.wikidesk-dict'
const DICT_FILE_NAME = '사전.txt'

export function dictFilePath(workspacePath) {
  return path.join(workspacePath, DICT_DIR_NAME, DICT_FILE_NAME)
}

export function readDictFile(workspacePath) {
  const filePath = dictFilePath(workspacePath)
  if (!fs.existsSync(filePath)) return ''
  return fs.readFileSync(filePath, 'utf-8')
}

export function templatesDirPath(workspacePath) {
  return path.join(workspacePath, TEMPLATES_DIR_NAME)
}

// Every template that already has a real file, for the sidebar's dedicated
// 틀 space and for rebuilding the template index. Recursive (like
// scanCategoryPages) so a hierarchical name like "포켓몬스터/타입" —
// namu wiki routinely organizes templates this way — is actually found;
// this used to be a flat readdirSync, which meant such a template's file
// could be created but would never show up anywhere in the app.
export function scanTemplates(workspacePath) {
  const root = templatesDirPath(workspacePath)
  if (!fs.existsSync(root)) return []
  const results = []
  function walk(dir, relSegments) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(fullPath, [...relSegments, decodeFileNameChars(entry.name, { keepSlash: true })])
      } else if (entry.isFile() && isDocFile(entry.name)) {
        const name = [...relSegments, decodeFileNameChars(entry.name.slice(0, -DOC_EXT.length), { keepSlash: true })].join('/')
        results.push({ type: 'file', name, path: fullPath })
      }
    }
  }
  walk(root, [])
  return results.sort((a, b) => a.name.localeCompare(b.name, 'ko'))
}

// Get-or-create, keyed by name — same "no (1) duplicates" reasoning as
// ensureCategoryPage. sanitizeCategoryName (not sanitizeFileName) so "/" in
// a name like "포켓몬스터/타입" is kept as a real subfolder separator
// instead of being replaced with "_"; mkdir targets the file's own parent
// for the same reason ensureCategoryPage does.
export function ensureTemplate(workspacePath, name) {
  const dir = templatesDirPath(workspacePath)
  const safeName = sanitizeCategoryName(name, '새 틀')
  const filePath = path.join(dir, `${safeName}${DOC_EXT}`)
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, '', 'utf-8')
  }
  return filePath
}

export function imagesDirPath(workspacePath) {
  return path.join(workspacePath, IMAGES_DIR_NAME)
}

function imageMimeType(ext) {
  return IMAGE_MIME_TYPES[ext.toLowerCase()] ?? 'application/octet-stream'
}

function toDataUrl(filePath) {
  const buffer = fs.readFileSync(filePath)
  return `data:${imageMimeType(path.extname(filePath))};base64,${buffer.toString('base64')}`
}

// 등록된 파일 하나를 화면에 넘기는 모양: 이미지는 내용(dataUrl)까지, 음악은 kind: 'audio' 표시만.
function mediaEntry(filePath) {
  const ext = path.extname(filePath)
  const entry = { name: decodeFileNameChars(path.basename(filePath, ext)), ext, path: filePath }
  return isAudioExt(ext) ? { ...entry, kind: 'audio' } : { ...entry, dataUrl: toDataUrl(filePath) }
}

// Every registered image, read eagerly as a data URL so [[파일:이름]] can be
// resolved synchronously anywhere it's used across the workspace — same
// "index built once, reused everywhere" approach as docIndex/dataIndex, just
// holding encoded binary content instead of wiki text. Fine at the scale a
// single-user local wiki's image set actually reaches; not meant to scale to
// hundreds of large images.
export function scanImages(workspacePath) {
  const dir = imagesDirPath(workspacePath)
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter(isMediaFile)
    .map((entry) => mediaEntry(path.join(dir, entry.name)))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
}

// 등록된 음악 하나의 내용(base64). 이름으로만 찾으므로 이미지 공간 밖의 파일은 읽을 수 없다. 앱 창과 폰이 같이 쓴다.
export async function readAudio(workspacePath, name) {
  const dir = imagesDirPath(workspacePath)
  const entries = await fs.promises.readdir(dir, { withFileTypes: true })
  const match = entries.find((entry) => entry.isFile() && isAudioExt(path.extname(entry.name)) && decodeFileNameChars(path.basename(entry.name, path.extname(entry.name))) === name)
  if (!match) throw new Error(`음악 파일을 찾을 수 없습니다: ${name}`)
  return (await fs.promises.readFile(path.join(dir, match.name))).toString('base64')
}

// Shared "no (1) duplicates unless the name's actually taken" numbering —
// used everywhere a new image filename needs to be picked (import, drag &
// drop, rename). `keepPath`, when given, is excluded from the collision
// check since renaming a file to its own current name isn't a collision.
// [[파일:이름]] 에는 확장자가 없으므로 확장자가 달라도(노래.png 와 노래.mp3) 이름이 같으면 겹친 것으로 본다.
function nextAvailableImagePath(dir, baseName, ext, keepPath) {
  const taken = new Set(
    fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => isMediaFile(entry) && path.join(dir, entry.name) !== keepPath)
      .map((entry) => path.basename(entry.name, path.extname(entry.name)).toLowerCase()),
  )
  let destPath = path.join(dir, `${baseName}${ext}`)
  let counter = 1
  while (destPath !== keepPath && (taken.has(path.basename(destPath, ext).toLowerCase()) || fs.existsSync(destPath))) {
    destPath = path.join(dir, `${baseName} (${counter})${ext}`)
    counter += 1
  }
  return destPath
}

// Copies a file picked from outside the workspace into the dedicated image
// space, keeping its original extension.
export function importImage(workspacePath, sourcePath) {
  const dir = imagesDirPath(workspacePath)
  fs.mkdirSync(dir, { recursive: true })
  const ext = path.extname(sourcePath)
  const baseName = path.basename(sourcePath, ext) || '이미지'
  const destPath = nextAvailableImagePath(dir, baseName, ext)
  fs.copyFileSync(sourcePath, destPath)
  return mediaEntry(destPath)
}

// Same as importImage, but for bytes handed over from the renderer (drag &
// drop from Explorer) instead of a source path on disk — a dropped File
// object has no reliable filesystem path in modern Electron, only its raw
// content, which the renderer reads and ships over IPC as base64.
export function importImageData(workspacePath, fileName, buffer) {
  const dir = imagesDirPath(workspacePath)
  fs.mkdirSync(dir, { recursive: true })
  const ext = path.extname(fileName)
  const baseName = path.basename(fileName, ext) || '이미지'
  const destPath = nextAvailableImagePath(dir, baseName, ext)
  fs.writeFileSync(destPath, buffer)
  return mediaEntry(destPath)
}

// Renames just the registered image's own file, keeping its original
// extension (unlike renamePath, which assumes any non-directory file is a
// .md document and would corrupt an image's extension). Existing
// [[파일:oldName]] references elsewhere aren't rewritten — same
// "just shows the missing placeholder again" behavior as deleting one.
export function renameImage(workspacePath, oldName, newName) {
  const dir = imagesDirPath(workspacePath)
  const match = fs
    .readdirSync(dir, { withFileTypes: true })
    .find(
      (entry) =>
        isMediaFile(entry) &&
        decodeFileNameChars(entry.name.slice(0, -path.extname(entry.name).length)) === oldName,
    )
  if (!match) throw new Error(`이미지를 찾을 수 없습니다: ${oldName}`)
  const ext = path.extname(match.name)
  const oldPath = path.join(dir, match.name)
  const safeName = sanitizeFileName(newName, oldName)
  const destPath = nextAvailableImagePath(dir, safeName, ext, oldPath)
  fs.renameSync(oldPath, destPath)
  return mediaEntry(destPath)
}
