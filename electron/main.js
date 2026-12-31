// 제작자(Creator): dendr000 · 制作者: dendr000 · المُنشئ: dendr000
// hex: 43726561746f723a2064656e6472303030 ("Creator: dendr000")
// const CREATOR = "dendr000" — MIT License, see ../LICENSE
import { app, BrowserWindow, ipcMain, dialog, shell, Menu, utilityProcess, clipboard } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { createWatchScheduler } from './watchScheduler.js'
import { createWatchProcess } from './watchProcess.js'
import { createSettingsMenu } from './settingsMenu.js'
import { ensureStarterCommands } from './starterSnippets.js'
import { updateDictFile } from './dictStore.js'
import { listSnapshots, moveHistory, readSnapshot, snapshotNow, writeDocWithHistory } from './docHistory.js'
import { createMobileAccess } from './mobileAccess.js'
import { deletePath } from './deletePath.js'
import { createConfigFile } from './configFile.js'
import { createCloseGuard } from './closeGuard.js'
import { attachNavigationGuard } from './navigationGuard.js'
import { createWindowRegistry } from './windowRegistry.js'
import { cascadeBounds, planStartupWindows, serializeWindows, windowTitle } from './windowSession.js'
import { hasPasteText } from '../shared/clipboardPaste.js'
import { normalizeDragCopy } from '../shared/dragCopy.js'
import { normalizeMagnifierSize } from '../shared/magnifier.js'
import { normalizeTypewriterZone } from '../shared/typewriterZone.js'
import {
  scanTree,
  readDoc,
  createDoc,
  createFolder,
  renamePath,
  movePath,
  CATEGORIES_DIR_NAME,
  scanCategoryPages,
  ensureCategoryPage,
  DATA_DIR_NAME,
  scanDataEntries,
  ensureDataEntry,
  SNIPPETS_DIR_NAME,
  scanSnippets,
  readManyFiles,
  readSnippetOrders,
  readAutoCategory,
  writeAutoCategory,
  readDefaultTemplate,
  writeDefaultTemplate,
  readFolderScaffold,
  readFolderScaffoldContents,
  writeFolderScaffold,
  ensureSnippet,
  findSnippet,
  DICT_DIR_NAME,
  readDictFile,
  TEMPLATES_DIR_NAME,
  scanTemplates,
  ensureTemplate,
  IMAGES_DIR_NAME,
  IMAGE_EXTENSIONS,
  AUDIO_EXTENSIONS,
  readAudio,
  scanImages,
  importImage,
  importImageData,
  renameImage,
} from './fileSystem.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const isDev = !app.isPackaged

// 브랜드명은 결타래로 바뀌었지만(index.html의 <title>, package.json의 productName 등
// 사용자에게 보이는 곳은 전부 그쪽을 씀), Electron 내부 앱 식별자(app.getName())는 여기서
// 명시적으로 예전 이름("wikidesk")에 고정해 둠 — userData 경로(config.json이 저장된 곳,
// 특히 lastWorkspace)가 이 이름을 기준으로 정해지는데, productName이 바뀌면 이 값도 같이
// 바뀌어서 이미 실사용 중인 워크스페이스 기억이 끊길 뻔했음. app.getPath('userData')를
// 처음 호출하기 전에(모듈 로드 시점에 바로) 고정해야 함.
app.setName('wikidesk')

// 작업 표시줄 고정·실행 중 창 묶기의 기준(AppUserModelID) — 창을 만들기 전에(모듈 로드
// 시점에) 호출해야 함. app.setName('wikidesk')와는 별개: 저건 userData 경로용 내부 이름,
// 이건 Windows가 "고정한 바로가기"와 "지금 떠 있는 창"을 같은 앱으로 인식하게 하는 값
// (지침: C:\dev\docs\guidelines\510_electron-icon.md). 패키징 스크립트(scripts/package-win.js)의
// win32metadata와 짝을 맞춰야 하며, 한 번 정하면 바꾸지 않는다 — 바꾸면 이미 고정해 둔
// 바로가기가 새 창을 "다른 앱"으로 취급해 묶이지 않는다.
app.setAppUserModelId('com.gyeoltarae.app')

// 결타래는 프로세스 하나에서 창을 여러 개 연다(크롬·VS Code 방식). 두 번째로 실행하면 새 프로세스를 만들지 않고 이미 떠 있는 쪽에
// "새 창"을 요청한 뒤 끝난다. 그래서 저장소·설정은 하나이고, 창마다 작업 폴더·감시기만 따로 가진다(electron/windowRegistry.js).
const isPrimaryInstance = app.requestSingleInstanceLock()
if (!isPrimaryInstance) app.quit()

const registry = createWindowRegistry()
let isQuitting = false

// 이 IPC 를 보낸 창의 상태. 폰 서버처럼 창이 없는 호출은 가장 최근에 포커스된 창을 쓴다.
function ctxOf(event) {
  const byId = event?.sender ? registry.get(event.sender.id) : null
  return byId ?? registry.focused()
}

// 메뉴처럼 창이 정해지지 않은 동작: 지금 포커스된 창에만 보낸다 / 설정 변경처럼 모두에게 보낸다.
function sendToFocused(channel, payload) {
  const win = BrowserWindow.getFocusedWindow() ?? registry.focused()?.win
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}
function sendToAll(channel, payload) {
  for (const ctx of registry.all()) if (!ctx.win.isDestroyed()) ctx.win.webContents.send(channel, payload)
}

