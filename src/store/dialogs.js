// Copyright (c) dendr000. MIT License.
// 앱 안의 확인 창·이름 입력 창·잠깐 뜨는 알림

export function createDialogs(set, get) {
  // Not reactive state on purpose — a live Promise resolver can't be stored
  // through zustand's set()/get() cleanly, so it lives in this module-level
  // slot instead.
  let promptResolve = null
  let confirmResolve = null
  let noticeTimer = null

  return {
    // { title, fields, confirmLabel? } when a PromptModal should be showing —
    // see requestPrompt/resolvePrompt. Electron never implements
    // window.prompt() (alert/confirm work, prompt doesn't), so every
    // "ask for a name" flow in the app goes through this instead.
    promptRequest: null,
    confirmRequest: null,
    notice: null,

    requestPrompt(config) {
      return new Promise((resolve) => {
        promptResolve = resolve
        set({ promptRequest: config })
      })
    },

    resolvePrompt(result) {
      set({ promptRequest: null })
      const resolve = promptResolve
      promptResolve = null
      resolve?.(result)
    },

    // 앱 안의 확인 창(삭제 등). 시스템 확인 창(window.confirm)은 앱 디자인과 따로 놀고 Enter 로 바로 확인하기 어려워 이걸 쓴다.
    // 결과는 true(확인)/false(취소)로 풀리는 약속. 규칙: components/ConfirmModal.jsx
    requestConfirm(config) {
      return new Promise((resolve) => {
        confirmResolve?.(false)
        confirmResolve = resolve
        set({ confirmRequest: config })
      })
    },

    resolveConfirm(result) {
      set({ confirmRequest: null })
      const resolve = confirmResolve
      confirmResolve = null
      resolve?.(result === 'alt' ? 'alt' : result === true)
    },

    // 멈추지 않고 잠깐 떴다 사라지는 알림(눌러야 하는 확인 창을 대신한다). 앞의 알림이 떠 있으면 지우지 않고 아래 줄에 잇는다(최근 3개).
    showNotice(text) {
      if (noticeTimer) clearTimeout(noticeTimer)
      const shown = (get().notice ?? '').split('\n').filter((line) => line && line !== text)
      set({ notice: [...shown, text].slice(-3).join('\n') })
      noticeTimer = setTimeout(() => set({ notice: null }), 8000)
    },

    clearNotice() {
      if (noticeTimer) clearTimeout(noticeTimer)
      set({ notice: null })
    },
  }
}
