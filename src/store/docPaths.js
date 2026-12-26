// Copyright (c) dendr000. MIT License.
// 문서 목록(트리)에서 문서 찾기와, 이름을 바꾸거나 옮길 때의 경로 계산

// A real file path can use either separator depending on where it came
// from (Windows APIs mostly give "\", but this app also runs against the
// browser-preview mock's "/"-only paths) — childPath?.startsWith(`${parentPath}/`)
// alone missed the "\" case, so deleting a folder never noticed the open
// document was inside it and left the editor showing content for a file
// that no longer exists.
export function isPathUnder(childPath, parentPath) {
  return childPath === parentPath || childPath?.startsWith(`${parentPath}/`) || childPath?.startsWith(`${parentPath}\\`)
}

// Renaming/moving a FOLDER carries its whole subtree with it on disk (one
// fs.renameSync call), but any open tab pointing at a file nested inside it
// still has the OLD path until something updates it too — otherwise that
// tab looks fine but a later autosave writes to a path that no longer
// exists, silently creating a stray duplicate file instead of saving over
// the real one (same class of bug closeTab's own comment warns about).
// Used by both renameFile (same parent, new name) and moveFile (new
// parent, same name) — either way, a tab whose path is oldPath itself, or
// nested under it, needs that same prefix swapped for newPath.
export function rewriteTabPath(openPath, oldPath, newPath) {
  if (openPath === oldPath) return newPath
  if (isPathUnder(openPath, oldPath)) return newPath + openPath.slice(oldPath.length)
  return openPath
}

export function flattenFiles(nodes, acc = []) {
  for (const node of nodes ?? []) {
    if (node.type === 'file') acc.push(node)
    else if (node.children) flattenFiles(node.children, acc)
  }
  return acc
}

export function findNodeByPath(nodes, targetPath) {
  for (const node of nodes ?? []) {
    if (node.path === targetPath) return node
    if (node.children) {
      const found = findNodeByPath(node.children, targetPath)
      if (found) return found
    }
  }
  return null
}

// 이름을 바꾸거나 옮기는 문서(폴더면 안의 모든 문서)의 Map(옛 경로 -> 새 경로). 폴더 경로의 앞부분만 새 경로로 바뀐다. 트리는 바꾸기 전 것이다.
export function collectDocMoves(tree, oldPath, newPath, type) {
  const moves = new Map()
  const node = findNodeByPath(tree, oldPath)
  if (!node) return moves
  const files = type === 'dir' ? flattenFiles(node.children ?? []) : node.type === 'file' ? [node] : []
  for (const file of files) moves.set(file.path, `${newPath}${file.path.slice(oldPath.length)}`)
  return moves
}
