// Copyright (c) dendr000. MIT License.
import { readFileSync, readdirSync } from 'node:fs'

const COMPONENTS = new URL('../../src/components/', import.meta.url)
const PARTS = new URL('editor/', COMPONENTS)

// 편집창 코드(EditorPane.jsx 와 components/editor 의 조각)를 이어 붙인 글. 소스 점검 시험이 어느 파일에 있는지 몰라도 되게 한다.
// 조각은 폴더가 한 단계 깊으므로 불러오는 위치를 EditorPane.jsx 와 같은 모양('../lib/...')으로 맞춘다.
export function readEditorSource() {
  const parts = readdirSync(PARTS).sort().map((name) => readFileSync(new URL(name, PARTS), 'utf8').replaceAll("from '../../", "from '../"))
  return [readFileSync(new URL('EditorPane.jsx', COMPONENTS), 'utf8'), ...parts].join('\n')
}
