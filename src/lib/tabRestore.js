// Copyright (c) dendr000. MIT License.

// 앱을 켤 때 지난번에 열려 있던 문서 탭을 되살리기 위한 규칙(순수 함수). 저장은 localStorage 한 항목에 JSON 으로 한다.
// 문서 탭(경로가 있는 탭)만 저장하고, 분류·자료·틀 보기 탭은 저장하지 않는다. 다른 워크스페이스에서 저장한 것은 쓰지 않는다.
export const OPEN_TABS_STORAGE_KEY = 'wikidesk-open-tabs'

const EMPTY = { paths: [], active: null }

// 창이 여러 개일 때 서로 덮어쓰지 않도록 작업 폴더마다 따로 저장한다(키 뒤에 폴더 경로, 대소문자·구분자 차이는 무시).
// 옛 버전이 저장한 공통 키(OPEN_TABS_STORAGE_KEY)는 읽기만 한다(그 안의 폴더가 같을 때만 쓰인다).
export function openTabsKey(workspacePath) {
  return `${OPEN_TABS_STORAGE_KEY}:${String(workspacePath ?? '').toLowerCase().replace(/\\/g, '/').replace(/\/+$/, '')}`
}

// 지금 탭 목록을 저장할 글로. 워크스페이스가 없으면 저장할 곳이 없어 null.
export function serializeOpenTabs({ tabs, activeTabId, workspacePath }) {
  if (!workspacePath) return null
  const list = Array.isArray(tabs) ? tabs : []
  const paths = []
  for (const tab of list) {
    if (typeof tab?.openPath === 'string' && tab.openPath && !paths.includes(tab.openPath)) paths.push(tab.openPath)
  }
  const activeTab = list.find((tab) => tab?.id === activeTabId)
  const active = typeof activeTab?.openPath === 'string' && paths.includes(activeTab.openPath) ? activeTab.openPath : null
  return JSON.stringify({ workspace: workspacePath, paths, active })
}

// 저장된 글을 읽는다. 깨졌거나 다른 워크스페이스의 것이면 빈 값.
export function parseOpenTabs(raw, workspacePath) {
  if (!raw || !workspacePath) return { ...EMPTY }
  let data
  try {
    data = JSON.parse(raw)
  } catch {
    return { ...EMPTY }
  }
  if (!data || data.workspace !== workspacePath || !Array.isArray(data.paths)) return { ...EMPTY }
  const paths = []
  for (const p of data.paths) if (typeof p === 'string' && p && !paths.includes(p)) paths.push(p)
  const active = typeof data.active === 'string' && paths.includes(data.active) ? data.active : null
  return { paths, active }
}

// 지금도 있는 문서만 남긴다(지워졌거나 이름이 바뀐 것은 건너뜀). existing 은 파일 경로 Set. 보던 탭이 사라졌으면 마지막 탭.
export function pickRestorable(saved, existing) {
  const paths = (saved?.paths ?? []).filter((p) => existing.has(p))
  const active = saved?.active && paths.includes(saved.active) ? saved.active : (paths.at(-1) ?? null)
  return { paths, active }
}
