// Copyright (c) dendr000. MIT License.
import fs from 'node:fs'

// 파일이나 폴더를 휴지통으로 보낸다. 보내지 못하면 지우지 않고 { trashed: false } 를 돌려주고, 완전히 지울지는 화면이 사용자에게 묻는다.
// Windows 의 휴지통 보내기는 평범한 파일에도 가끔 실패해서, 사용자가 고르면(permanent) 완전히 지울 수 있게 해 둔다.
export async function deletePath(filePath, { permanent = false, trashItem }) {
  if (permanent) {
    fs.rmSync(filePath, { recursive: true, force: true })
    return { trashed: false }
  }
  // 다른 창이나 탐색기에서 이미 지운 것이면 할 일이 없다.
  if (!fs.existsSync(filePath)) return { trashed: true }
  try {
    await trashItem(filePath)
    return { trashed: true }
  } catch (err) {
    console.error('[file:delete] 휴지통으로 보내지 못했습니다:', err)
    return { trashed: false }
  }
}
