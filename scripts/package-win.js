// Packages 결타래 (formerly WikiDesk) into a standalone win32-x64 folder using @electron/packager.
// Used instead of electron-builder because this machine hits a persistent
// Windows-level EPERM on electron-builder's extract-then-rename step (reproduced
// even with a plain Node.js fs.rename, outside electron-builder entirely).
// electron-packager copies files individually instead of extracting to a temp
// folder and renaming it in one shot, which avoids that failure pattern.
import { packager } from '@electron/packager'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
// @electron/asar 는 @electron/packager 가 이미 쓰는 의존이라 따로 설치하지 않는다(패키징 결과를 점검하는 데만 쓴다).
import * as asar from '@electron/asar'
import { EXTRA_TOP_LEVEL_ENTRIES, copyDistributionExtras } from './distributionExtras.js'
import { collectRuntimeModules, createIgnore, findMainProcessDependencies } from './packageIgnore.js'
import { checkAsarFiles, listAsarFiles } from './verifyPackage.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(__dirname, '..')

// 배포에 넣을 node_modules 는 메인 프로세스가 실제로 가져오는 모듈(지금은 chokidar 와 그 의존 readdirp)뿐이다. 화면(React 등)은 vite 가
// dist 에 묶어 넣었다. 걸러내는 규칙은 scripts/packageIgnore.js, 문서: docs/features/distribution.md.
const runtimeModules = collectRuntimeModules(root, findMainProcessDependencies(root))

// `overwrite: true` below makes @electron/packager delete the existing
// output folder outright (fs.rm(outDir, {recursive:true,force:true}) in its
// own source — NOT routed through the Recycle Bin) before repackaging. If a
// workspace ever ends up nested inside that folder (e.g. someone picked it
// via the folder dialog, which defaults near the exe), a routine rebuild
// permanently destroys it with zero warning. This happened for real — see
// CHANGELOG 0.13.0/0.14.0. The app itself now refuses to let a workspace be
// selected there, but that only stops *future* mistakes; this check catches
// anything already sitting there BEFORE the delete happens, every build.
// 패키저의 name 파라미터를 진짜 한글("결타래")로 주면, @electron/packager가 내부적으로
// 앱 폴더/실행파일 이름을 만들 때 그 문자열을 NFD(자모 분해) 형태로 정규화해버려서 —
// 이 스크립트나 create-shortcut.ps1이 (평범한 NFC 형태로) 참조하는 경로랑 바이트 단위로
// 안 맞는 경우가 실제로 있었음(똑같이 "결타래"로 보이는데 Test-Path/existsSync가 못 찾음).
// 그래서 실행파일·폴더 이름 등 "경로로 쓰이는" 곳은 로마자 Gyeoltarae로 고정하고, 화면에
// 보이는 텍스트(창 제목, 사이드바 등)만 결타래를 씀 — Galpi 프로젝트도 저장소/폴더명은
// 로마자, 실제 브랜드 표기는 한글을 쓰는 것과 같은 방식.
// 환경 변수 GYELTARAE_PACKAGE_OUT 으로 출력 위치를 바꿀 수 있다 — 실행 중인 앱 폴더를 건드리지 않고 임시 위치에 빌드해서 내용을 확인할 때 쓴다.
// 이때는 프로젝트 루트의 바로가기(결타래.lnk)를 다시 만들지 않는다.
const customOut = process.env.GYELTARAE_PACKAGE_OUT
const outRoot = customOut ? path.resolve(customOut) : path.join(root, 'release-packager')
const outDir = path.join(outRoot, 'Gyeoltarae-win32-x64')
const KNOWN_TOP_LEVEL_ENTRIES = new Set([
  // 빌드 뒤에 우리가 따로 두는 파일들(라이선스, 고지, 글꼴) — 다음 빌드의 안전 점검이 정상 산출물로 알아야 한다.
  ...EXTRA_TOP_LEVEL_ENTRIES,
  'LICENSE',
  'LICENSES.chromium.html',
  'Gyeoltarae.exe',
  'chrome_100_percent.pak',
  'chrome_200_percent.pak',
  'd3dcompiler_47.dll',
  'dxcompiler.dll',
  'dxil.dll',
  'ffmpeg.dll',
  'icudtl.dat',
  'locales',
  'resources',
  'resources.pak',
  'snapshot_blob.bin',
  'v8_context_snapshot.bin',
  'version',
  'vk_swiftshader.dll',
  'vk_swiftshader_icd.json',
  'vulkan-1.dll',
])

