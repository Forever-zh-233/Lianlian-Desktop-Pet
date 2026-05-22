const fs = require('fs/promises')
const path = require('path')

const MAX_LOG_ITEMS = 300
let logDir = null

function initAgentLogs(dataDir) {
  logDir = path.join(dataDir, 'agent-logs')
}

function getLogFile() {
  const base = logDir || path.join(require('../../core/constants').DATA_DIR, 'agent-logs')
  return path.join(base, 'events.json')
}

async function readAgentLogs(limit = 100) {
  try {
    const data = JSON.parse((await fs.readFile(getLogFile(), 'utf8')).replace(/^\uFEFF/, ''))
    const items = Array.isArray(data.items) ? data.items : []
    return items.slice(0, Math.max(1, Math.min(MAX_LOG_ITEMS, parseInt(limit, 10) || 100)))
  } catch {
    return []
  }
}

async function writeLogs(items) {
  const file = getLogFile()
  await fs.mkdir(path.dirname(file), { recursive: true })
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now()
  await fs.writeFile(tmp, JSON.stringify({ items: items.slice(0, MAX_LOG_ITEMS), updatedAt: Date.now() }, null, 2), 'utf8')
  await fs.rename(tmp, file)
}

async function appendAgentLog(event = {}) {
  const item = {
    id: `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    time: Date.now(),
    type: String(event.type || 'event'),
    toolName: event.toolName || '',
    status: event.status || '',
    summary: String(event.summary || event.result || event.reason || '').slice(0, 1000),
    argsSummary: String(event.argsSummary || '').slice(0, 1000),
    risk: String(event.risk || '').slice(0, 1000),
    pendingId: event.pendingId || '',
    round: event.round === undefined ? null : event.round,
  }
  const items = await readAgentLogs(MAX_LOG_ITEMS)
  items.unshift(item)
  await writeLogs(items)
  return item
}

async function clearAgentLogs() {
  await writeLogs([])
  return true
}

module.exports = {
  initAgentLogs,
  readAgentLogs,
  appendAgentLog,
  clearAgentLogs,
}
