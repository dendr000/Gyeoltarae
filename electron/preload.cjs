// CommonJS on purpose: with webPreferences.sandbox = true, Electron loads
// preload scripts as plain CommonJS only — it ignores the project's
// package.json "type": "module" and does NOT support `import` here unless
// sandbox is disabled entirely. An ESM preload (`import ... from 'electron'`)
// silently fails to run under sandbox, so contextBridge.exposeInMainWorld
// never executes and window.api stays undefined — the renderer then falls
// back to the non-persistent browser-preview mock without any visible error.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
  chooseWorkspace: () => ipcRenderer.invoke('workspace:choose'),
  getLastWorkspace: () => ipcRenderer.invoke('workspace:getLast'),
  scanWorkspace: (workspacePath) => ipcRenderer.invoke('workspace:scan', workspacePath),
  // 첫 색인이 끝났음을 알려 폴더 감시를 켜게 한다 (감시기가 색인 읽기와 겹쳐 느려지는 것을 피함).
  watchWorkspace: (workspacePath) => ipcRenderer.invoke('workspace:watch', workspacePath),

  readFile: (filePath) => ipcRenderer.invoke('file:read', filePath),
  // options.expected 를 주면 그사이 파일이 바뀌었을 때 쓰지 않고 { conflict: true, disk } 를 돌려준다.
  writeFile: (filePath, content, options) => ipcRenderer.invoke('file:write', filePath, content, options),
  createFile: (dirPath, name) => ipcRenderer.invoke('file:create', dirPath, name),
  // { trashed } 를 돌려준다. 휴지통으로 못 보냈으면 지우지 않은 것이고, options.permanent 면 완전히 지운다.
  deleteFile: (filePath, options) => ipcRenderer.invoke('file:delete', filePath, options),
  renameFile: (oldPath, newName) => ipcRenderer.invoke('file:rename', oldPath, newName),
  moveFile: (sourcePath, destDirPath) => ipcRenderer.invoke('file:move', sourcePath, destDirPath),
  createFolder: (parentPath, name) => ipcRenderer.invoke('dir:create', parentPath, name),

  // 문서 이력: 사본 목록(최신 먼저), 사본 글 읽기, 지금 디스크의 글을 사본으로 남기기
  listDocHistory: (filePath) => ipcRenderer.invoke('history:list', filePath),
  readDocHistory: (filePath, id) => ipcRenderer.invoke('history:read', filePath, id),
  snapshotDocNow: (filePath, content) => ipcRenderer.invoke('history:snapshotNow', filePath, content),

  scanCategories: (workspacePath) => ipcRenderer.invoke('categories:scan', workspacePath),
  ensureCategoryPage: (workspacePath, categoryName) =>
    ipcRenderer.invoke('categories:ensure', workspacePath, categoryName),

  scanData: (workspacePath) => ipcRenderer.invoke('data:scan', workspacePath),
  ensureDataEntry: (workspacePath, type, name) => ipcRenderer.invoke('data:ensure', workspacePath, type, name),

  scanSnippets: (workspacePath) => ipcRenderer.invoke('snippets:scan', workspacePath),
  readFiles: (paths) => ipcRenderer.invoke('files:readMany', paths),
  readSnippetOrders: (workspacePath) => ipcRenderer.invoke('snippets:readOrders', workspacePath),
  readAutoCategory: (workspacePath, dirPath, ownOnly) =>
    ipcRenderer.invoke('autocategory:read', workspacePath, dirPath, ownOnly),
  writeAutoCategory: (folderPath, keywords) => ipcRenderer.invoke('autocategory:write', folderPath, keywords),
  readDefaultTemplate: (workspacePath, dirPath, ownOnly) =>
    ipcRenderer.invoke('defaulttemplate:read', workspacePath, dirPath, ownOnly),
  writeDefaultTemplate: (folderPath, templateName) =>
    ipcRenderer.invoke('defaulttemplate:write', folderPath, templateName),
  readFolderScaffold: (folderPath) => ipcRenderer.invoke('folderscaffold:read', folderPath),
  readFolderScaffoldContents: (folderPath) => ipcRenderer.invoke('folderscaffold:readContents', folderPath),
  writeFolderScaffold: (folderPath, files) => ipcRenderer.invoke('folderscaffold:write', folderPath, files),
  // 이미 있으면 그 경로, 없으면 null. 덮어쓰기 전에 확인한다.
  findSnippet: (workspacePath, category, title) => ipcRenderer.invoke('snippets:find', workspacePath, category, title),
  ensureSnippet: (workspacePath, category, title) => ipcRenderer.invoke('snippets:ensure', workspacePath, category, title),

  readDict: (workspacePath) => ipcRenderer.invoke('dict:read', workspacePath),
  updateDict: (workspacePath, change) => ipcRenderer.invoke('dict:update', workspacePath, change),

  scanTemplates: (workspacePath) => ipcRenderer.invoke('templates:scan', workspacePath),
  ensureTemplate: (workspacePath, name) => ipcRenderer.invoke('templates:ensure', workspacePath, name),

  scanImages: (workspacePath) => ipcRenderer.invoke('images:scan', workspacePath),
  readAudio: (workspacePath, name) => ipcRenderer.invoke('audio:read', workspacePath, name),
  importImage: (workspacePath, kind) => ipcRenderer.invoke('images:import', workspacePath, kind),
  renameImage: (workspacePath, oldName, newName) => ipcRenderer.invoke('images:rename', workspacePath, oldName, newName),
  importImageData: (workspacePath, fileName, base64Data) =>
    ipcRenderer.invoke('images:importData', workspacePath, fileName, base64Data),

  refocusWindow: () => ipcRenderer.invoke('window:refocus'),
  softRefocusWindow: () => ipcRenderer.invoke('window:softRefocus'),

  // 창을 닫거나 새로고침하기 전: 메인이 번호(id)와 함께 물으면 화면이 남은 글을 저장하고 'ok'·'asking'·'cancel' 로 답한다.
  onBeforeClose: (callback) => {
    const listener = (_event, id) => callback(id)
    ipcRenderer.on('window:before-close', listener)
    ipcRenderer.send('window:close-ready', true)
    return () => {
      ipcRenderer.removeListener('window:before-close', listener)
      ipcRenderer.send('window:close-ready', false)
    }
  },
  answerBeforeClose: (id, answer) => ipcRenderer.send('window:close-answer', id, answer),

  onWatchEvent: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('watch:event', listener)
    return () => ipcRenderer.removeListener('watch:event', listener)
  },

  // 메뉴 "설정"의 값. getSettings 는 시작할 때 한 번, onSettingsChanged 는 메뉴에서 바꿀 때마다 받는다.
  getSettings: () => ipcRenderer.invoke('settings:get'),
  onSettingsChanged: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('settings:changed', listener)
    return () => ipcRenderer.removeListener('settings:changed', listener)
  },

  // 메뉴 "편집" > "문서 기록" — 화면의 문서 기록 창을 연다.
  onMenuOpenDocHistory: (callback) => {
    const listener = () => callback()
    ipcRenderer.on('menu:open-doc-history', listener)
    return () => ipcRenderer.removeListener('menu:open-doc-history', listener)
  },
  // 모바일 접속(폰 읽기 전용 서버) 창: 상태·켜기/끄기·포트·토큰. 메뉴 "설정" > "모바일 접속…" 이 창을 연다.
  getMobileStatus: () => ipcRenderer.invoke('mobile:status'),
  setMobileEnabled: (enabled) => ipcRenderer.invoke('mobile:setEnabled', enabled),
  setMobilePort: (port) => ipcRenderer.invoke('mobile:setPort', port),
  getMobileToken: () => ipcRenderer.invoke('mobile:getToken'),
  newMobileToken: () => ipcRenderer.invoke('mobile:newToken'),
  copyText: (text) => ipcRenderer.invoke('clipboard:writeText', text),
  pasteClipboard: (singleLine) => ipcRenderer.invoke('clipboard:paste', singleLine),
  onMenuOpenMobileAccess: (callback) => {
    const listener = () => callback()
    ipcRenderer.on('menu:open-mobile-access', listener)
    return () => ipcRenderer.removeListener('menu:open-mobile-access', listener)
  },
  // 메뉴 "편집" > "링크 점검" — 화면의 링크 점검 창을 연다.
  onMenuOpenLinkCheck: (callback) => {
    const listener = () => callback()
    ipcRenderer.on('menu:open-link-check', listener)
    return () => ipcRenderer.removeListener('menu:open-link-check', listener)
  },
  // 메뉴 "편집" > "문서 점검" — 화면의 문서 점검 창을 연다.
  onMenuOpenDocCheck: (callback) => {
    const listener = () => callback()
    ipcRenderer.on('menu:open-doc-check', listener)
    return () => ipcRenderer.removeListener('menu:open-doc-check', listener)
  },

  // 메뉴 "설정" > "단축키…" — 화면의 단축키 설정 창을 연다.
  onMenuOpenShortcuts: (callback) => {
    const listener = () => callback()
    ipcRenderer.on('menu:open-shortcuts', listener)
    return () => ipcRenderer.removeListener('menu:open-shortcuts', listener)
  },

  // 메뉴 "설정" > "상용구 불러오기…" — 상용구 창의 "폴더별 사용" 탭을 연다.
  onMenuOpenSnippetLoad: (callback) => {
    const listener = () => callback()
    ipcRenderer.on('menu:open-snippet-load', listener)
    return () => ipcRenderer.removeListener('menu:open-snippet-load', listener)
  },

  // 메인이 알리는 경고({ title, message }). 화면이 앱 안의 창으로 띄운다.
  onAppWarning: (callback) => {
    const listener = (_event, warning) => callback(warning)
    ipcRenderer.on('app:warning', listener)
    return () => ipcRenderer.removeListener('app:warning', listener)
  },
  onMenuChooseWorkspace: (callback) => {
    const listener = () => callback()
    ipcRenderer.on('menu:choose-workspace', listener)
    return () => ipcRenderer.removeListener('menu:choose-workspace', listener)
  },
})
