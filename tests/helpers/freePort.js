// Copyright (c) dendr000. MIT License.
import net from 'node:net'

// fetch 와 브라우저가 접속을 거부하는 포트(1024 이상만). 이 PC 처럼 임시 포트를 1024번부터 나눠 주면 가끔 걸려 "bad port" 로 실패한다.
// 출처: WHATWG fetch 표준의 "bad port" 목록
const BLOCKED = new Set([1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080])

export const isFetchable = (port) => !BLOCKED.has(port)

// 지금 비어 있고 fetch 로 접속할 수 있는 포트.
export async function freePort() {
  for (;;) {
    const port = await new Promise((resolve, reject) => {
      const s = net.createServer()
      s.on('error', reject)
      s.listen(0, '127.0.0.1', () => {
        const { port: got } = s.address()
        s.close(() => resolve(got))
      })
    })
    if (isFetchable(port)) return port
  }
}
