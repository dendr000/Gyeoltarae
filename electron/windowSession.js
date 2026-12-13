// Copyright (c) dendr000. MIT License.
import { normalizeWorkspace } from './windowRegistry.js'

// 종료할 때 열려 있던 창들(작업 폴더·위치)을 config.json 에 적어 두고, 켤 때 되살리는 규칙(순수 함수).

export const MAX_RESTORED_WINDOWS = 8

function sanitizeBounds(bounds) {
  if (!bounds || typeof bounds !== 'object') return null
  const { x, y, width, height } = bounds
  if (![x, y, width, height].every((n) => Number.isFinite(n))) return null
  if (width < 300 || height < 200) return null
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }
}

// 저장된 목록을 되살릴 창 목록으로 다듬는다: 모양이 틀린 항목, 없어진 폴더, 같은 폴더 중복을 빼고 최대 8개.
export function sanitizeWindowList(list, exists) {
  if (!Array.isArray(list)) return []
  const out = []
  const seen = new Set()
  for (const item of list) {
    const workspace = item && typeof item.workspace === 'string' ? item.workspace : ''
    const key = normalizeWorkspace(workspace)
    if (!key || seen.has(key) || !exists(workspace)) continue
    seen.add(key)
    out.push({ workspace, bounds: sanitizeBounds(item.bounds) })
    if (out.length >= MAX_RESTORED_WINDOWS) break
  }
  return out
}

// 켤 때 열 창들. 저장된 목록이 있으면 그것, 없으면 마지막 작업 폴더 하나(예전 방식), 그것도 없으면 빈 창 하나.
export function planStartupWindows(config, exists) {
  const restored = sanitizeWindowList(config?.windows, exists)
  if (restored.length > 0) return restored
  const last = config?.lastWorkspace
  if (typeof last === 'string' && last && exists(last)) return [{ workspace: last, bounds: null }]
  return [{ workspace: null, bounds: null }]
}

// 지금 열린 창들을 저장할 모양으로. 작업 폴더가 없는 빈 창은 저장하지 않는다.
export function serializeWindows(contexts) {
  const out = []
  const seen = new Set()
  for (const context of contexts) {
    const key = normalizeWorkspace(context.workspacePath)
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push({ workspace: context.workspacePath, bounds: sanitizeBounds(context.bounds) })
  }
  return out
}

// 새 창은 포커스된 창에서 조금 비켜 열어(겹쳐 보이게) 두 창인 줄 알아보게 한다.
export function cascadeBounds(base, offset = 32) {
  const safe = sanitizeBounds(base)
  if (!safe) return null
  return { ...safe, x: safe.x + offset, y: safe.y + offset }
}

// 창 제목: 작업 폴더 이름을 붙여 가상 데스크톱 전환 화면에서 구분되게 한다.
export function windowTitle(workspacePath, baseName = '결타래') {
  const key = normalizeWorkspace(workspacePath)
  if (!key) return baseName
  const name = String(workspacePath).replace(/[\\/]+$/, '').split(/[\\/]/).pop()
  return name ? `${baseName} - ${name}` : baseName
}
