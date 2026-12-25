// Copyright (c) dendr000. MIT License.
import { errorText } from '../lib/errorText.js'

// 문서·폴더·분류·자료·틀·이미지·상용구 삭제가 함께 쓰는 규칙. 지웠으면 true, 사용자가 그만두었거나 지우지 못했으면 false.
//  - 휴지통으로 보내지 못하면 완전히 지울지 묻는다(기본은 취소).
//  - 실패하면 오류를 던지지 않고 알린다. 부르는 쪽은 false 면 탭·색인을 건드리지 않는다.
//  - 열어 둔 문서의 남은 글을 먼저 저장한다. 안 그러면 지우는 사이 자동 저장이 돌아 지운 문서가 되살아날 수 있다.
export async function removeFromDisk({ api, state, name, filePath, saveOpenDocs }) {
  try {
    await saveOpenDocs()
    const { trashed } = await api.deleteFile(filePath)
    if (trashed) return true
    const confirmed = await state.requestConfirm({
      title: '휴지통으로 보내지 못했습니다',
      message: `"${name}" 을(를) 휴지통 대신 완전히 삭제할까요?\n완전히 삭제하면 휴지통에서 되살릴 수 없습니다.`,
      confirmLabel: '완전히 삭제',
      danger: true,
      focusCancel: true,
    })
    if (!confirmed) return false
    await saveOpenDocs()
    await api.deleteFile(filePath, { permanent: true })
    return true
  } catch (err) {
    console.error('삭제 실패', err)
    state.showNotice(`"${name}" 을(를) 삭제하지 못했습니다. ${errorText(err)}`)
    return false
  }
}
