// Copyright (c) dendr000. MIT License.
// 작품 폴더(소설·웹툰·만화)의 시작 구성과, 폴더 이름에서 분류를 정하는 규칙
import { stripLeadingNumber } from '../lib/displayName.js'
import { appendTocAndClearfix } from '../lib/workDocHeader.js'
import { fillCategoryTags, matchKeywords, relativeSegments } from '../lib/autoCategory.js'
import { decodeFileNameChars } from '../../shared/fileNameChars.js'

// Creating a new folder directly inside one of these ("작품" — work —
// folders) auto-scaffolds a starter structure instead of an empty folder.
// See createFolder/createWorkFolder in useAppStore.js.
export const SCAFFOLD_TRIGGER_NAMES = new Set(['소설', '웹툰', '만화'])

// 폴더·문서 이름 앞의 번호는 순서용이라 분류 이름에는 넣지 않는다('01 주인공' 폴더의 분류는 '작품명/주인공').
export const WORK_FOLDER_SCAFFOLD = {
  '01 주인공': ['01 능력', '02 아이템'],
  '02 등장인물': ['00 주인공', '01 파랑', '02 초록', '03 노랑', '04 빨강'],
  '03 사전': ['01 설정'],
  '04 기록': [],
}

// 작품 폴더를 새로 만들고 열어 줄 문서(주인공 문서). 작품 이름과 같은 개요 문서는 만들지 않는다.
export const WORK_FOLDER_OPEN_DOC = ['02 등장인물', '00 주인공']

// 작품 폴더 바로 밑 폴더(처음엔 '주인공')의 이름을 바꾸면(예: 유성호로) 같은 작품 폴더 밑
// '등장인물'의 '00 <이전 이름>' 문서도 같이 따라가서 이름이 바뀜('00 유성호') — see
// renameFile's cascade in useAppStore.js.
export const PROTAGONIST_LINK_SUBFOLDER = '등장인물'

export const PROTAGONIST_DOC_PREFIX = '00 '

// Folders under these ALSO get every document auto-tagged with
// [[분류:...]] (see findWorkFolderContext) and get rename-cascading
// category updates, but do NOT get the 작품 스캐폴드 above — for folders
// organized differently (e.g. a Pokédex) that still want categories to
// track their structure. SCAFFOLD_TRIGGER_NAMES folders get both.
const CATEGORY_ONLY_TRIGGER_NAMES = new Set(['포켓몬스터'])

// 디스크의 이름은 못 쓰는 글자가 전각(：／ 등)으로 저장돼 있어서, 사용자가 쓴 원래 글자로 풀어서 쓴다(shared/fileNameChars.js).
export function basename(filePath) {
  return decodeFileNameChars(filePath.split(/[\\/]/).pop())
}

export function dirnameOf(filePath) {
  const idx = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'))
  return idx === -1 ? '' : filePath.slice(0, idx)
}

// Walks a directory path to see whether it's a work folder or nested inside
// one, and returns the work folder's own name plus the path from it down
// to dirPath (empty string if dirPath IS the work folder root) — or null
// if dirPath isn't under a recognized work folder at all. Used to auto-tag
// every document under a work folder with its own [[분류:이름]], and
// documents in a named subfolder with an additional [[분류:이름/하위폴더]].
//
// Two different shapes of "work folder", since SCAFFOLD_TRIGGER_NAMES
// (소설/웹툰/만화) and CATEGORY_ONLY_TRIGGER_NAMES (포켓몬스터 등) mean
// different things:
//  - SCAFFOLD_TRIGGER_NAMES are *containers* holding separate works, each
//    getting its own category — the work folder is the NEXT segment after
//    the trigger (e.g. "…/소설/이런 영웅은 싫어" → work folder "이런 영웅은
//    싫어").
//  - CATEGORY_ONLY_TRIGGER_NAMES name a single shared category directly —
//    the trigger IS the work folder (e.g. "…/포켓몬스터/전국도감" → work
//    folder "포켓몬스터" itself, "전국도감" is just a subfolder under it).
export function findWorkFolderContext(dirPath) {
  // 폴더 이름이 분류 이름이 되므로 전각만 풀고 슬래시(／)는 둔다 — "/" 는 분류의 계층 구분자라서 풀면 한 이름이 둘로 갈라진다.
  const segments = dirPath.split(/[\\/]/).map((seg) => decodeFileNameChars(seg, { keepSlash: true }))
  for (let i = 0; i < segments.length; i += 1) {
    if (CATEGORY_ONLY_TRIGGER_NAMES.has(segments[i])) {
      return { workFolderName: segments[i], relSubPath: segments.slice(i + 1).join('/') }
    }
  }
  for (let i = 0; i < segments.length - 1; i += 1) {
    if (SCAFFOLD_TRIGGER_NAMES.has(segments[i])) {
      return { workFolderName: segments[i + 1], relSubPath: segments.slice(i + 2).map(stripLeadingNumber).join('/') }
    }
  }
  return null
}

export function buildAutoCategoryNames(dirPath) {
  const ctx = findWorkFolderContext(dirPath)
  if (!ctx) return []
  const names = [ctx.workFolderName]
  if (ctx.relSubPath) names.push(`${ctx.workFolderName}/${ctx.relSubPath}`)
  return names
}

