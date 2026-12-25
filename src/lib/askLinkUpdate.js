// Copyright (c) dendr000. MIT License.

// 이름을 바꾸거나(kind: 'rename') 옮기면(kind: 'move') 끊길 [[링크]] 가 있을 때 어떻게 할지 묻는다.
// 'update'(링크도 함께), 'skip'(링크는 그대로), 'abort'(그만둠). 가리키는 링크가 없으면 묻지 않고 'skip' 이다.
// requestConfirm 은 스토어의 확인 창, plan 은 스토어의 planDocLinkUpdate 가 센 { docs, links } 이다.
export async function askLinkUpdate(requestConfirm, plan, kind) {
  if (plan.docs === 0) return 'skip'
  const move = kind === 'move'
  const onlyLabel = move ? '옮기기만' : '이름만 바꾸기'
  const answer = await requestConfirm({
    title: move ? '문서 옮기기' : '이름 바꾸기',
    message:
      `이 문서(폴더면 안의 문서)를 가리키는 링크가 문서 ${plan.docs}개의 ${plan.links}곳에 있습니다. 링크도 함께 바꿀까요?\n\n` +
      `바꾸기 전의 글은 문서 기록에 남습니다. "${onlyLabel}" 단추를 누르면 그 링크들은 끊길 수 있습니다.`,
    confirmLabel: '링크도 바꾸기',
    altLabel: onlyLabel,
  })
  if (answer === true) return 'update'
  return answer === 'alt' ? 'skip' : 'abort'
}
