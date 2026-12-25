// Copyright (c) dendr000. MIT License.
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { CONTENT_SECURITY_POLICY, MOBILE_FLAG } from '../../electron/contentSecurity.js'
import viteConfig from '../../vite.config.js'

const rule = (name) =>
  CONTENT_SECURITY_POLICY.split('; ')
    .find((part) => part.startsWith(`${name} `))
    ?.split(' ')
    .slice(1)

describe('허용한 것만 실행하게 하는 설정(CSP)', () => {
  it('스크립트는 앱 파일과 폰 표시 하나만 된다', () => {
    const body = MOBILE_FLAG.replace(/^<script>|<\/script>$/g, '')
    const hash = createHash('sha256').update(body).digest('base64')
    expect(rule('script-src')).toEqual(["'self'", `'sha256-${hash}'`])
  })

  it('바깥 주소를 허용하는 규칙이 없다', () => {
    expect(rule('default-src')).toEqual(["'self'"])
    expect(CONTENT_SECURITY_POLICY).not.toMatch(/https?:|\*|unsafe-eval/)
    for (const name of ['object-src', 'frame-src', 'base-uri', 'form-action']) expect(rule(name)).toEqual(["'none'"])
  })

  it('문서의 색·그림(data:)은 계속 쓸 수 있다', () => {
    expect(rule('style-src')).toContain("'unsafe-inline'")
    expect(rule('img-src')).toContain('data:')
  })

  it('빌드한 화면에만 들어간다(개발 서버는 끼워 넣는 스크립트가 있어 뺀다)', () => {
    const plugin = viteConfig.plugins.flat().find((p) => p?.name === 'gyeoltarae-csp')
    expect(plugin.apply).toBe('build')
    const [tag] = plugin.transformIndexHtml()
    expect(tag).toMatchObject({ tag: 'meta', injectTo: 'head-prepend', attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY } })
  })
})
