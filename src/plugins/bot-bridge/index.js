class BotBridgePlugin {
  constructor() {
    this.name = 'bot-bridge'
    this.version = '1.0.0'
    this.description = 'Bot 连携'
    this.dependencies = []
    this.hasUI = true
    this._enabled = false

    this._WS = null
    this.ws = null
    this.reconnectTimer = null
    this.requestId = 0
    this.pending = new Map()
    this.host = '127.0.0.1'
    this.port = 9600
    this.connected = false
    this.app = null
    this._manualDisconnect = false
    this.lastStatus = null
    this.protocol = {
      version: 2,
      capabilities: ['status', 'chat', 'agent', 'persona', 'memory', 'summary', 'tool', 'voice', 'config'],
    }
  }

  get config() {
    return {
      host: this.host,
      port: this.port,
      autoConnect: true,
    }
  }

  set config(val) {
    if (val.host !== undefined) this.host = val.host
    if (val.port !== undefined) this.port = val.port
    if (val.autoConnect !== undefined && val.autoConnect && !this.connected) {
      this.connect()
    }
  }

  async onLoad(app) {
    this.app = app
    this._enabled = true
    this.host = app.getConfig('bot.host') || this.host
    this.port = app.getConfig('bot.port') || this.port

    if (app.getConfig('bot.autoConnect')) {
      this.connect()
    }
  }

  async onUnload() {
    this._enabled = false
    this.disconnect()
    this.app = null
  }

  connect() {
    this._manualDisconnect = false
    if (this.ws) this._closeSocket()

    if (!this._WS) {
      try { this._WS = require('ws') } catch {}
      if (!this._WS) {
        try { this._WS = WebSocket } catch {}
      }
      if (!this._WS && globalThis.WebSocket) this._WS = globalThis.WebSocket
      if (!this._WS) {
        console.error('[BotBridge] WebSocket 不可用，无法连接 Bot')
        return
      }
    }

    const url = `ws://${this.host}:${this.port}`
    try {
      const socket = new this._WS(url)
      this.ws = socket

      socket.on('open', () => {
        if (this.ws !== socket) return
        this.connected = true
        this.getBotStatus().then(status => {
          const payload = this._extractPayload(status)
          this.lastStatus = payload || null
          if (this.app) this.app._emitToRenderer('bot-status', { connected: true, ...(payload || {}) })
        }).catch(() => {
          if (this.app) this.app._emitToRenderer('bot-status', { connected: true })
        })
      })

      socket.on('message', (raw) => {
        if (this.ws !== socket) return
        try {
          const msg = JSON.parse(raw.toString())
          this._handleMessage(msg)
        } catch (e) {
          console.error('[BotBridge] message parse error:', e.message)
        }
      })

      socket.on('close', () => {
        if (this.ws !== socket) return
        console.log('[BotBridge] connection closed')
        this.connected = false
        this.ws = null
        if (this.app) this.app._emitToRenderer('bot-status', { connected: false })
        this._scheduleReconnect()
      })

      socket.on('error', (e) => {
        if (this.ws !== socket) return
        console.error('[BotBridge] WS error:', e.message)
        this.connected = false
        this._scheduleReconnect()
      })
    } catch (e) {
      console.error('[BotBridge] connect error:', e.message)
      this._scheduleReconnect()
    }
  }

  disconnect() {
    this._manualDisconnect = true
    this._closeSocket()
  }

  _closeSocket() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.ws) {
      try { this.ws.close() } catch {}
      this.ws = null
    }
    this.connected = false
    for (const handler of this.pending.values()) handler({ error: 'Bot disconnected' })
    this.pending.clear()
  }

  _scheduleReconnect() {
    if (this.reconnectTimer || this._manualDisconnect) return
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (this._enabled) this.connect()
    }, 5000)
  }

  _handleMessage(msg) {
    if (msg.type === 'response' && msg.id) {
      const handler = this.pending.get(msg.id)
      if (handler) {
        handler(msg)
        this.pending.delete(msg.id)
      }
    } else if (msg.type === 'event') {
      this._handleEvent(msg)
    }
  }

  _handleEvent(msg) {
    if (msg.event === 'summary') {
      this.app._emitToRenderer('summary', msg.payload)
    } else if (msg.event === 'mention') {
      this.app._emitToRenderer('bubble', { text: msg.payload.text || '有人@我' })
    } else if (msg.event === 'status_change') {
      this.lastStatus = msg.payload || this.lastStatus
      this.app._emitToRenderer('bot-status', msg.payload)
    } else if (msg.event === 'agent') {
      this.app._emitToRenderer('agent-event', msg.payload)
    } else if (msg.event === 'voice') {
      this.app._emitToRenderer('voice-event', msg.payload)
    }
  }

  _extractPayload(response) {
    if (!response) return null
    if (response.payload && typeof response.payload === 'object') return response.payload
    return response
  }

  _unsupported(name, response) {
    const payload = this._extractPayload(response)
    return {
      success: false,
      error: response?.error || payload?.error || `${name} is not supported by remote pet-bridge`,
      payload: payload || {},
    }
  }

  async send(type, payload, options = {}) {
    if (!this.connected) return { error: 'Bot not connected' }

    const id = ++this.requestId
    const msg = JSON.stringify({
      id,
      type,
      payload: payload || {},
      protocol: this.protocol.version,
      client: 'lianlian-desktop-pet',
    })

    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id)
        resolve({ error: 'Request timeout' })
      }, options.timeoutMs || 30000)

      this.pending.set(id, (response) => {
        clearTimeout(timeout)
        resolve(response)
      })

      try {
        this.ws.send(msg)
      } catch (err) {
        clearTimeout(timeout)
        this.pending.delete(id)
        resolve({ error: err.message })
      }
    })
  }

  async sendChat(text, options) {
    return this.send('chat', { text, ...(options || {}) })
  }

  async query(type, payload = {}) {
    return this.send('query', { type, ...(payload || {}) })
  }

  async command(action, payload = {}) {
    return this.send('command', { action, ...(payload || {}) })
  }

  async getBotStatus() {
    const response = await this.query('status')
    const payload = this._extractPayload(response)
    if (payload && !payload.error) this.lastStatus = payload
    return response
  }

  async getBridgeStatus() {
    const remote = this.connected ? await this.getBotStatus() : { error: 'Bot not connected' }
    const payload = this._extractPayload(remote) || {}
    return {
      connected: this.connected,
      host: this.host,
      port: this.port,
      protocol: this.protocol,
      remoteSupported: !remote.error && !payload.error,
      remote: payload,
      provider: payload.provider || '',
      model: payload.model || '',
      persona: payload.persona || payload.currentPersona || '',
      permissions: payload.permissions || payload.capabilities || [],
      error: remote.error || payload.error || '',
    }
  }

  async switchModel(opts = {}) {
    return this.command('switch_model', { provider: opts.provider, model: opts.model })
  }

  async toggleSearch(enabled) {
    return this.command('toggle_search', { enabled })
  }

  async toggleThinking(enabled) {
    return this.command('toggle_thinking', { enabled })
  }

  async toggleMaintenance(enabled) {
    return this.command('toggle_maintenance', { enabled })
  }

  async getSummaries() {
    return this.query('summaries')
  }

  async sendGroupMessage(opts = {}) {
    return this.command('send_group_msg', { groupId: opts.groupId, text: opts.text })
  }

  async manageWhitelist(opts = {}) {
    return this.command('manage_whitelist', { whitelistAction: opts.action || opts.whitelistAction, groupId: opts.groupId })
  }

  async getPersonas() {
    return this.query('personas')
  }

  async switchPersona(name) {
    return this.command('switch_persona', { name })
  }

  async getCurrentPersona() {
    return this.query('current_persona')
  }

  async getMemory(opts = {}) {
    return this.query('memory', opts)
  }

  async getAgentStatus() {
    return this.query('agent_status')
  }

  async runAgent(opts = {}) {
    const response = await this.send('agent', opts, { timeoutMs: opts.timeoutMs || 120000 })
    if (response?.error || this._extractPayload(response)?.error) return this._unsupported('agent', response)
    return response
  }

  async getTools(opts = {}) {
    return this.query('tools', opts)
  }

  async runTool(opts = {}) {
    return this.command('run_tool', opts)
  }

  async getVoiceStatus() {
    return this.query('voice')
  }

  async setVoiceConfig(opts = {}) {
    return this.command('set_voice_config', opts)
  }

  async getRemoteConfig(scope = '') {
    return this.query('config', { scope })
  }

  async setRemoteConfig(opts = {}) {
    return this.command('set_config', opts)
  }

  onHeartbeat() {
    if (this.connected && this.ws && this.ws.readyState === (this._WS ? this._WS.OPEN : 1)) {
    }
  }
}

module.exports = new BotBridgePlugin()