// Fills the blank `[[분류:]]` line the default new-document template ends
// with (see electron/fileSystem.js's NEW_DOC_TEMPLATE) with the real auto
// category tags; if that placeholder isn't there (e.g. a 글양식 skeleton
// replaced the whole body), appends them instead.
export function applyAutoCategoryTags(content, categoryNames) {
  if (categoryNames.length === 0) return content
  const tagLines = categoryNames.map((n) => `[[분류:${n}]]`).join('\n')
  if (content.includes('[[분류:]]')) {
    return content.replace('[[분류:]]', tagLines)
  }
  return `${content.replace(/\s+$/, '')}\n\n${tagLines}\n`
}

// 폴더의 "자동 분류"(lib/autoCategory.js): 문서를 만드는 폴더에서 위로 올라가 가장 가까운 설정(읽어들일 글자)
// 을 찾아, 설정 폴더 아래의 폴더 이름들과 문서 이름에서 그 글자를 찾아 비어 있는 [[분류:]] 칸을 채운다.
// 설정이 없거나 걸리는 글자가 없으면 내용을 그대로 돌려준다.
export async function applyKeywordCategories(api, workspacePath, dirPath, docName, content) {
  const config = await api.readAutoCategory?.(workspacePath, dirPath)
  if (!config || config.keywords.length === 0) return content
  const names = [...relativeSegments(config.folderPath, dirPath), docName]
  return fillCategoryTags(content, matchKeywords(config.keywords, names))
}

export async function writeAutoCategoryTags(api, filePath, dirPath) {
  const categoryNames = buildAutoCategoryNames(dirPath)
  if (categoryNames.length === 0) return
  const current = await api.readFile(filePath)
  await api.writeFile(filePath, applyAutoCategoryTags(current, categoryNames))
}

// 작품의 '등장인물/00 <주인공 이름>' 문서가 가리키는 주인공 분류('작품명/주인공이름'). 그 문서가 아니면 null.
// 주인공 이름은 폴더 이름과 같이 움직인다(renameFile 참고): 폴더 '주인공' → 문서 '00 주인공' → 분류 '작품명/주인공'.
export function protagonistCategoryName(dirPath, docBaseName) {
  const ctx = findWorkFolderContext(dirPath)
  if (!ctx || ctx.relSubPath !== PROTAGONIST_LINK_SUBFOLDER) return null
  const bare = docBaseName.replace(/\.md$/i, '')
  if (!bare.startsWith(PROTAGONIST_DOC_PREFIX)) return null
  const name = bare.slice(PROTAGONIST_DOC_PREFIX.length).trim()
  return name ? `${ctx.workFolderName}/${name}` : null
}

// 작품 폴더 스캐폴드가 만든 문서: 분류 태그를 채운 다음 그 아래에 [목차] 와 [clearfix] 를 붙인다(lib/workDocHeader.js).
export async function writeWorkDocStart(api, filePath, dirPath) {
  await writeAutoCategoryTags(api, filePath, dirPath)
  // '00 <주인공 이름>' 문서는 작품·등장인물 분류 아래에 주인공 분류('작품명/주인공이름')도 단다.
  const protagonistCategory = protagonistCategoryName(dirPath, basename(filePath))
  if (protagonistCategory) {
    const current = await api.readFile(filePath)
    await api.writeFile(filePath, addCategoryTag(current, protagonistCategory))
  }
  await api.writeFile(filePath, appendTocAndClearfix(await api.readFile(filePath)))
}

// The single [[분류:이름]] a folder under a work folder stands for — same
// name buildAutoCategoryNames would add to a new document placed directly
// in that folder. Null outside a work folder.
export function categoryNameForPath(folderPath) {
  const ctx = findWorkFolderContext(folderPath)
  if (!ctx) return null
  return ctx.relSubPath ? `${ctx.workFolderName}/${ctx.relSubPath}` : ctx.workFolderName
}

// 이미 같은 분류 태그가 없을 때만, 마지막 분류 태그 줄 바로 아래에 새 태그 한 줄을 넣는다(분류 태그가 없으면 맨 위).
function addCategoryTag(content, categoryName) {
  const tag = `[[분류:${categoryName}]]`
  if (content.includes(tag)) return content
  const lines = content.split('\n')
  let last = -1
  lines.forEach((line, i) => {
    if (/^\[\[분류:[^\]]*\]\]\s*$/.test(line)) last = i
  })
  lines.splice(last + 1, 0, tag)
  return lines.join('\n')
}

const CATEGORY_TAG_RE = /\[\[분류:([^\]|]+)(\|[^\]]*)?\]\]/g

// When a folder under a work folder gets renamed, its own name changes but
// nothing rewrites the [[분류:...]] tags documents already had pointing at
// its OLD name — so they'd silently go stale. This swaps oldCategoryName
// for newCategoryName in every matching tag, preserving any deeper suffix
// (분류:이름/주인공/세부 → 분류:새이름/주인공/세부 style) and any |출력명
// override, and leaving unrelated categories untouched.
export function rewriteCategoryPrefix(content, oldCategoryName, newCategoryName) {
  return content.replace(CATEGORY_TAG_RE, (whole, name, labelSuffix = '') => {
    if (name === oldCategoryName) return `[[분류:${newCategoryName}${labelSuffix}]]`
    if (name.startsWith(`${oldCategoryName}/`)) {
      return `[[분류:${newCategoryName}${name.slice(oldCategoryName.length)}${labelSuffix}]]`
    }
    return whole
  })
}
