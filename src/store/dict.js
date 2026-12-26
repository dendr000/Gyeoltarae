// Copyright (c) dendr000. MIT License.
// 고유명사 사전: 관리 창과 등록·고치기·삭제
import { getApi } from '../lib/api.js'
import { parseDictText } from '../lib/dictCycle.js'
import { normalizeDictPair } from '../lib/dictEntry.js'

export function createDict(set, get) {
  return {
    // 고유명사 사전(.wikidesk-dict/사전.txt)을 Alt+H 순환치환용으로 미리 파싱해 둔
    // Map<원문, 한자[]> — rebuildIndexes·reloadDict 에서 채워짐. 읽기 전용 사본이다.
    dictMap: new Map(),
    // 사전(DictModal) 열림 상태 — DictSidebar의 "사전 관리" 버튼과 EditorPane의
    // Alt+Shift+H 단축키(한자 등록)가 같은 모달을 공유하도록 여기 둠(로컬 state였다면 둘이
    // 각자 따로 열려서 모달이 두 개 뜰 수 있었음). dictModalPrefillWord는 Alt+Shift+H를 누른
    // 순간 에디터에서 선택돼 있던 텍스트 — 있으면 "원문" 입력칸에 미리 채워 넣어 줌.
    dictModalOpen: false,
    dictModalPrefillWord: '',

    openDictModal(prefillWord = '') {
      set({ dictModalOpen: true, dictModalPrefillWord: prefillWord })
    },

    closeDictModal() {
      set({ dictModalOpen: false, dictModalPrefillWord: '' })
    },

    // 사전 일괄 등록 — Galpi의 DictBulkForm/parseBulkDict을 포팅. "원문(한자)" 줄을
    // 여러 줄 붙여넣으면 파싱해서 기존 사전 파일 끝에 추가함(단일 등록도 한 줄짜리 텍스트로
    // 이 함수를 그대로 호출). 한글이 아닌 쪽과 한글인 쪽을 자동 판별해서 순서를 바로잡음(예:
    // "東方(동방)"처럼 한자를 먼저 썼어도 word=동방/translation=東方으로 정정됨). 이미 있는
    // (원문,한자) 쌍은 건너뜀(중복 등록 방지). 화면의 dictMap 은 아직 비었거나 낡았을 수 있으므로
    // 저장에는 쓰지 않는다 — 넣을 것만 보내고, 중복 확인과 쓰기는 디스크의 사전을 기준으로 한다(electron/dictStore.js).
    async bulkAddDictEntries(rawText) {
      const { workspacePath } = get()
      if (!workspacePath) return 0
      const add = []
      for (const line of rawText.split('\n')) {
        const match = line.trim().match(/^([^()]+)\(([^()]+)\)$/)
        if (!match) continue
        // 한글이 아닌 쪽이 한자/영문 칸이 되도록 순서를 바로잡고, 한자/영문 쪽에 한글이 남으면(`중(중)`) 등록하지 않는다(lib/dictEntry.js).
        const pair = normalizeDictPair(match[1], match[2])
        if (pair) add.push(pair)
      }
      if (add.length === 0) return 0
      const { added } = await getApi().updateDict(workspacePath, { add })
      await get().reloadDict()
      return added
    },

    // 사전 항목 하나 삭제 — 같은 (원문,한자) 쌍을 가진 줄을 파일에서 제거. 동음이의어라
    // 같은 원문에 여러 줄이 있을 수 있으므로 원문만으로는 안 되고 반드시 한자/번역까지 같이
    // 봐야 그 줄 하나만 정확히 지울 수 있음.
    async deleteDictEntry(word, translation) {
      const { workspacePath } = get()
      if (!workspacePath) return
      await getApi().updateDict(workspacePath, { remove: { word, translation } })
      await get().reloadDict()
    },

    // 사전 항목 하나 고치기 — 지우기와 넣기를 한 번에 보내서, 새 값이 거절되면 원래 항목도 그대로 남는다.
    // 새 값을 등록할 수 없으면(lib/dictEntry.js) false.
    async replaceDictEntry(entry, word, translation) {
      const { workspacePath } = get()
      const pair = normalizeDictPair(word, translation)
      if (!workspacePath || !pair) return false
      await getApi().updateDict(workspacePath, { remove: { word: entry.word, translation: entry.translation }, add: [pair] })
      await get().reloadDict()
      return true
    },

    // 사전만 디스크에서 다시 읽는다(문서·상용구 색인은 사전과 상관없다). 읽는 사이 작업 폴더가 바뀌었으면 버린다.
    // 저장이 끝난 뒤에 부르므로, 여기서 실패해도 "저장 실패"로 알리지 않는다(화면의 사본만 다음 색인 때까지 옛것이다).
    async reloadDict() {
      const { workspacePath } = get()
      try {
        const dictMap = parseDictText(await getApi().readDict(workspacePath))
        if (get().workspacePath === workspacePath) set({ dictMap })
      } catch (err) {
        console.error('Failed to reload dictionary', err)
      }
    },
  }
}
