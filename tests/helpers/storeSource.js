// Copyright (c) dendr000. MIT License.
import { readFileSync, readdirSync } from 'node:fs'

const DIR = new URL('../../src/store/', import.meta.url)

// 앱 상태 코드(src/store)의 모든 파일을 이어 붙인 글. 소스 점검 시험이 어느 파일에 있는지 몰라도 되게 한다.
export function readStoreSource() {
  return readdirSync(DIR).sort().map((name) => readFileSync(new URL(name, DIR), 'utf8')).join('\n')
}
