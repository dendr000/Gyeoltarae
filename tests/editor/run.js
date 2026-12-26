// Copyright (c) dendr000. MIT License.
// 시험 화면을 임시 폴더에 빌드하고, 보이지 않는 Electron 창에서 시험 목록을 돌려 결과를 돌려준다.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { build } from 'vite'

const HERE = path.dirname(fileURLToPath(import.meta.url))

// plugins: 빌드에 더 끼울 것(일부러 망가뜨려 시험이 잡는지 볼 때 쓴다).
export async function runEditorCases(cases, { plugins = [] } = {}) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gyeoltarae-editor-'))
  try {
    await build({
      configFile: false,
      root: HERE,
      base: './',
      logLevel: 'error',
      plugins: [...plugins, react()],
      build: { outDir: path.join(temp, 'page'), emptyOutDir: true, minify: false, chunkSizeWarningLimit: 100_000, rolldownOptions: { input: path.join(HERE, 'page.html') } },
    })
    const casesFile = path.join(temp, 'cases.json')
    const outFile = path.join(temp, 'result.json')
    fs.writeFileSync(casesFile, JSON.stringify(cases))
    // 이 환경 변수가 있으면 electron 이 창 없는 node 로 켜진다.
    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE
    const electron = createRequire(import.meta.url)('electron')
    const args = [path.join(HERE, 'electronMain.mjs'), path.join(temp, 'page', 'page.html'), casesFile, outFile, path.join(temp, 'user')]
    const code = await new Promise((resolve, reject) => {
      const child = spawn(electron, args, { env, stdio: 'ignore', windowsHide: true })
      const timer = setTimeout(() => child.kill(), 120_000)
      child.on('error', reject)
      child.on('exit', (c) => {
        clearTimeout(timer)
        resolve(c)
      })
    })
    if (!fs.existsSync(outFile)) throw new Error(`시험 창이 결과를 남기지 않고 끝났습니다(끝난 번호 ${code}).`)
    return JSON.parse(fs.readFileSync(outFile, 'utf8'))
  } finally {
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}
