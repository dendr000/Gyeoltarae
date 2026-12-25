import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { CONTENT_SECURITY_POLICY } from './electron/contentSecurity.js'

// 허용한 것만 실행하게 하는 설정(CSP)을 빌드한 index.html 맨 앞에 넣는다. 개발 서버는 스스로 끼워 넣는 스크립트가 있어서 뺀다.
const contentSecurityPolicy = {
  name: 'gyeoltarae-csp',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY }, injectTo: 'head-prepend' },
  ],
}

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react(), contentSecurityPolicy],
  server: {
    port: 3171,
    strictPort: true,
  },
  // 테스트는 최상위 tests/ 폴더에만 둠 — electron/ 이나 src/ 옆에 두면 패키징(asar)에 같이
  // 딸려 들어가므로. DOM이 필요 없는 로직(파서·파일 처리·스토어 액션)만 다루므로 node 환경.
  test: {
    include: ['tests/**/*.test.js'],
    environment: 'node',
    // 파일을 수천 개 쓰는 시험이 함께 돌면 옆의 시험이 기본값 5초를 넘길 때가 있다. 느린 것과 틀린 것을 헷갈리지 않게 늘려 둔다.
    testTimeout: 20_000,
  },
})
