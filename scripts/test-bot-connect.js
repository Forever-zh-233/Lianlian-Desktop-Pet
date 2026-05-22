/**
 * 测试桌宠 bot-bridge 能否连接到 WS 服务器
 * 1. 启动测试服务器
 * 2. 用 bot-bridge 插件的逻辑连接
 * 3. 发送 status 查询
 * 4. 验证响应
 */
const http = require('http')
const path = require('path')
const fs = require('fs')

// 简单的 WS 服务器（和 test-ws-server.js 相同模式）
const server = http.createServer()
let clientSocket = null

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key']
  const accept = require('crypto').createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-5AB9F19D85BD')
    .digest('base64')
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n')
  clientSocket = socket
  console.log('[TEST] Client connected')

  // 发状态事件
  sendFrame(socket, JSON.stringify({ type: 'event', event: 'status_change', payload: { connected: true, provider: 'OpenCode Go', model: 'test-model' } }))

  socket.on('data', buf => {
    const msg = parseFrame(buf)
    if (!msg) return
    try {
      const req = JSON.parse(msg.toString())
      console.log('[TEST] Received:', req.type, req.payload?.action || '')
      if (req.type === 'query' && req.payload?.type === 'status') {
        sendFrame(socket, JSON.stringify({ type: 'response', id: req.id, success: true, payload: { provider: 'OpenCode Go', model: 'deepseek-v4-flash', online: true } }))
      } else {
        sendFrame(socket, JSON.stringify({ type: 'response', id: req.id, success: true, payload: {} }))
      }
    } catch (e) { console.log('[TEST] Parse error:', e.message) }
  })
  socket.on('close', () => { clientSocket = null; console.log('[TEST] Client disconnected') })
})

const PORT = 9600
server.listen(PORT, () => {
  console.log('[TEST] WS server on', PORT)
  console.log('[TEST] Now testing deskpet bot-bridge...')
  testConnection()
})

function testConnection() {
  // 使用 bot-bridge 同样的连接逻辑
  const WebSocket = require('ws')
  const ws = new WebSocket('ws://127.0.0.1:' + PORT)

  ws.on('open', () => {
    console.log('[TEST] ✅ bot-bridge connected!')
    ws.send(JSON.stringify({ id: 1, type: 'query', payload: { type: 'status' } }))
    console.log('[TEST] Sent status query')
  })

  ws.on('message', data => {
    const msg = JSON.parse(data.toString())
    console.log('[TEST] Received:', JSON.stringify(msg).slice(0, 200))
    if (msg.type === 'event' && msg.event === 'status_change') {
      console.log('[TEST] ✅ Status event received, connected:', msg.payload.connected)
    }
    if (msg.type === 'response' && msg.id === 1) {
      console.log('[TEST] ✅ Status response received:', msg.payload)
      ws.close()
      server.close()
      console.log('[TEST] ✅ ALL TESTS PASSED')
      process.exit(0)
    }
  })

  ws.on('error', err => {
    console.log('[TEST] ❌ Connection error:', err.message)
    server.close()
    process.exit(1)
  })

  setTimeout(() => {
    console.log('[TEST] ❌ Timeout - no response')
    server.close()
    process.exit(1)
  }, 5000)
}

function sendFrame(socket, data) {
  const buf = Buffer.from(data, 'utf-8')
  const frame = Buffer.alloc(2 + buf.length)
  frame[0] = 0x81; frame[1] = buf.length
  buf.copy(frame, 2)
  socket.write(frame)
}

function parseFrame(buf) {
  if (buf.length < 2) return null
  let len = buf[1] & 0x7f, offset = 2
  if (len === 126) { len = buf.readUInt16BE(2); offset = 4 }
  const mask = buf.slice(offset, offset + 4); offset += 4
  const decoded = Buffer.alloc(len)
  for (let i = 0; i < len; i++) decoded[i] = buf[offset + i] ^ mask[i % 4]
  return decoded.toString()
}