if (fs.existsSync(outDir)) {
  const unexpected = fs.readdirSync(outDir).filter((name) => !KNOWN_TOP_LEVEL_ENTRIES.has(name))
  if (unexpected.length > 0) {
    console.error(
      `\n빌드 중단: ${outDir} 안에 빌드 산출물이 아닌 항목이 있습니다 — ${unexpected.join(', ')}\n` +
        '이 폴더(또는 그 안)를 워크스페이스로 쓰고 있다면, 먼저 다른 안전한 위치로 옮긴 뒤 다시 빌드하세요.\n' +
        '정말 정상적인 빌드 산출물인데 이 목록이 오래된 것뿐이라면(Electron 버전업 등) KNOWN_TOP_LEVEL_ENTRIES에 추가하세요.\n',
    )
    process.exit(1)
  }
}

const appPaths = await packager({
  dir: root,
  out: outRoot,
  platform: 'win32',
  arch: 'x64',
  overwrite: true,
  appCopyright: '결타래',
  name: 'Gyeoltarae',
  // exe 아이콘·파일 정보 — 없으면 작업 표시줄에 고정했을 때 Electron 기본 아이콘/이름("Electron")이
  // 나옴(지침: C:\dev\docs\guidelines\510_electron-icon.md). icon은 build/icon.ico를
  // 빌드마다 새로 만들지 않고 저장소에 커밋해 둔 그대로 씀.
  icon: path.join(root, 'build', 'icon.ico'),
  win32metadata: {
    CompanyName: 'dendr000',
    FileDescription: '결타래',
    ProductName: '결타래',
    InternalName: 'Gyeoltarae',
    OriginalFilename: 'Gyeoltarae.exe',
  },
  ignore: createIgnore(runtimeModules),
  // create-workspace-shortcut.ps1 gets run by spawning a real powershell.exe
  // process (see ensureWorkspaceShortcut in electron/main.js), which can't
  // read a script packed inside app.asar — only Electron's own patched fs
  // understands that virtual filesystem. Unpacking it to app.asar.unpacked
  // gives it a real path on disk that an external process can open.
  asar: { unpack: '*.ps1' },
})

console.log('Packaged app(s):', appPaths)

// 패키징 결과 점검: 앱이 켜지는 데 필요한 파일이 다 있는지, 배포에 넣지 않기로 한 파일(docs, 바로가기, 임시 파일, 쓰지 않는 모듈)이 새어
// 들어가지 않았는지 app.asar 안을 본다. 어긋나면 빌드를 실패로 끝낸다(점검 목록: scripts/verifyPackage.js).
const asarPath = path.join(outDir, 'resources', 'app.asar')
const { missing, forbidden } = checkAsarFiles(listAsarFiles(asar, asarPath), runtimeModules)
if (missing.length > 0 || forbidden.length > 0) {
  if (missing.length > 0) console.error(`\n빌드 실패: app.asar 에 필요한 파일이 없습니다 — ${missing.join(', ')}`)
  if (forbidden.length > 0) console.error(`\n빌드 실패: app.asar 에 넣지 않기로 한 파일이 들어 있습니다 — ${forbidden.slice(0, 10).join(', ')}${forbidden.length > 10 ? ` 외 ${forbidden.length - 10}개` : ''}`)
  process.exit(1)
}
console.log(`app.asar 점검 통과 (${(fs.statSync(asarPath).size / 1048576).toFixed(1)} MB, 쓰는 node_modules: ${[...runtimeModules].join(', ')})`)

// exe 옆에 라이선스·제3자 고지·D2Coding 글꼴 파일을 둔다(앱 안에 묻히지 않게).
copyDistributionExtras(root, outDir)
console.log(`함께 둔 파일: ${EXTRA_TOP_LEVEL_ENTRIES.join(', ')}`)

// Refresh the project-root shortcut so the exe can be launched without
// digging into release-packager\Gyeoltarae-win32-x64\.
if (!customOut) {
  execFileSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'create-shortcut.ps1')],
    { stdio: 'inherit' },
  )
}