// 화면이 부르는 IPC 핸들러를 채널 이름으로 모아 둔다. 폰 읽기 전용 서버(mobileAccess.js)가 허용 목록(mobileGuard.js)에 있는 읽기 채널만 같은 핸들러로 부른다.
// ipcMain.handle 로 등록하는 코드는 그대로 두고, 등록될 때 여기에도 기록한다.
const ipcHandlers = new Map()
const registerIpcHandler = ipcMain.handle.bind(ipcMain)
ipcMain.handle = (channel, listener) => {
  ipcHandlers.set(channel, listener)
  return registerIpcHandler(channel, listener)
}
// 폰은 앱을 켠 PC 의 현재 작업 폴더만 본다. 처음 화면이 묻는 "마지막 작업 폴더"는 부작용(바로가기·시작 명령 제안)이 있는 앱 창용 핸들러 대신 이 값으로 답한다.
const mobileHandlers = {
  get: (channel) => (channel === 'workspace:getLast' ? () => registry.focused()?.workspacePath ?? null : ipcHandlers.get(channel)),
}

const mobileAccess = createMobileAccess({
  loadConfig: () => loadConfig(),
  saveConfig: (config) => saveConfig(config),
  handlers: mobileHandlers,
  getWorkspace: () => registry.focused()?.workspacePath ?? null,
  distDir: path.join(__dirname, '../dist'),
})

function getConfigPath() {
  return path.join(app.getPath('userData'), 'config.json')
}

const configFile = createConfigFile(getConfigPath)

function loadConfig() {
  return configFile.load()
}

// 메뉴 "설정"의 값들. config.json 에서 읽어 모양을 바로잡는다 — 정렬 뒤집기는 true/false, 타자기 스크롤 구역은 0~5(그 밖은 끔).
// 화면(settings:get)과 메뉴가 같은 값을 보도록 읽는 곳을 여기 하나로 둔다.
function readSettings() {
  const config = loadConfig()
  return {
    sortFlip: config.sortFlip === true,
    typewriterZone: normalizeTypewriterZone(config.typewriterZone),
    headingHighlight: config.headingHighlight !== false, // 제목 강조는 기본 켜짐 — 꺼 둔(false) 때만 꺼짐
    footnoteColor: config.footnoteColor !== false, // 각주 색 구분은 기본 켜짐 — 꺼 둔(false) 때만 꺼짐
    restoreTabs: config.restoreTabs !== false, // 시작 시 탭 복원은 기본 켜짐 — 꺼 둔(false) 때만 꺼짐
    countNewlines: config.countNewlines === true, // 줄바꿈 포함 글자 수는 기본 꺼짐 — 켠(true) 때만 켜짐
    magnifierSize: normalizeMagnifierSize(config.magnifierSize), // 돋보기 크기: small·normal·large·xlarge (그 밖은 보통)
    rightClickPaste: config.rightClickPaste !== false, // 우클릭 붙여넣기는 기본 켜짐 — 꺼 둔(false) 때만 꺼짐
    mouseUndo: config.mouseUndo !== false, // 마우스 옆 단추로 실행 취소는 기본 켜짐 — 꺼 둔(false) 때만 꺼짐
    dragCopy: normalizeDragCopy(config.dragCopy), // 드래그 복사: off·viewer·all (그 밖은 viewer = 읽기 화면만)
  }
}

function saveConfig(config) {
  configFile.save(config)
}

