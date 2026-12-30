// Copyright (c) dendr000. MIT License.

// 드래그 복사(메뉴 "설정" > "드래그 복사")의 값: off = 끔, viewer = 읽기 화면만(기본), all = 편집창까지.
// 편집창은 기본에서 뺐다. 바꿀 글을 드래그하는 순간 복사해 둔 글이 바뀌어, 우클릭 붙여넣기로 글을 바꿀 수 없게 되기 때문이다.
export const DRAG_COPY_MODES = ['off', 'viewer', 'all']

export function normalizeDragCopy(value) {
  return DRAG_COPY_MODES.includes(value) ? value : 'viewer'
}
