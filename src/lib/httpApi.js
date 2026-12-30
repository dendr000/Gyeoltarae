// Copyright (c) dendr000. MIT License.

// 폰 브라우저용 window.api 대체품(읽기 전용). 앱 창의 화면 코드가 그대로 돌도록 preload.cjs 의 이름을 모두 갖추되,
// 읽기는 PC 서버(POST /api/<채널>)에서 받고 쓰기·삭제 같은 것은 "읽기 전용" 오류로 거절한다. 시험: tests/lib/httpApi.test.js
const READ_ONLY_MESSAGE = '폰에서는 문서를 읽을 수만 있습니다'
const READ_MANY_CHUNK = 400

// 이름 -> 서버 채널. 인자는 그대로 보낸다(작업 폴더 인자는 서버가 자기 값으로 바꿔 넣는다).
const READ_CHANNEL_OF = {
  getLastWorkspace: 'workspace:getLast',
  scanWorkspace: 'workspace:scan',
  scanCategories: 'categories:scan',
  scanData: 'data:scan',
  scanSnippets: 'snippets:scan',
  scanTemplates: 'templates:scan',
  scanImages: 'images:scan',
  readAudio: 'audio:read',
  readFiles: 'files:readMany',
  readSnippetOrders: 'snippets:readOrders',
  readAutoCategory: 'autocategory:read',
  readDefaultTemplate: 'defaulttemplate:read',
  readDict: 'dict:read',
  getSettings: 'settings:get',
}

// 값 없이 끝나거나 빈 값을 돌려주면 되는 것(폰에는 창·감시·이력이 없다).
const LOCAL_RESULTS = {
  watchWorkspace: () => undefined,
  refocusWindow: () => undefined,
  softRefocusWindow: () => undefined,
  answerBeforeClose: () => undefined,
  chooseWorkspace: () => null,
  readFolderScaffold: () => [],
  readFolderScaffoldContents: () => ({}),
  findSnippet: () => null,
  listDocHistory: () => [],
  readDocHistory: () => null,
  snapshotDocNow: () => null,
}

// 알림을 받는 함수(구독). 폰에는 보낼 알림이 없으니 해제 함수만 돌려준다.
const EVENT_NAMES = ['onBeforeClose', 'onWatchEvent', 'onSettingsChanged', 'onMenuOpenDocHistory', 'onMenuOpenMobileAccess', 'onMenuOpenLinkCheck', 'onMenuOpenDocCheck', 'onMenuOpenShortcuts', 'onMenuOpenSnippetLoad', 'onMenuChooseWorkspace', 'onAppWarning']

// 거절하는 것: 쓰기·삭제·이름 바꾸기·가져오기·상태 바꾸기 전부(+ 모바일 서버 관리).
const REJECTED_NAMES = [
  'writeFile', 'createFile', 'deleteFile', 'renameFile', 'moveFile', 'createFolder', 'ensureCategoryPage', 'ensureDataEntry', 'writeAutoCategory', 'writeDefaultTemplate',
  'writeFolderScaffold', 'ensureSnippet', 'updateDict', 'ensureTemplate', 'importImage', 'renameImage', 'importImageData',
  'getMobileStatus', 'setMobileEnabled', 'setMobilePort', 'getMobileToken', 'newMobileToken', 'copyText', 'readClipboardText',
]

export function createHttpApi({ fetchImpl = (...a) => fetch(...a), baseUrl = '', getToken, onUnauthorized = () => {} }) {
  async function post(channel, args) {
    const res = await fetchImpl(`${baseUrl}/api/${channel}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
      body: JSON.stringify({ args }),
    })
    if (res.status === 401) {
      onUnauthorized()
      throw new Error('토큰이 맞지 않습니다')
    }
    if (!res.ok) throw new Error(`PC 와 통신하지 못했습니다 (${res.status})`)
    return (await res.json()).result
  }

  // 문서 읽기는 작업 폴더를 훑을 때 한 번에 미리 받아 둔다(문서 수백 개를 하나씩 요청하면 폰에서 느리다).
  let prefetch = null
  let cache = new Map()

  function collectFilePaths(nodes, out = []) {
    for (const node of nodes ?? []) {
      if (node.type === 'file') out.push(node.path)
      else if (node.children) collectFilePaths(node.children, out)
    }
    return out
  }

  function startPrefetch(paths) {
    const fresh = new Map()
    cache = fresh
    prefetch = (async () => {
      for (let i = 0; i < paths.length; i += READ_MANY_CHUNK) {
        const chunk = paths.slice(i, i + READ_MANY_CHUNK)
        const texts = await post('files:readMany', [chunk])
        chunk.forEach((p, j) => {
          if (typeof texts[j] === 'string') fresh.set(p, texts[j])
        })
      }
    })().catch(() => {}) // 실패하면 readFile 이 문서를 하나씩 받는다
  }

  const api = {}
  for (const [name, channel] of Object.entries(READ_CHANNEL_OF)) api[name] = (...args) => post(channel, args)
  for (const [name, make] of Object.entries(LOCAL_RESULTS)) api[name] = async () => make()
  for (const name of EVENT_NAMES) api[name] = () => () => {}
  for (const name of REJECTED_NAMES) api[name] = async () => { throw new Error(READ_ONLY_MESSAGE) }

  api.scanWorkspace = async (...args) => {
    const tree = await post('workspace:scan', args)
    startPrefetch(collectFilePaths(tree))
    return tree
  }
  api.readFile = async (filePath) => {
    await prefetch
    if (cache.has(filePath)) return cache.get(filePath)
    return post('file:read', [filePath])
  }
  api.__isHttp = true
  return api
}
