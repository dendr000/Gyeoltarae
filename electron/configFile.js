// Copyright (c) dendr000. MIT License.
// 앱 설정 파일(config.json) 읽고 쓰기. 저장할 때마다 옆에 사본(config.json.bak)을 두고, 설정 파일을 읽지 못하면 그것으로 되살린다.
// 읽지 못했을 때 빈 설정으로 넘어가면, 다음 저장이 남은 설정까지 지운다(부르는 쪽이 { ...load(), 바꿀 값 } 으로 저장하기 때문).
import fs from 'node:fs'
import path from 'node:path'
import { writeFileWhole } from './atomicWrite.js'

function parseConfig(text) {
  const config = JSON.parse(text)
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('설정 파일의 모양이 틀렸습니다')
  return config
}

// getPath: 설정 파일 경로를 돌려주는 함수(앱 준비 뒤에야 정해질 수 있어 부를 때마다 묻는다).
export function createConfigFile(getPath) {
  let lastGoodText = null // 이번 실행에서 마지막으로 읽거나 쓴 내용
  const backupPath = () => `${getPath()}.bak`

  function load() {
    try {
      const text = fs.readFileSync(getPath(), 'utf-8')
      const config = parseConfig(text)
      lastGoodText = text
      return config
    } catch (err) {
      if (err.code === 'ENOENT') return {} // 처음 실행이거나 사용자가 일부러 지웠다
      if (lastGoodText !== null) return parseConfig(lastGoodText)
    }
    try {
      return parseConfig(fs.readFileSync(backupPath(), 'utf-8'))
    } catch {
      return {}
    }
  }

  function save(config) {
    const text = JSON.stringify(config, null, 2)
    fs.mkdirSync(path.dirname(getPath()), { recursive: true })
    writeFileWhole(getPath(), text)
    lastGoodText = text
    try {
      writeFileWhole(backupPath(), text)
    } catch (err) {
      console.error('설정 사본을 남기지 못했습니다:', err?.message)
    }
  }

  return { load, save }
}
