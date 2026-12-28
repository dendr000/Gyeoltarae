// Copyright (c) dendr000. MIT License.
import { createHash } from 'node:crypto'

// 폰 접속 서버가 화면에 끼워 넣는 표시(electron/mobileServer.js). 글자가 바뀌면 아래 지문도 따라 바뀐다.
const MOBILE_FLAG_SCRIPT = 'window.__GYEOL_MOBILE__=true'
export const MOBILE_FLAG = `<script>${MOBILE_FLAG_SCRIPT}</script>`

const mobileFlagHash = createHash('sha256').update(MOBILE_FLAG_SCRIPT).digest('base64')

// CSP: 화면이 쓸 수 있는 것을 앱 파일로 한정한다. 빌드할 때 vite.config.js 가 index.html 에 넣는다.
// 문서의 글자색·표 색은 style 속성이라 'unsafe-inline' 이 필요하고, 그림은 data: 로 들어온다.
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'sha256-${mobileFlagHash}'`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "media-src blob:", // 문서 속 음악: 앱이 직접 읽은 파일만(lib/audioPlayer.js). 인터넷 주소의 소리는 막힌다
  "font-src 'self' data:",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')
