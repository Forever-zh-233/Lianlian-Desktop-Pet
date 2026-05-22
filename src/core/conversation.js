const fs = require('fs')
const path = require('path')
const { MAX_HISTORY_MESSAGES, CONVERSATION_EXPIRE_MS, CONVERSATIONS_DIR } = require('./constants')

class Conversation {
  constructor(dataDir) {
    this.dataDir = dataDir
    this._cache = new Map()
    this._convDir = path.join(dataDir, 'conversations')
  }

  _ensureDir() {
    if (!fs.existsSync(this._convDir)) {
      fs.mkdirSync(this._convDir, { recursive: true })
    }
  }

  _filePath(userId) {
    return path.join(this._convDir, `${userId}.json`)
  }

  _load(userId) {
    const cached = this._cache.get(userId)
    if (cached) return cached

    const file = this._filePath(userId)
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf-8'))
      if (Date.now() - data.updatedAt < CONVERSATION_EXPIRE_MS) {
        this._cache.set(userId, data)
        return data
      }
    } catch {}

    const fresh = { messages: [], updatedAt: Date.now() }
    this._cache.set(userId, fresh)
    return fresh
  }

  _save(userId, data) {
    this._ensureDir()
    data.updatedAt = Date.now()
    this._cache.set(userId, data)
    fs.writeFileSync(this._filePath(userId), JSON.stringify(data, null, 2), 'utf-8')
  }

  async getHistory(userId, turns) {
    const data = this._load(userId)
    const limit = turns || MAX_HISTORY_MESSAGES
    return data.messages.slice(-limit)
  }

  async append(userId, entry) {
    const data = this._load(userId)
    data.messages.push(entry)
    if (data.messages.length > MAX_HISTORY_MESSAGES) {
      data.messages = data.messages.slice(-MAX_HISTORY_MESSAGES)
    }
    this._save(userId, data)
  }

  async clear(userId) {
    this._cache.delete(userId)
    const file = this._filePath(userId)
    try { fs.unlinkSync(file) } catch {}
  }

  async getAll(userId) {
    return this._load(userId)
  }

  clearCache() {
    this._cache.clear()
  }
}

module.exports = Conversation
