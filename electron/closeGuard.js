// Copyright (c) dendr000. MIT License.

// 창을 닫거나 새로고침하기 전에, 화면에 남은 글을 저장하라고 묻고 답을 받은 뒤에만 진행하게 하는 규칙(창마다 하나).
//  - 화면이 준비되지 않았거나(처음 켜는 중) 죽었으면 저장할 글이 없으므로 기다리지 않는다.
//  - 답이 timeoutMs 안에 없으면 askStuck 으로 사용자에게 묻는다. 멋대로 닫지 않는다.
export const CLOSE_TIMEOUT_MS = 10000

// send(id): 화면에 묻는다. onAsking: 화면이 사용자에게 묻는 중. onCancel: 사용자가 닫지 않기로 함. askStuck: 강제로 할지 묻고 true/false 약속.
export function createCloseGuard({ send, onAsking, onCancel, askStuck, timeoutMs = CLOSE_TIMEOUT_MS }) {
  let ready = false
  let pending = null
  let lastId = 0

  function finish(action) {
    clearTimeout(pending.timer)
    pending = null
    action?.()
  }

  function arm(request) {
    clearTimeout(request.timer)
    request.timer = setTimeout(async () => {
      const force = await askStuck()
      if (pending !== request) return
      if (force) finish(request.force)
      else arm(request)
    }, timeoutMs)
  }

  return {
    // 물어볼 화면이 있는가. 없으면 묻지 말고 바로 진행한다.
    isReady: () => ready,
    setReady(value) {
      ready = value === true
    },
    // proceed: 저장이 끝나면 할 일, force: 화면이 죽었거나 답하지 않을 때 할 일. 이미 묻는 중이면 할 일만 바꾼다.
    request({ proceed, force }) {
      if (pending) {
        pending.proceed = proceed
        pending.force = force
        return
      }
      pending = { id: ++lastId, proceed, force, timer: null }
      arm(pending)
      send(pending.id)
    },
    // 화면의 답: 'ok'(다 저장함) | 'asking'(사용자에게 묻는 중) | 'cancel'(닫지 않음)
    answer(id, kind) {
      if (!pending || pending.id !== id) return
      if (kind === 'ok') finish(pending.proceed)
      else if (kind === 'cancel') finish(onCancel)
      else if (kind === 'asking') {
        clearTimeout(pending.timer)
        onAsking()
      }
    },
    // 화면 프로세스가 죽었다: 기다리던 일이 있으면 그대로 진행한다.
    gone() {
      ready = false
      if (pending) finish(pending.force)
    },
    dispose() {
      if (pending) finish(null)
    },
  }
}
