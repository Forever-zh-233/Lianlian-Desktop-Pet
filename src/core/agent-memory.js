const fs = require('fs/promises')
const path = require('path')

const MAX_MEMORY_FILE_BYTES = 512 * 1024
const writeLocks = new Map()

function safeUserId(userId = '') {
  return String(userId || 'unknown').replace(/[^a-zA-Z0-9_.:-]/g, '_').slice(0, 100) || 'unknown'
}

function getMemoryDir(dataDir) {
  return path.join(dataDir, 'agent-memory')
}

function getMemoryFile(dataDir, userId) {
  return path.join(getMemoryDir(dataDir), safeUserId(userId) + '.json')
}

function withUserLock(dataDir, userId, fn) {
  const key = path.resolve(getMemoryFile(dataDir, userId))
  const prev = writeLocks.get(key) || Promise.resolve()
  const next = prev.then(fn, fn)
  writeLocks.set(key, next)
  next.finally(() => { if (writeLocks.get(key) === next) writeLocks.delete(key) })
  return next
}

async function readMemoryFile(dataDir, userId) {
  try {
    const file = getMemoryFile(dataDir, userId)
    const stat = await fs.stat(file)
    if (!stat.isFile() || stat.size > MAX_MEMORY_FILE_BYTES) return { items: [] }
    const data = JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, ''))
    return { items: Array.isArray(data.items) ? data.items : [] }
  } catch {
    return { items: [] }
  }
}

async function writeMemoryFile(dataDir, userId, data) {
  const dir = getMemoryDir(dataDir)
  await fs.mkdir(dir, { recursive: true })
  const file = getMemoryFile(dataDir, userId)
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now()
  await fs.writeFile(tmp, JSON.stringify({ items: data.items.slice(0, 500) }, null, 2), 'utf8')
  await fs.rename(tmp, file)
}

function buildMemoryId(now = Date.now()) {
  return `mem_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

function tokenize(text = '') {
  const value = String(text || '').toLowerCase()
  const tokens = []
  const re = /[\u4e00-\u9fff]{2,}|[a-z0-9_+-]{2,}/gi
  let match
  while ((match = re.exec(value))) tokens.push(match[0])
  if (!tokens.length && value.trim()) tokens.push(value.trim())
  return Array.from(new Set(tokens)).slice(0, 32)
}

function normalizeTags(tags) {
  const list = Array.isArray(tags) ? tags : String(tags || '').split(/[,，;；\s]+/)
  return list.map(item => String(item || '').trim()).filter(Boolean).slice(0, 12)
}

async function remember(dataDir, { userId, channelKey = '', text, tags = [] } = {}) {
  const content = String(text || '').trim()
  if (!content) throw new Error('记忆内容不能为空')
  return withUserLock(dataDir, userId, async () => {
    const data = await readMemoryFile(dataDir, userId)
    const now = Date.now()
    const item = {
      id: buildMemoryId(now),
      text: content.slice(0, 2000),
      tags: normalizeTags(tags),
      channelKey: String(channelKey || '').slice(0, 120),
      keywords: tokenize(content + ' ' + normalizeTags(tags).join(' ')),
      createdAt: now,
      updatedAt: now,
    }
    data.items.unshift(item)
    await writeMemoryFile(dataDir, userId, data)
    return item
  })
}

function scoreMemory(item, queryTokens, channelKey = '') {
  const haystack = `${item.text}\n${(item.tags || []).join(' ')}\n${(item.keywords || []).join(' ')}`.toLowerCase()
  let score = 0
  for (const token of queryTokens) {
    if (haystack.includes(token.toLowerCase())) score += token.length >= 4 ? 3 : 1
  }
  if (channelKey && item.channelKey === channelKey) score += 1
  score += Math.max(0, 1 - (Date.now() - (item.createdAt || 0)) / (180 * 24 * 60 * 60 * 1000))
  return score
}

async function searchMemory(dataDir, { userId, channelKey = '', query = '', limit = 5 } = {}) {
  const data = await readMemoryFile(dataDir, userId)
  const tokens = tokenize(query)
  const max = Math.max(1, Math.min(20, parseInt(limit, 10) || 5))
  return data.items
    .map(item => ({ item, score: scoreMemory(item, tokens, String(channelKey || '')) }))
    .filter(entry => tokens.length === 0 || entry.score > 0)
    .sort((a, b) => b.score - a.score || b.item.createdAt - a.item.createdAt)
    .slice(0, max)
    .map(entry => entry.item)
}

async function forgetMemory(dataDir, { userId, memoryId } = {}) {
  return withUserLock(dataDir, userId, async () => {
    const data = await readMemoryFile(dataDir, userId)
    const before = data.items.length
    data.items = data.items.filter(item => item.id !== memoryId)
    await writeMemoryFile(dataDir, userId, data)
    return before - data.items.length
  })
}

async function listMemory(dataDir, { userId, limit = 20 } = {}) {
  const data = await readMemoryFile(dataDir, userId)
  return data.items.slice(0, Math.max(1, Math.min(100, parseInt(limit, 10) || 20)))
}

function formatMemoryItems(items = []) {
  if (!items.length) return '没有找到相关记忆。'
  return items.map((item, index) => {
    const tags = item.tags && item.tags.length ? ` #${item.tags.join(' #')}` : ''
    return `${index + 1}. ${item.id}${tags}\n${String(item.text || '').slice(0, 300)}`
  }).join('\n')
}

function summarizeMemoryItems(items = []) {
  return items.map(item => item.text).filter(Boolean).join('；')
}

module.exports = {
  safeUserId,
  getMemoryDir,
  getMemoryFile,
  readMemoryFile,
  remember,
  searchMemory,
  forgetMemory,
  listMemory,
  formatMemoryItems,
  summarizeMemoryItems,
  tokenize,
}
