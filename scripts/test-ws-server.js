/**
 * 简易 WebSocket 测试服务器
 * 用于验证桌宠与控制面板的连接功能
 * 运行：node scripts/test-ws-server.js
 * 桌宠连接：控制面板 → Bot → 连接（默认 127.0.0.1:9600）
 */
const http = require('http')

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' })
  res.end('WS Test Server')
})

server.on('upgrade', (req, socket, head) => {
  const key = req.headers['sec-websocket-key']
  const accept = require('crypto').createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-5AB9F19D85BD')
    .digest('base64')

  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  )

  console.log('[WS] 桌宠已连接')

  // 发送连接成功事件
  sendFrame(socket, JSON.stringify({
    type: 'event',
    event: 'status_change',
    payload: { connected: true, provider: 'OpenCode Go', model: 'deepseek-v4-flash' }
  }))

  socket.on('data', (buf) => {
    const msg = parseFrame(buf)
    if (!msg) return
    try {
      const req = JSON.parse(msg.toString())
      console.log('[WS] 收到:', req.type, req.payload?.action || '')

      if (req.type === 'query' && req.payload?.type === 'status') {
        sendFrame(socket, JSON.stringify({
          type: 'response', id: req.id, success: true,
          payload: { provider: 'OpenCode Go', model: 'deepseek-v4-flash', online: true }
        }))
      } else if (req.type === 'query' && req.payload?.type === 'personas') {
        sendFrame(socket, JSON.stringify({
          type: 'response', id: req.id, success: true,
          payload: { personas: [{ name: '默认', type: 'core' }] }
        }))
      } else if (req.type === 'chat') {
        sendFrame(socket, JSON.stringify({
          type: 'response', id: req.id, success: true,
          payload: { text: `[测试回复] 你说了：${req.payload?.text || ''}` }
        }))
      } else {
        sendFrame(socket, JSON.stringify({
          type: 'response', id: req.id, success: true, payload: {}
        }))
      }
    } catch {}
  })

  socket.on('close', () => console.log('[WS] 桌宠已断开'))
})

const PORT = process.env.WS_PORT || 9600
server.listen(PORT, () => {
  console.log(`[WS] 测试服务器已启动于 ws://127.0.0.1:${PORT}`)
  console.log(`      桌宠控制面板 → Bot → 点击「连接」即可测试`)
})

function sendFrame(socket, data) {
  const buf = Buffer.from(data, 'utf-8')
  const frame = Buffer.alloc(2 + buf.length)
  frame[0] = 0x81
  frame[1] = buf.length
  buf.copy(frame, 2)
  socket.write(frame)
}

function parseFrame(buf) {
  if (buf.length < 2) return null
  const opcode = buf[0] & 0x0f
  if (opcode !== 1) return null
  let len = buf[1] & 0x7f
  let offset = 2
  if (len === 126) { len = buf.readUInt16BE(2); offset = 4 }
  else if (len === 127) { len = Number(buf.readBigUInt64BE(2)); offset = 10 }
  const mask = buf.slice(offset, offset + 4); offset += 4
  const decoded = Buffer.alloc(len)
  for (let i = 0; i < len; i++) decoded[i] = buf[offset + i] ^ mask[i % 4]
  return decoded.toString('utf-8')
}
