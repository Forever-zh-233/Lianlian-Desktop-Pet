const WebSocket = require('ws')
const host = process.env.DESKPET_WS_HOST || '127.0.0.1'
const port = process.env.DESKPET_WS_PORT || '9600'
const ws = new WebSocket(`ws://${host}:${port}`)
const timer = setTimeout(() => { console.log('TIMEOUT'); process.exit(1) }, 8000)
ws.on('open', () => { clearTimeout(timer); console.log('CONNECTED'); ws.close(); process.exit(0) })
ws.on('error', (e) => { clearTimeout(timer); console.log('ERROR:', e.message); process.exit(1) })