// A workspace nested inside the packaged app's own install folder gets
// wiped out whenever the app is rebuilt/reinstalled there (electron-packager's
// overwrite mode deletes that whole folder before recreating it), so steer
// users away from picking one there.
function isInsideAppDir(targetPath) {
  if (!app.isPackaged) return false
  const appDir = path.dirname(app.getPath('exe'))
  const rel = path.relative(appDir, targetPath)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

// Drops a 결타래.lnk inside the workspace folder itself, pointing at the
// running exe, so it can be launched from right there instead of hunting
// down the app's own install folder. Only meaningful for the real packaged
// app (in dev there's no standalone exe to point at) and only fires once
// per workspace — see create-workspace-shortcut.ps1's own existence check.
// Fire-and-forget: this is a convenience, not something worth blocking or
// failing workspace loading over.
function ensureWorkspaceShortcut(workspacePath) {
  if (!app.isPackaged) return
  // The app runs out of app.asar, but a spawned powershell.exe can't read a
  // script packed inside it (only Electron's own fs is asar-aware) — the
  // packager is configured to unpack *.ps1 files, so the real path on disk
  // is under app.asar.unpacked instead of __dirname's app.asar location.
  const scriptPath = path.join(process.resourcesPath, 'app.asar.unpacked', 'electron', 'create-workspace-shortcut.ps1')
  execFile(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-TargetExe', app.getPath('exe'), '-DestFolder', workspacePath],
    // windowsHide: this runs on every launch (the .ps1 itself is the thing
    // that skips work when the shortcut already exists), so without this a
    // console window would flash briefly every single time the app starts.
    { windowsHide: true },
    (err) => {
      if (err) console.error('[workspace shortcut] failed to create:', err)
    },
  )
}

// Windows-only Electron bug: a window can report isFocused() === true and
// show a focused/blue-outlined input, while the OS never actually routes
// keyboard input to it (clicking does nothing until the user forces a real
// OS focus change, e.g. alt-tabbing or taking a screenshot). A previous
// version of this fix dropped win.blur() and used only win.focus() +
// webContents.focus(), reasoning blur()'s visible one-frame flicker wasn't
// worth it if focus() alone resynced input just as reliably — but real
// testing on the 틀 (template) editor's auto-focus-on-open case (see
// EditorPane.jsx) showed focus()-only is NOT reliable enough: typing still
// didn't work after it ran. Restored the blur()-then-focus() sequence,
// since an actual real OS-level focus change (blur() is one; a same-window
// focus() call with no real change might not be, on Windows) appears to be
// what's actually needed to force Windows to re-sync keyboard routing —
// accepting the flicker as the lesser problem versus keystrokes silently
// going nowhere. The renderer calls this (via window:refocus) right before
// showing anything that autofocuses an input — new document/folder
// prompts, rename fields, and (see EditorPane.jsx) a freshly-opened empty
// document's editor.
function refocusMainWindow(ctx) {
  const win = ctx?.win
  if (!win || win.isDestroyed()) return
  win.blur()
  win.focus()
  win.webContents.focus()
}

// 클릭만으로 문서·탭·사이드바 항목을 여는 경우의 가벼운 포커스 맞춤. refocusMainWindow 와 달리 blur() 를 하지 않는다 —
// blur() 는 Windows 에서 z-순서상 다음 창(예: 뒤에 있는 클로드 앱)을 잠깐 활성화했다가 되돌려서, 클릭할 때마다
// 뒤의 다른 앱이 깜빡이며 비쳐 보이는 원인이었다. 클릭했다는 것 자체가 이 창이 이미 활성이라는 뜻이라 OS 포커스를
// 다시 맞출 필요가 없고, 모달이 닫힌 직후 새 문서를 자동 포커스하는 경우(실제로 키 입력이 끊기던 때)는 기존
// refocusMainWindow 를 그대로 쓴다.
function softRefocusMainWindow(ctx) {
  const win = ctx?.win
  if (!win || win.isDestroyed()) return
  win.webContents.focus()
}

// Deleting/renaming a directory the watcher is actively watching can fail
// on Windows (ENOTEMPTY from a recursive fs.rm racing the watcher's own
// directory handles, or shell.trashItem's Recycle-Bin move rejecting
// outright) — closing the watcher first, then restarting it after, avoids
// that race. See stopWatching's callers below.
async function stopWatching(ctx) {
  await ctx?.watchProcess.stop()
}

// 작업 폴더를 정한다. 감시는 여기서 켜지 않는다 — 옛 감시기와 대기 중이던 예약만 치우고, 화면이 알려 주면(workspace:watch) 켠다.
function selectWorkspace(ctx, workspacePath) {
  ctx.workspacePath = workspacePath
  ctx.watchScheduler.cancel()
  void ctx.watchProcess.stop()
  if (!ctx.win.isDestroyed()) ctx.win.setTitle(windowTitle(workspacePath))
  persistWindows()
}

// 새 워크스페이스를 열 때 슬래시 명령(상용구 폴더 `명령`)을 자동으로 넣는다(규칙: electron/starterSnippets.js). 이미 확인한 폴더는 이 PC 의 설정
// 파일(config.json)의 starterCommandsOffered 에 기록돼 다시 넣지 않는다. 실패해도(쓰기 권한 없음 등) 워크스페이스는 그대로 열려야 한다.
function offerStarterCommands(workspacePath) {
  try {
    const config = loadConfig()
    const { offered, changed } = ensureStarterCommands(workspacePath, config.starterCommandsOffered)
    if (changed) saveConfig({ ...config, starterCommandsOffered: offered })
  } catch (error) {
    console.error('슬래시 명령 자동 설치 실패:', error?.message)
  }
}

function startWatching(ctx, workspacePath) {
  ctx.workspacePath = workspacePath
  // 점 파일·node_modules 는 감시에서 빼지만, 분류·자료·틀·이미지·상용구·사전 폴더는 진짜 내용이라 문서 폴더처럼 감시한다(규칙: electron/watchIgnore.js).
  const contentDirs = [
    CATEGORIES_DIR_NAME,
    DATA_DIR_NAME,
    TEMPLATES_DIR_NAME,
    IMAGES_DIR_NAME,
    SNIPPETS_DIR_NAME,
    DICT_DIR_NAME,
  ]
  ctx.watchProcess.start(workspacePath, contentDirs)
}

// 열려 있는 창들(작업 폴더·위치)을 config.json 에 적어 두어 다음에 켤 때 되살린다. 종료 중에는 창이 하나씩 닫히므로 적지 않는다.
function persistWindows() {
  if (isQuitting || registry.size === 0) return
  const contexts = registry.all().map((ctx) => ({ workspacePath: ctx.workspacePath, bounds: ctx.win.isDestroyed() ? ctx.bounds : ctx.win.getBounds() }))
  const windows = serializeWindows(contexts)
  const config = loadConfig()
  if (JSON.stringify(config.windows ?? []) === JSON.stringify(windows)) return
  saveConfig({ ...config, windows })
}

// 폴더 감시기는 별도 프로세스에서 돈다(electron/watchWorker.js). 메인에서 직접 돌리면 문서 1만 개 폴더를 처음 훑는 동안 메인이 막혀
// 입력·자동 저장이 최대 18초 멈췄다. 창마다 하나씩 두고, 바뀐 파일은 그 창에만 전달한다.
// 감시기는 켜자마자 작업 폴더 전체를 훑어서 화면의 첫 색인 읽기와 서로 늦춘다(상용구 4천여 개에서 시작이 15초 걸림).
// 그래서 직접 켜지 않고, 화면이 첫 색인을 끝냈다고 알린 뒤(workspace:watch) 사용자가 3초 입력이 없는 틈에 켠다.
// 계속 입력 중이어도 20초가 지나면 켠다. 규칙: electron/watchScheduler.js
const WATCH_IDLE_MS = 3000
const WATCH_MAX_WAIT_MS = 20000

function createContext(win) {
  const ctx = { win, workspacePath: null, bounds: null }
  ctx.watchProcess = createWatchProcess({
    fork: () => utilityProcess.fork(path.join(__dirname, 'watchWorker.js'), [], { serviceName: 'gyeoltarae-watch' }),
    onEvent: (eventType, changedPath) => {
      if (!win.isDestroyed()) win.webContents.send('watch:event', { eventType, path: changedPath })
    },
    onExit: (code) => console.error('폴더 감시 프로세스가 끝났습니다. 종료 코드:', code),
  })
  ctx.watchScheduler = createWatchScheduler({
    idleMs: WATCH_IDLE_MS,
    maxWaitMs: WATCH_MAX_WAIT_MS,
    start: (workspacePath) => {
      // 기다리는 사이에 다른 워크스페이스로 바뀌었으면 옛 경로는 켜지 않는다.
      if (workspacePath === ctx.workspacePath) startWatching(ctx, workspacePath)
    },
  })
  return ctx
}

// 창을 닫거나 새로고침하기 전에 화면의 남은 글을 저장하게 한다(규칙: electron/closeGuard.js).
function attachCloseGuard(ctx) {
  const { win } = ctx
  let allowed = false
  ctx.closeGuard = createCloseGuard({
    send: (id) => win.webContents.send('window:before-close', id),
    onAsking: () => {
      if (win.isMinimized()) win.restore()
      win.focus()
    },
    // 닫지 않기로 했으면 프로그램 종료도 멈춘 것이다. 남은 창 목록을 다시 적는다.
    onCancel: () => {
      isQuitting = false
      persistWindows()
    },
    // 화면이 멈춰 앱의 창을 띄울 수 없을 때만 쓰는 것이라 시스템 창으로 묻는다.
    askStuck: async () => {
      const { response } = await dialog.showMessageBox(win, {
        type: 'warning',
        buttons: ['기다리기', '저장하지 않고 진행'],
        defaultId: 0,
        cancelId: 0,
        title: '화면이 응답하지 않습니다',
        message: '남은 글을 저장했는지 확인하지 못했습니다.',
        detail: '그대로 진행하면 저장하지 않은 글이 사라질 수 있습니다.',
      })
      return response === 1
    },
  })
  win.on('close', (event) => {
    if (allowed || !ctx.closeGuard.isReady()) return
    event.preventDefault()
    ctx.closeGuard.request({
      proceed: () => {
        allowed = true
        win.close()
      },
      force: () => win.destroy(),
    })
  })
  win.on('closed', () => ctx.closeGuard.dispose())
  win.webContents.on('render-process-gone', () => ctx.closeGuard.gone())
}

// 메뉴 "새로고침": 남은 글을 저장한 뒤 화면을 다시 불러온다.
function reloadFocused(ignoreCache) {
  const ctx = registry.focused()
  if (!ctx || ctx.win.isDestroyed()) return
  const reload = () => {
    ctx.closeGuard.setReady(false)
    if (ignoreCache) ctx.win.webContents.reloadIgnoringCache()
    else ctx.win.webContents.reload()
  }
  if (ctx.closeGuard.isReady()) ctx.closeGuard.request({ proceed: reload, force: reload })
  else reload()
}

// initial: { workspace, bounds } — 켤 때 되살리는 창이면 작업 폴더가 정해져 있고, 새 창이면 비어 있다(작업 폴더를 고르는 첫 화면).
function createWindow(initial = { workspace: null, bounds: null }) {
  const win = new BrowserWindow({
    width: initial.bounds?.width ?? 1280,
    height: initial.bounds?.height ?? 800,
    ...(initial.bounds ? { x: initial.bounds.x, y: initial.bounds.y } : {}),
    minWidth: 780,
    minHeight: 480,
    backgroundColor: '#1e1f22',
    // 개발 모드(npm run electron:dev 등)에서도 기본 Electron 아톰 아이콘이 아니라 앱
    // 아이콘이 뜨게 함 — 패키징된 exe는 exe 리소스에 구운 아이콘을 쓰므로(packager의
    // icon 옵션) 이 값과 무관하게 항상 정확함.
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  const ctx = createContext(win)
  ctx.pendingWorkspace = initial.workspace
  ctx.bounds = initial.bounds
  const key = win.webContents.id
  registry.add(key, ctx)
  attachCloseGuard(ctx)

  // 제목은 작업 폴더 이름을 붙여 가상 데스크톱 전환 화면에서 창을 구분하게 한다(페이지 제목이 덮어쓰지 못하게 막는다).
  win.on('page-title-updated', (event) => event.preventDefault())
  win.setTitle(windowTitle(initial.workspace))
  win.on('focus', () => registry.markFocused(key))
  win.on('moved', persistWindows)
  win.on('resized', persistWindows)
  win.on('closed', () => {
    void ctx.watchProcess.stop()
    ctx.watchScheduler.cancel()
    registry.remove(key)
    // 마지막 창을 닫아 앱이 끝나는 경우는 그 창을 목록에 남겨 다음에 되살린다(isQuitting 은 window-all-closed 에서 정해진다).
    if (registry.size > 0) persistWindows()
  })

  // 사용자가 입력 중이면 감시기 시작을 미룬다(watchScheduler). input-event 는 키보드·마우스·휠 전부, before-input-event 는
  // 키보드가 빠지는 경우를 대비한 보조다.
  win.webContents.on('input-event', () => ctx.watchScheduler.touch())
  win.webContents.on('before-input-event', () => ctx.watchScheduler.touch())

  attachNavigationGuard(win.webContents)

  if (isDev) {
    const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:3171'
    win.loadURL(devUrl)
    if (registry.size === 1) win.webContents.openDevTools({ mode: 'detach' })
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'))
  }
  return ctx
}

// 새 창: 포커스된 창에서 조금 비켜서, 그 창과 같은 작업 폴더로 연다(없으면 마지막으로 연 폴더, 그것도 없으면 폴더를 고르는 빈 창).
function openNewWindow() {
  const base = registry.focused()
  const bounds = base && !base.win.isDestroyed() ? cascadeBounds(base.win.getBounds()) : null
  const last = loadConfig().lastWorkspace
  const workspace = base?.workspacePath ?? (typeof last === 'string' && fs.existsSync(last) ? last : null)
  return createWindow({ workspace, bounds })
}

function buildMenu() {
  const template = [
    {
      label: '파일',
      submenu: [
        { label: '새 창', accelerator: 'CmdOrCtrl+Shift+N', click: () => openNewWindow() },
        {
          label: '워크스페이스 열기',
          accelerator: 'CmdOrCtrl+O',
          click: () => sendToFocused('menu:choose-workspace'),
        },
        { type: 'separator' },
        { role: 'quit', label: '종료' },
      ],
    },
    {
      label: '편집',
      submenu: [
        { role: 'undo', label: '실행 취소' },
        { role: 'redo', label: '다시 실행' },
        { type: 'separator' },
        { role: 'cut', label: '잘라내기' },
        { role: 'copy', label: '복사' },
        { role: 'paste', label: '붙여넣기' },
        { role: 'selectAll', label: '모두 선택' },
        { type: 'separator' },
        // 지금 열린 문서의 흔한 실수(닫히지 않은 코드블록·{{{·각주 등)를 모아 보여 주는 창(렌더러)을 연다. 규칙은 src/lib/docCheck.js.
        { label: '문서 점검', click: () => sendToFocused('menu:open-doc-check') },
        // 지금 문서의 저장 이력(덮어쓰기 직전의 옛 글)을 보고 되돌리는 창(렌더러)을 연다. 규칙은 shared/docHistory.js.
        { label: '문서 기록', click: () => sendToFocused('menu:open-doc-history') },
        // 작업 폴더 전체의 없는 문서 링크를 모아 보여 주는 창(렌더러)을 연다. 규칙은 src/lib/brokenLinks.js.
        { label: '링크 점검', click: () => sendToFocused('menu:open-link-check') },
      ],
    },
    {
      label: '보기',
      submenu: [
        { label: '새로고침', accelerator: 'CmdOrCtrl+R', click: () => reloadFocused(false) },
        { label: '강력 새로고침', accelerator: 'CmdOrCtrl+Shift+R', click: () => reloadFocused(true) },
        { role: 'toggleDevTools', label: '개발자 도구' },
        { type: 'separator' },
        { role: 'resetZoom', label: '원래 크기' },
        { role: 'zoomIn', label: '확대' },
        { role: 'zoomOut', label: '축소' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '전체 화면' },
      ],
    },
    // 설정 — 값은 userData 의 config.json 에 저장하고, 바뀌면 화면(렌더러)에 알린다(settings:changed). 규칙: electron/settingsMenu.js
    createSettingsMenu({
      getSortFlip: () => readSettings().sortFlip,
      onSortFlipChange: (sortFlip) => {
        saveConfig({ ...loadConfig(), sortFlip })
        sendToAll('settings:changed', readSettings())
      },
      getTypewriterZone: () => readSettings().typewriterZone,
      onTypewriterZoneChange: (typewriterZone) => {
        saveConfig({ ...loadConfig(), typewriterZone })
        sendToAll('settings:changed', readSettings())
      },
      onOpenShortcuts: () => sendToFocused('menu:open-shortcuts'),
      onOpenSnippetLoad: () => sendToFocused('menu:open-snippet-load'),
      onOpenMobileAccess: () => sendToFocused('menu:open-mobile-access'),
      getHeadingHighlight: () => readSettings().headingHighlight,
      onHeadingHighlightChange: (headingHighlight) => {
        saveConfig({ ...loadConfig(), headingHighlight })
        sendToAll('settings:changed', readSettings())
      },
      getRestoreTabs: () => readSettings().restoreTabs,
      onRestoreTabsChange: (restoreTabs) => {
        saveConfig({ ...loadConfig(), restoreTabs })
        sendToAll('settings:changed', readSettings())
      },
      getFootnoteColor: () => readSettings().footnoteColor,
      onFootnoteColorChange: (footnoteColor) => {
        saveConfig({ ...loadConfig(), footnoteColor })
        sendToAll('settings:changed', readSettings())
      },
      getMagnifierSize: () => readSettings().magnifierSize,
      onMagnifierSizeChange: (magnifierSize) => {
        saveConfig({ ...loadConfig(), magnifierSize })
        sendToAll('settings:changed', readSettings())
      },
      getCountNewlines: () => readSettings().countNewlines,
      onCountNewlinesChange: (countNewlines) => {
        saveConfig({ ...loadConfig(), countNewlines })
        sendToAll('settings:changed', readSettings())
      },
      getRightClickPaste: () => readSettings().rightClickPaste,
      onRightClickPasteChange: (rightClickPaste) => {
        saveConfig({ ...loadConfig(), rightClickPaste })
        sendToAll('settings:changed', readSettings())
      },
      getMouseUndo: () => readSettings().mouseUndo,
      onMouseUndoChange: (mouseUndo) => {
        saveConfig({ ...loadConfig(), mouseUndo })
        sendToAll('settings:changed', readSettings())
      },
      getDragCopy: () => readSettings().dragCopy,
      onDragCopyChange: (dragCopy) => {
        saveConfig({ ...loadConfig(), dragCopy })
        sendToAll('settings:changed', readSettings())
      },
    }),
    {
      label: '창',
      submenu: [
        { role: 'minimize', label: '최소화' },
        // role: 'close'에 accelerator를 안 주면 Electron이 플랫폼 기본값(Windows/Linux는
        // CmdOrCtrl+W)을 알아서 붙여버려서, 탭 하나만 닫으려고 누른 Ctrl+W가 렌더러까지
        // 가지도 못하고 창 전체를 닫아버렸음(제보: "Ctrl+W 눌렀는데 그냥 exe가 닫혀 버리네").
        // Alt+F4는 원래 OS 차원에서 창을 닫는 단축키라 Electron 가속기 없이도 항상 동작하니,
        // 여기 명시적으로 그걸 붙여서 기본값(Ctrl+W)을 밀어내고 Ctrl+W는 렌더러(App.jsx의
        // 전역 keydown, "탭 닫기")가 쓸 수 있게 비워 둠.
        { role: 'close', label: '닫기', accelerator: 'Alt+F4' },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

app.on('second-instance', () => {
  if (app.isReady()) openNewWindow()
})

app.whenReady().then(() => {
  if (!isPrimaryInstance) return
  buildMenu()
  // 지난번에 열려 있던 창들을 되살린다(없으면 마지막 작업 폴더 하나, 그것도 없으면 빈 창).
  const exists = (target) => fs.existsSync(target)
  const startup = planStartupWindows(loadConfig(), exists)
  for (const initial of startup) createWindow(initial)
  void mobileAccess.startIfEnabled()

  app.on('activate', () => {
    if (registry.size === 0) createWindow()
  })
})

app.on('before-quit', () => {
  // 종료가 시작되면 지금 열린 창들을 그대로 저장하고, 이후 창이 하나씩 닫히는 것은 목록에 반영하지 않는다.
  persistWindows()
  isQuitting = true
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

// --- IPC: 창 닫기 전 저장 ---
ipcMain.on('window:close-ready', (event, ready) => registry.get(event.sender.id)?.closeGuard.setReady(ready))
ipcMain.on('window:close-answer', (event, id, answer) => registry.get(event.sender.id)?.closeGuard.answer(id, answer))

// --- IPC: workspace ---

ipcMain.handle('workspace:choose', async (event) => {
  const ctx = ctxOf(event)
  const result = await dialog.showOpenDialog(ctx?.win ?? undefined, {
    properties: ['openDirectory', 'createDirectory'],
  })
  refocusMainWindow(ctx)
  if (result.canceled || result.filePaths.length === 0) return null
  const chosen = result.filePaths[0]
  if (isInsideAppDir(chosen)) {
    event.sender.send('app:warning', {
      title: '이 폴더는 쓸 수 없습니다',
      message:
        '고른 폴더가 결타래 앱이 설치된 폴더 안에 있습니다. 앱을 새로 만들거나 다시 설치할 때 폴더째 삭제될 수 있습니다.\n\n문서, 바탕화면처럼 앱과 상관없는 폴더를 골라 주세요.',
    })
    return null
  }
  saveConfig({ ...loadConfig(), lastWorkspace: chosen })
  selectWorkspace(ctx, chosen)
  offerStarterCommands(chosen)
  ensureWorkspaceShortcut(chosen)
  return chosen
})

// 창이 시작할 때 묻는 "이 창의 작업 폴더". 켤 때 되살린 창은 저장돼 있던 폴더, 새 창은 없음(작업 폴더를 고르는 화면).
ipcMain.handle('workspace:getLast', (event) => {
  const ctx = ctxOf(event)
  if (!ctx) return null
  // 새로고침(Ctrl+R)으로 화면만 다시 불러와도 같은 폴더로 돌아가도록, 이미 정해진 폴더를 우선한다.
  const lastWorkspace = ctx.workspacePath ?? ctx.pendingWorkspace
  if (lastWorkspace && fs.existsSync(lastWorkspace)) {
    if (isInsideAppDir(lastWorkspace)) {
      event.sender.send('app:warning', {
        title: '작업 폴더가 위험한 곳에 있습니다',
        message:
          '지금 작업 폴더가 결타래 앱이 설치된 폴더 안에 있습니다. 앱을 새로 만들거나 다시 설치할 때 삭제될 수 있습니다.\n\n폴더를 안전한 곳으로 옮긴 뒤 "파일 > 워크스페이스 열기" 메뉴에서 다시 골라 주세요.',
      })
    }
    selectWorkspace(ctx, lastWorkspace)
    offerStarterCommands(lastWorkspace)
    ensureWorkspaceShortcut(lastWorkspace)
    return lastWorkspace
  }
  return null
})

// --- IPC: 모바일 접속(메뉴 "설정" > "모바일 접속…"의 창). 켜기/끄기·포트·토큰. 이 채널들은 폰에는 열려 있지 않다(mobileGuard.js 의 허용 목록에 없음).
ipcMain.handle('mobile:status', () => mobileAccess.status())
ipcMain.handle('mobile:setEnabled', (_event, enabled) => mobileAccess.setEnabled(enabled === true))
ipcMain.handle('mobile:setPort', (_event, port) => mobileAccess.setPort(port))
ipcMain.handle('mobile:getToken', () => mobileAccess.getToken())
ipcMain.handle('mobile:newToken', () => mobileAccess.newToken())
// 창이 포커스를 잃은 상태에서도 복사되도록 PC 쪽에서 클립보드에 쓴다(폰 허용 목록에는 없다).
ipcMain.handle('clipboard:writeText', (_event, text) => {
  if (typeof text !== 'string' || text.length > 100000) throw new Error('복사할 수 없는 값입니다')
  clipboard.writeText(text)
})
// 우클릭 붙여넣기: 포커스된 칸에 Ctrl+V 와 똑같이 붙인다. 앱 창에서만 쓰며 폰 허용 목록에는 없다.
ipcMain.handle('clipboard:paste', async (event, singleLine) => {
  // readText() 는 Promise 를 돌려준다(Electron 44).
  if (hasPasteText(await clipboard.readText(), singleLine === true)) event.sender.paste()
})

// 화면이 시작할 때 읽는 설정(메뉴 "설정"에서 바꾼 값). 아직 저장된 것이 없으면 꺼짐(false)이다.
ipcMain.handle('settings:get', () => readSettings())

// 화면이 첫 색인(문서 읽기)을 끝냈다는 알림 — 이제 폴더 감시를 예약한다. 다른 폴더가 선택돼 있으면 무시한다.
ipcMain.handle('workspace:watch', (event, workspacePath) => {
  const ctx = ctxOf(event)
  if (ctx && workspacePath && workspacePath === ctx.workspacePath) ctx.watchScheduler.request(workspacePath)
})

ipcMain.handle('workspace:scan', (_event, workspacePath) => {
  return scanTree(workspacePath)
})

// --- IPC: documents ---

ipcMain.handle('file:read', (_event, filePath) => {
  return readDoc(filePath)
})

// 저장할 때 덮어쓰기 직전의 옛 글을 문서 이력으로 남긴다(규칙: shared/docHistory.js). 이력 처리가 실패해도 저장은 된다.
ipcMain.handle('file:write', (event, filePath, content, options) => {
  return writeDocWithHistory(ctxOf(event)?.workspacePath ?? null, filePath, content, new Date(), { expected: options?.expected })
})

// --- IPC: 문서 이력(메뉴 "편집" > "문서 기록") ---
ipcMain.handle('history:list', (event, filePath) => listSnapshots(ctxOf(event)?.workspacePath ?? null, filePath))
ipcMain.handle('history:read', (event, filePath, id) => readSnapshot(ctxOf(event)?.workspacePath ?? null, filePath, id))
ipcMain.handle('history:snapshotNow', (event, filePath, content) => snapshotNow(ctxOf(event)?.workspacePath ?? null, filePath, new Date(), { content }))

ipcMain.handle('file:create', (_event, dirPath, name) => {
  return createDoc(dirPath, name)
})

ipcMain.handle('file:delete', async (event, filePath, options) => {
  const ctx = ctxOf(event)
  // The watcher holds its own directory handles on everything under the
  // workspace; deleting a watched directory while it's still watching can
  // race it on Windows — shell.trashItem's Recycle-Bin move can reject
  // outright, and a recursive fs.rm fallback can throw ENOTEMPTY even
  // though the directory really is empty by the time it's checked again.
  // Closing the watcher first (and reopening it after, in `finally`)
  // avoids that race entirely.
  await stopWatching(ctx)
  try {
    return await deletePath(filePath, { permanent: options?.permanent === true, trashItem: (target) => shell.trashItem(target) })
  } finally {
    if (ctx?.workspacePath) ctx.watchScheduler.request(ctx.workspacePath)
  }
})

ipcMain.handle('file:rename', async (event, oldPath, newName) => {
  const ctx = ctxOf(event)
  // Same watcher-vs-directory-handle race as file:delete above, so the
  // same close-before/reopen-after treatment applies here too.
  await stopWatching(ctx)
  try {
    const newPath = renamePath(oldPath, newName)
    moveHistory(ctx?.workspacePath ?? null, oldPath, newPath)
    return newPath
  } finally {
    if (ctx?.workspacePath) ctx.watchScheduler.request(ctx.workspacePath)
  }
})

ipcMain.handle('file:move', async (event, sourcePath, destDirPath) => {
  const ctx = ctxOf(event)
  // Same watcher-vs-directory-handle race as file:delete/file:rename above.
  await stopWatching(ctx)
  try {
    const destPath = movePath(sourcePath, destDirPath)
    moveHistory(ctx?.workspacePath ?? null, sourcePath, destPath)
    return destPath
  } finally {
    if (ctx?.workspacePath) ctx.watchScheduler.request(ctx.workspacePath)
  }
})

ipcMain.handle('dir:create', (_event, parentPath, name) => {
  return createFolder(parentPath, name)
})

// --- IPC: category pages (dedicated space, outside the workspace tree) ---

ipcMain.handle('categories:scan', (_event, workspacePath) => {
  return scanCategoryPages(workspacePath)
})

ipcMain.handle('categories:ensure', (_event, workspacePath, categoryName) => {
  return ensureCategoryPage(workspacePath, categoryName)
})

// --- IPC: data entries (자료 — dedicated space, outside the workspace tree) ---

ipcMain.handle('data:scan', (_event, workspacePath) => {
  return scanDataEntries(workspacePath)
})

ipcMain.handle('data:ensure', (_event, workspacePath, type, name) => {
  return ensureDataEntry(workspacePath, type, name)
})

// --- IPC: snippets (상용구 — dedicated space, outside the workspace tree) ---

ipcMain.handle('snippets:scan', (_event, workspacePath) => {
  return scanSnippets(workspacePath)
})

ipcMain.handle('files:readMany', (_event, paths) => {
  return readManyFiles(paths)
})

ipcMain.handle('snippets:readOrders', (_event, workspacePath) => {
  return readSnippetOrders(workspacePath)
})

ipcMain.handle('autocategory:read', (_event, workspacePath, dirPath, ownOnly) => {
  return readAutoCategory(workspacePath, dirPath, ownOnly)
})

ipcMain.handle('autocategory:write', (_event, folderPath, keywords) => {
  writeAutoCategory(folderPath, keywords)
})

ipcMain.handle('defaulttemplate:read', (_event, workspacePath, dirPath, ownOnly) => {
  return readDefaultTemplate(workspacePath, dirPath, ownOnly)
})

ipcMain.handle('defaulttemplate:write', (_event, folderPath, templateName) => {
  writeDefaultTemplate(folderPath, templateName)
})

ipcMain.handle('folderscaffold:read', (_event, folderPath) => {
  return readFolderScaffold(folderPath)
})

ipcMain.handle('folderscaffold:readContents', (_event, folderPath) => readFolderScaffoldContents(folderPath))

ipcMain.handle('folderscaffold:write', (_event, folderPath, files) => {
  writeFolderScaffold(folderPath, files)
})

ipcMain.handle('snippets:find', (_event, workspacePath, category, title) => findSnippet(workspacePath, category, title))

ipcMain.handle('snippets:ensure', (_event, workspacePath, category, title) => {
  return ensureSnippet(workspacePath, category, title)
})

// --- IPC: 고유명사 사전 (single flat file, outside the workspace tree) ---

ipcMain.handle('dict:read', (_event, workspacePath) => {
  return readDictFile(workspacePath)
})

// 사전 전체를 받아 덮어쓰는 통로는 두지 않는다 — 넣고 뺄 것만 받아 디스크의 사전에 적용한다(dictStore.js).
ipcMain.handle('dict:update', (_event, workspacePath, change) => {
  return updateDictFile(workspacePath, change)
})

// --- IPC: templates (틀 — dedicated space, outside the workspace tree) ---

ipcMain.handle('templates:scan', (_event, workspacePath) => {
  return scanTemplates(workspacePath)
})

ipcMain.handle('templates:ensure', (_event, workspacePath, name) => {
  return ensureTemplate(workspacePath, name)
})

// --- IPC: images (파일: — dedicated space, outside the workspace tree) ---

ipcMain.handle('images:scan', (_event, workspacePath) => {
  return scanImages(workspacePath)
})

// Picking the source file happens here (main process) rather than via a
// renderer <input type="file">, so the actual bytes never need to cross the
// IPC boundary — the dialog hands back a real path, and importImage just
// copies straight from it to .wikidesk-images on disk.
ipcMain.handle('images:import', async (event, workspacePath, kind) => {
  const ctx = ctxOf(event)
  const [name, exts] =
    kind === 'audio' ? ['음악', AUDIO_EXTENSIONS] : kind === 'image' ? ['이미지', IMAGE_EXTENSIONS] : ['이미지·음악', [...IMAGE_EXTENSIONS, ...AUDIO_EXTENSIONS]]
  const result = await dialog.showOpenDialog(ctx?.win ?? undefined, {
    properties: ['openFile'],
    filters: [{ name, extensions: exts.map((ext) => ext.slice(1)) }],
  })
  refocusMainWindow(ctx)
  if (result.canceled || result.filePaths.length === 0) return null
  return importImage(workspacePath, result.filePaths[0])
})

// 음악(mp3)은 목록에 내용을 싣지 않고 재생할 때 하나만 읽는다.
ipcMain.handle('audio:read', (_event, workspacePath, name) => {
  return readAudio(workspacePath, name)
})

ipcMain.handle('images:rename', (_event, workspacePath, oldName, newName) => {
  return renameImage(workspacePath, oldName, newName)
})

// Drag & drop from Explorer: a dropped File has no reliable path in modern
// Electron, so the renderer reads its bytes itself and sends them here as
// base64 (see FileTree.jsx's handleDrop) instead of going through the
// pick-by-path flow images:import uses.
ipcMain.handle('images:importData', (_event, workspacePath, fileName, base64Data) => {
  return importImageData(workspacePath, fileName, Buffer.from(base64Data, 'base64'))
})

// --- IPC: window ---

// Called by the renderer right before it shows anything that autofocuses an
// input (new document/folder prompt, rename field) — see refocusMainWindow.
ipcMain.handle('window:softRefocus', (event) => {
  softRefocusMainWindow(ctxOf(event))
})

ipcMain.handle('window:refocus', (event) => {
  refocusMainWindow(ctxOf(event))
})
