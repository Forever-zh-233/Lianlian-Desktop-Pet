const path = require('path')
const fs = require('fs')
const { Menu, ipcMain, nativeImage, Tray, app, BrowserWindow, screen, globalShortcut } = require('electron')
const { dialog } = require('electron')
const PluginLoader = require('./plugins/loader')
const ChatEngine = require('./core/chat')
const { getBotDataDir, getBotCapabilitySnapshot } = require('./core/bot-discovery')
const { buildCapabilityMatrix } = require('./core/capability-matrix')
const { createBotImportPreview, importBotData } = require('./core/bot-import')
const { parsePersonaDocument } = require('./core/persona-schema')
const imageHistory = require('./core/image-history')
const { resolvePetAssetPack } = require('./core/pet-assets')

class App {
  constructor() {
    this.window = null
    this.tray = null
    this.isClickThrough = false
    this.petPosition = null
    this.isQuitting = false

    this.pluginLoader = new PluginLoader(path.join(__dirname, 'plugins'))
    this.config = {}
    this.configPath = path.join(__dirname, '..', 'config')
    this.dataPath = require('./core/constants').DATA_DIR
    this.iconPath = path.join(__dirname, '..', 'lianlian.png')

    this.chatEngine = null
    this.chatUserId = 'desktop-user'
    this.chatUserName = '主人'
    this.reminders = []
    this.reminderTimer = null
    this.globalShortcutKeys = []
  }

  // ===== 生命周期 =====

  async start() {
    this.loadConfig()
    await this.pluginLoader.loadStates(path.join(this.configPath, 'plugins.json'))
    await this.pluginLoader.discover()
    this.createWindow()
    this.createTray()
    await this.pluginLoader.loadAll(this)
    this.setupIPC()
    this.registerGlobalShortcuts()
    this.startReminderLoop()
    this.startHeartbeat()

    this.chatEngine = new ChatEngine(this.dataPath)
    await this._refreshPersonaCache()
  }

  _pluginsConfigPath() {
    return path.join(this.configPath, 'plugins.json')
  }

  shutdown() {
    if (this.isQuitting) return
    this.isQuitting = true
    this.pluginLoader.unloadAll()
    this.saveConfig()
    this.unregisterGlobalShortcuts()
    this.stopReminderLoop()
    this.pluginLoader.saveStates(this._pluginsConfigPath())
    if (this.tray && !this.tray.isDestroyed()) this.tray.destroy()
    this.tray = null
    if (this.window && !this.window.isDestroyed()) {
      this.window.close()
    }
  }

  // ===== 配置管理 =====

  loadConfig() {
    const defaultsPath = path.join(this.configPath, 'default.json')
    const dataConfigPath = path.join(this.dataPath, 'pet-config.json')

    let defaults = {}
    let userConfig = {}

    try { defaults = JSON.parse(fs.readFileSync(defaultsPath, 'utf-8')) } catch {}
    try { userConfig = JSON.parse(fs.readFileSync(dataConfigPath, 'utf-8')) } catch {}

    this.config = this._deepMerge(defaults, userConfig)
  }

  saveConfig() {
    const dataConfigPath = path.join(this.dataPath, 'pet-config.json')
    if (!fs.existsSync(this.dataPath)) {
      fs.mkdirSync(this.dataPath, { recursive: true })
    }

    const defaultsPath = path.join(this.configPath, 'default.json')
    let defaults = {}
    try { defaults = JSON.parse(fs.readFileSync(defaultsPath, 'utf-8')) } catch {}

    const userConfig = this._computeDiff(defaults, this.config)
    fs.writeFileSync(dataConfigPath, JSON.stringify(userConfig, null, 2), 'utf-8')
  }

  getConfig(key) {
    const keys = key.split('.')
    let val = this.config
    for (const k of keys) {
      if (val == null || typeof val !== 'object') return undefined
      val = val[k]
    }
    return val
  }

  setConfig(key, value) {
    const keys = key.split('.')
    let obj = this.config
    for (let i = 0; i < keys.length - 1; i++) {
      if (!obj[keys[i]] || typeof obj[keys[i]] !== 'object') obj[keys[i]] = {}
      obj = obj[keys[i]]
    }
    obj[keys[keys.length - 1]] = value
    this.saveConfig()
  }

  _deepMerge(target, source) {
    const result = JSON.parse(JSON.stringify(target))
    for (const key of Object.keys(source)) {
      if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
        result[key] = this._deepMerge(result[key] || {}, source[key])
      } else {
        result[key] = source[key]
      }
    }
    return result
  }

  _computeDiff(defaults, current, path = '') {
    let diff = {}
    for (const key of Object.keys(current)) {
      const fullPath = path ? `${path}.${key}` : key
      if (defaults[key] && typeof defaults[key] === 'object' && !Array.isArray(defaults[key]) &&
          current[key] && typeof current[key] === 'object' && !Array.isArray(current[key])) {
        const nested = this._computeDiff(defaults[key], current[key], fullPath)
        if (Object.keys(nested).length > 0) diff[key] = nested
      } else if (current[key] !== defaults[key]) {
        diff[key] = current[key]
      }
    }
    return diff
  }

  _safeEntryName(name) {
    if (typeof name !== 'string') return null
    const value = name.trim()
    if (!value || value === '.' || value === '..') return null
    if (/[\\/:*?"<>|]/.test(value) || /[. ]$/.test(value)) return null
    return value
  }

  _safeSkillFile(kind, name, prefix = '') {
    const safeName = this._safeEntryName(name)
    if (!safeName) throw new Error('名称包含非法字符')
    const dir = path.join(this.dataPath, 'ai-skills', kind)
    const file = path.join(dir, `${prefix}${safeName}.md`)
    const resolvedDir = path.resolve(dir)
    const resolvedFile = path.resolve(file)
    if (!resolvedFile.startsWith(resolvedDir + path.sep)) throw new Error('名称包含非法路径')
    return { file, name: safeName }
  }

  _frontmatterValue(value) {
    return String(value || '').replace(/[\r\n]/g, ' ').trim()
  }

  _allowedProvider(provider) {
    return ['opencode', 'deepseek', 'dashscope', 'glm', 'mimorium'].includes(provider) ? provider : null
  }

  // ===== 窗口管理 =====

  createWindow() {
    const petSize = this.config.window.width || 140
    const petHeight = this.config.window.height || 160

    this.window = new BrowserWindow({
      width: petSize,
      height: petHeight,
      transparent: true,
      frame: false,
      titleBarStyle: 'hidden',
      titleBarOverlay: false,
      alwaysOnTop: true,
      resizable: false,
      thickFrame: false,
      skipTaskbar: true,
      hasShadow: false,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, '..', 'preload.js'),
        nodeIntegration: false,
        contextIsolation: true,
        backgroundThrottling: false,
      },
    })

    const rendererPath = `file://${path.join(__dirname, 'renderer', 'index.html').replace(/\\/g, '/')}`
    this.window.loadURL(rendererPath)

    this.window.once('ready-to-show', () => {
      this.window.setTitle('')
      this.window.setSize(petSize, petHeight)
      this._restorePosition(petSize, petHeight)
      this.window.show()
    })

    this.window.on('close', (event) => {
      if (!this.isQuitting) {
        event.preventDefault()
        this.window.hide()
        return
      }
      this._savePosition()
    })

    this.window.on('closed', () => {
      this.window = null
    })

    if (this.config.window.clickThrough) {
      this._setClickThrough(true)
    }
  }

  _restorePosition(petSize, petHeight) {
    if (this.petPosition) {
      this.window.setPosition(this.petPosition.x, this.petPosition.y)
      return
    }

    const savedPath = path.join(this.dataPath, 'window-position.json')
    try {
      const saved = JSON.parse(fs.readFileSync(savedPath, 'utf-8'))
      this.window.setPosition(saved.x, saved.y)
      this.petPosition = saved
      return
    } catch {}

    const cursorPoint = screen.getCursorScreenPoint()
    const displays = screen.getDisplayNearestPoint(cursorPoint)
    const { x, y, width, height } = displays.workArea
    this.window.setPosition(x + width - petSize - 60, y + height - petHeight - 80)
  }

  _savePosition() {
    if (this.window && !this.window.isDestroyed()) {
      const [x, y] = this.window.getPosition()
      this.petPosition = { x, y }
      try {
        if (!fs.existsSync(this.dataPath)) fs.mkdirSync(this.dataPath, { recursive: true })
        fs.writeFileSync(path.join(this.dataPath, 'window-position.json'), JSON.stringify({ x, y }), 'utf-8')
      } catch {}
    }
  }

  // ===== 点击穿透 =====

  _setClickThrough(enabled) {
    this.isClickThrough = enabled
    if (this.window && !this.window.isDestroyed()) {
      this.window.setIgnoreMouseEvents(enabled, { forward: true })
    }
    this._emitToRenderer('clickthrough', this.isClickThrough)
  }

  toggleClickThrough() {
    this._setClickThrough(!this.isClickThrough)
    this.setConfig('window.clickThrough', this.isClickThrough)
    this._rebuildMenus()
  }

  // ===== IPC =====

  setupIPC() {
    ipcMain.on('move-pet', (_event, { x, y }) => {
      if (this.window && !this.window.isDestroyed()) {
        this.window.setPosition(Math.round(x), Math.round(y))
      }
    })

    ipcMain.handle('get-position', () => {
      if (this.window && !this.window.isDestroyed()) {
        const [x, y] = this.window.getPosition()
        return { x, y }
      }
      return { x: 0, y: 0 }
    })

    ipcMain.on('show-pet', () => {
      if (this.window && !this.window.isDestroyed()) this.window.show()
    })

    ipcMain.on('hide-pet', () => {
      if (this.window && !this.window.isDestroyed()) this.window.hide()
    })

    ipcMain.on('toggle-pet', () => {
      if (!this.window || this.window.isDestroyed()) return
      if (this.window.isVisible()) this.window.hide()
      else this.window.show()
    })

    ipcMain.on('pet-menu', () => {
      if (!this.window || this.window.isDestroyed()) return
      this._buildPetMenu().popup({ window: this.window })
    })

    ipcMain.handle('get-plugins', () => {
      return this.pluginLoader.getAllPluginInfo()
    })

    ipcMain.handle('toggle-plugin', async (_event, name, enabled) => {
      try {
        return await this.pluginLoader.setEnabled(name, enabled)
      } catch (err) {
        return { error: err.message }
      }
    })

    ipcMain.handle('get-config', (_event, key) => {
      return this.getConfig(key)
    })

    ipcMain.handle('set-config', (_event, key, value) => {
      if (typeof key !== 'string' || !key) return { error: 'Invalid config key' }
      if (key === 'ai.provider' && !this._allowedProvider(value)) return { error: 'Invalid provider' }
      this.setConfig(key, value)

      if (key === 'tts.enabled' && !value) {
        const tts = this.pluginLoader.getLoaded('tts')
        if (tts && typeof tts.stop === 'function') tts.stop()
      }

      if (key === 'ai.provider') {
        fs.writeFileSync(path.join(this.dataPath, 'ai-provider.txt'), value, 'utf-8')
      } else if (key === 'ai.model') {
        fs.writeFileSync(path.join(this.dataPath, 'ai-model.txt'), value, 'utf-8')
      } else if (key === 'ai.searchEnabled') {
        fs.writeFileSync(path.join(this.dataPath, 'ai-enable-search.txt'), value ? 'on' : 'off', 'utf-8')
      } else if (key === 'ai.thinkingEnabled') {
        fs.writeFileSync(path.join(this.dataPath, 'ai-enable-thinking.txt'), value ? 'on' : 'off', 'utf-8')
      }
      if (key.startsWith('ai.') && this.chatEngine) {
        this.chatEngine.config.resetCache()
        if (key === 'ai.thinkingEnabled') this.chatEngine.config.setThinkingEnabled(!!value)
      }

      this._emitToRenderer('config-update', { key, value })

      return true
    })

    ipcMain.handle('get-chat-history', () => {
      return this._getChatHistory()
    })

    ipcMain.handle('clear-chat-history', () => {
      return this._clearChatHistory()
    })

    ipcMain.handle('clear-memory', () => {
      return this._clearMemory()
    })

    ipcMain.handle('chat', async (_event, text, options) => {
      return this._handleChat(text, options)
    })

    ipcMain.handle('snap-pet-to-edge', () => {
      this.snapToEdge()
      return true
    })

    ipcMain.handle('get-desktop-experience', () => {
      return this._getDesktopExperience()
    })

    ipcMain.handle('save-desktop-experience', (_event, config = {}) => {
      return this._saveDesktopExperience(config)
    })

    ipcMain.handle('get-reminders', () => {
      return this.getReminders()
    })

    ipcMain.handle('add-reminder', (_event, reminder = {}) => {
      return this.addReminder(reminder)
    })

    ipcMain.handle('delete-reminder', (_event, id) => {
      return this.deleteReminder(id)
    })

    ipcMain.handle('start-pomodoro', (_event, options = {}) => {
      return this.startPomodoro(options)
    })

    ipcMain.handle('pick-image-file', async () => {
      if (!this.window || this.window.isDestroyed()) return { canceled: true, files: [] }
      const result = await dialog.showOpenDialog(this.window, {
        title: '选择图片',
        properties: ['openFile'],
        filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }],
      })
      return { canceled: result.canceled, files: result.filePaths || [] }
    })

    ipcMain.handle('save-image-file', async (_event, filePath, meta = {}) => {
      try {
        const item = await imageHistory.saveImageFile(this.dataPath, filePath, { ...meta, source: meta.source || 'file' })
        return { success: true, item }
      } catch (e) {
        return { success: false, error: e.message }
      }
    })

    ipcMain.handle('save-image-data-url', async (_event, dataUrl, meta = {}) => {
      try {
        const item = await imageHistory.saveImageDataUrl(this.dataPath, dataUrl, { ...meta, source: meta.source || 'clipboard' })
        return { success: true, item }
      } catch (e) {
        return { success: false, error: e.message }
      }
    })

    ipcMain.handle('get-image-history', async (_event, limit) => {
      return imageHistory.listImages(this.dataPath, limit || 20)
    })

    ipcMain.handle('analyze-image', async (_event, imageId, question) => {
      return this._analyzeImageFromHistory(imageId, question)
    })

    ipcMain.handle('analyze-recent-image', async (_event, question) => {
      return this._analyzeImageFromHistory('', question)
    })

    ipcMain.handle('capture-screen-now', async (_event, question) => {
      return this._captureAndAnalyzeScreen(question, { manual: true })
    })

    ipcMain.on('resize-pet', (_event, width, height) => {
      if (this.window && !this.window.isDestroyed()) {
        this.window.setSize(width, height)
      }
    })

    ipcMain.handle('get-chat-personas', async () => {
      if (!this.chatEngine) return [{ name: 'default', type: 'persona', content: '' }]
      const list = await this.chatEngine.getPersonaList()
      return Promise.all(list.map(async p => ({
        ...p,
        content: await this.chatEngine.persona.getPersonaFull(p.name).catch(() => ''),
      })))
    })

    ipcMain.handle('set-chat-persona', async (_event, name) => {
      if (this.chatEngine) await this.chatEngine.setPersona(name)
      return true
    })

    ipcMain.handle('diagnose-persona-content', (_event, content, context = {}) => {
      return parsePersonaDocument(content || '', { type: context?.type || 'persona' })
    })

    ipcMain.handle('save-persona', async (_event, name, content) => {
      if (!this.chatEngine) return { error: 'Chat engine not ready' }
      try {
        const { file } = this._safeSkillFile('personas', name)
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, content || '', 'utf-8')
        this.chatEngine.persona.clearCache()
        return { success: true }
      } catch (e) { return { error: e.message } }
    })

    ipcMain.handle('delete-persona', async (_event, name) => {
      if (!this.chatEngine) return { error: 'Chat engine not ready' }
      let file
      try { file = this._safeSkillFile('personas', name).file } catch (e) { return { error: e.message } }
      try { fs.unlinkSync(file); this.chatEngine.persona.clearCache(); return { success: true } }
      catch (e) { return { error: e.message } }
    })

    ipcMain.handle('get-lore-list', () => {
      const fs = require('fs')
      const path = require('path')
      const dir = path.join(this.dataPath, 'ai-skills', 'lore')
      try {
        if (!fs.existsSync(dir)) return []
        return fs.readdirSync(dir).filter(f => f.endsWith('.md')).map(f => {
          let content = fs.readFileSync(path.join(dir, f), 'utf-8')
          let name = f.replace(/\.md$/, '').replace(/^SKILL\./, '')
          let description = ''
          const match = content.match(/^---\n([\s\S]*?)\n---/)
          if (match) {
            const descMatch = match[1].match(/^description:\s*(.+)/m)
            if (descMatch) description = descMatch[1].trim()
          }
          return { name, description, file: f }
        })
      } catch { return [] }
    })

    ipcMain.handle('get-lore-content', (_event, name) => {
      let file
      try { file = this._safeSkillFile('lore', name, 'SKILL.').file } catch { return '' }
      try {
        return fs.readFileSync(file, 'utf-8')
      } catch { return '' }
    })

    ipcMain.handle('save-lore', async (_event, name, description, content) => {
      try {
        const safe = this._safeSkillFile('lore', name, 'SKILL.')
        const file = safe.file
        fs.mkdirSync(path.dirname(file), { recursive: true })
        const data = `---\nname: ${safe.name}\ndescription: ${this._frontmatterValue(description)}\n---\n\n${content || ''}`
        fs.writeFileSync(file, data, 'utf-8')
        return { success: true }
      } catch (e) { return { success: false, error: e.message } }
    })

    ipcMain.handle('delete-lore', async (_event, name) => {
      let file
      try { file = this._safeSkillFile('lore', name, 'SKILL.').file } catch (e) { return { success: false, error: e.message } }
      try { fs.unlinkSync(file); return { success: true } }
      catch (e) { return { success: false, error: e.message } }
    })

    ipcMain.handle('speak-tts', async (_event, text) => {
      const tts = this.pluginLoader.getLoaded('tts')
      if (tts && typeof tts.speak === 'function') {
        try {
          const audioBuf = await tts.speak(text, await this._getCurrentVoiceOptions())
          if (!audioBuf || audioBuf === false) return null
          const fs = require('fs')
          const path = require('path')
          const os = require('os')
          const ext = tts.getAudioExtension ? tts.getAudioExtension(audioBuf.mimeType || 'audio/wav') : '.wav'
          const tmpFile = path.join(os.tmpdir(), `deskpet-tts-${Date.now()}${ext}`)
          fs.writeFileSync(tmpFile, audioBuf)
          return `file://${tmpFile.replace(/\\/g, '/')}`
        } catch (e) { return null }
      }
      return null
    })

    ipcMain.handle('get-tts-status', async () => {
      const tts = this.pluginLoader.getLoaded('tts')
      if (!tts) return { available: false, error: 'TTS plugin not loaded' }
      return tts.getStatus ? await tts.getStatus(await this._getCurrentVoiceOptions()) : { available: true }
    })

    ipcMain.handle('get-voice-assets', async () => {
      const voiceClone = this.pluginLoader.getLoaded('voice-clone')
      if (voiceClone && voiceClone.listAssets) return voiceClone.listAssets()
      return []
    })

    ipcMain.handle('save-voice-asset', async (_event, asset) => {
      const voiceClone = this.pluginLoader.getLoaded('voice-clone')
      if (voiceClone && voiceClone.saveAssetMetadata) return voiceClone.saveAssetMetadata(asset || {})
      return { success: false, error: 'voice-clone plugin not loaded' }
    })

    ipcMain.handle('delete-voice-asset', async (_event, assetId) => {
      const voiceClone = this.pluginLoader.getLoaded('voice-clone')
      if (voiceClone && voiceClone.deleteAsset) return voiceClone.deleteAsset(assetId)
      return { success: false, error: 'voice-clone plugin not loaded' }
    })

    ipcMain.handle('test-voice-asset', async (_event, assetId, text) => {
      const tts = this.pluginLoader.getLoaded('tts')
      const voiceClone = this.pluginLoader.getLoaded('voice-clone')
      if (!tts || !voiceClone) return null
      const asset = voiceClone.findAsset(assetId)
      if (!asset) return null
      const uri = voiceClone.resolveAssetDataUri(asset.id)
      if (!uri) return null
      const buf = await tts.speak(text || asset.sampleText || '你好，这是一段语音测试。', { provider: 'mimo-voiceclone', voice: uri, voiceId: '__cloned__', voiceAssetId: asset.id })
      if (!buf) return null
      const os = require('os')
      const file = path.join(os.tmpdir(), `deskpet-voice-test-${Date.now()}${tts.getAudioExtension ? tts.getAudioExtension(buf.mimeType || 'audio/wav') : '.wav'}`)
      fs.writeFileSync(file, buf)
      return `file://${file.replace(/\\/g, '/')}`
    })

    ipcMain.handle('pick-audio-file', async () => {
      if (!this.window || this.window.isDestroyed()) return { canceled: true, files: [] }
      const result = await dialog.showOpenDialog(this.window, {
        title: '选择音频文件',
        properties: ['openFile'],
        filters: [{ name: 'Audio', extensions: ['wav', 'mp3', 'ogg', 'flac', 'm4a', 'mp4', 'webm'] }],
      })
      return { canceled: result.canceled, files: result.filePaths || [] }
    })

    ipcMain.handle('transcribe-audio-file', async (_event, filePath) => {
      const stt = this.pluginLoader.getLoaded('stt')
      if (!stt || !stt.transcribeFile) return { success: false, error: 'STT plugin not loaded' }
      return stt.transcribeFile(filePath)
    })

    ipcMain.handle('get-screen-config', () => {
      const monitor = this.pluginLoader.getLoaded('screen-monitor')
      if (monitor && typeof monitor.getConfig === 'function') return monitor.getConfig()
      return {
        enabled: !!this.getConfig('screenMonitor.enabled'),
        frequency: this.getConfig('screenMonitor.frequency') || 'off',
        timeoutMs: this.getConfig('screenMonitor.timeoutMs') || 25000,
        privacy: '屏幕监控插件未加载。截图只应保存在本机 data/image-history。',
        lastAnalysis: '',
        lastError: 'screen-monitor plugin not loaded',
      }
    })

    ipcMain.handle('set-screen-config', async (_event, config = {}) => {
      let monitor = this.pluginLoader.getLoaded('screen-monitor')
      if (!monitor && config.enabled) {
        try {
          await this.pluginLoader.setEnabled('screen-monitor', true)
          monitor = this.pluginLoader.getLoaded('screen-monitor')
        } catch {}
      }
      if (monitor && typeof monitor.setScreenConfig === 'function') return monitor.setScreenConfig(config)
      const enabled = !!config.enabled
      const frequency = ['off', 'low', 'medium', 'high'].includes(config.frequency) ? config.frequency : 'off'
      this.setConfig('screenMonitor.enabled', enabled)
      this.setConfig('screenMonitor.frequency', enabled ? frequency : 'off')
      if (config.timeoutMs !== undefined) this.setConfig('screenMonitor.timeoutMs', Math.max(3000, Math.min(60000, parseInt(config.timeoutMs, 10) || 25000)))
      return {
        success: true,
        config: {
          enabled,
          frequency: enabled ? frequency : 'off',
          timeoutMs: this.getConfig('screenMonitor.timeoutMs') || 25000,
          privacy: '屏幕监控插件未加载，已保存配置；启用插件后生效。',
        },
      }
    })

    ipcMain.handle('get-bot-status', () => {
      const bridge = this.pluginLoader.getLoaded('bot-bridge')
      if (bridge) return bridge.getBridgeStatus ? bridge.getBridgeStatus() : { connected: bridge.connected }
      return { connected: false }
    })

    ipcMain.handle('bot-command', async (_event, command, payload) => {
      const bridge = this.pluginLoader.getLoaded('bot-bridge')
      if (!bridge) return { error: 'Bot bridge plugin not loaded' }

      const allowedCommands = new Set([
        'switchModel', 'toggleSearch', 'toggleThinking', 'toggleMaintenance',
        'getSummaries', 'sendGroupMessage', 'manageWhitelist', 'getPersonas',
        'switchPersona', 'getCurrentPersona', 'getMemory', 'getBotStatus', 'getBridgeStatus',
        'getAgentStatus', 'runAgent', 'getTools', 'runTool', 'getVoiceStatus',
        'setVoiceConfig', 'getRemoteConfig', 'setRemoteConfig',
      ])

      if (command === 'connect') {
        if (payload?.host) bridge.host = String(payload.host)
        if (payload?.port) bridge.port = Number(payload.port) || bridge.port
        bridge.connect()
        return { success: true }
      }
      if (command === 'disconnect') {
        bridge.disconnect()
        return { success: true }
      }

      if (allowedCommands.has(command) && typeof bridge[command] === 'function') {
        return await bridge[command](payload)
      }
      return { error: `Unknown command: ${command}` }
    })

    ipcMain.handle('set-auto-start', (_event, enabled) => {
      try {
        app.setLoginItemSettings({ openAtLogin: enabled })
        return true
      } catch {
        return false
      }
    })

    ipcMain.handle('check-first-run', () => {
      const fs = require('fs')
      const keyDirs = [this.dataPath, path.join(this.dataPath, 'ai-skills')]
      for (const dir of keyDirs) {
        if (!fs.existsSync(dir)) return { firstRun: true, botDataAvailable: false }
      }
      const files = fs.readdirSync(this.dataPath)
      const hasKey = files.some(f => f.endsWith('-key.txt'))
      if (hasKey) return { firstRun: false }

      const botData = getBotDataDir()
      return { firstRun: true, botDataAvailable: botData.available, botSource: botData.source || '' }
    })

    ipcMain.handle('import-bot-data', () => {
      try {
        const result = importBotData({ targetDataDir: this.dataPath })
        if (result.success) {
          this.setConfig('bot.lastImport', result.summary)
          if (this.chatEngine) {
            this.chatEngine.config.resetCache()
            this.chatEngine.persona.clearCache()
          }
          this._refreshPersonaCache()
        }
        return result
      } catch (e) {
        return { success: false, error: e.message }
      }
    })

    ipcMain.handle('preview-bot-import', () => {
      return createBotImportPreview()
    })

    ipcMain.handle('import-bot-data-with-options', (_event, options = {}) => {
      try {
        const result = importBotData({ targetDataDir: this.dataPath, ...(options || {}) })
        if (result.success) {
          this.setConfig('bot.lastImport', result.summary)
          if (this.chatEngine) {
            this.chatEngine.config.resetCache()
            this.chatEngine.persona.clearCache()
          }
          this._refreshPersonaCache()
        }
        return result
      } catch (e) {
        return { success: false, error: e.message }
      }
    })

    ipcMain.handle('get-bot-discovery', () => getBotCapabilitySnapshot())

    ipcMain.handle('get-capability-matrix', () => {
      const bridge = this.pluginLoader.getLoaded('bot-bridge')
      return buildCapabilityMatrix({
        dataDir: this.dataPath,
        bridgeConnected: !!(bridge && bridge.connected),
      })
    })

    ipcMain.handle('save-api-key', (_event, provider, key) => {
      const fs = require('fs')
      const path = require('path')
      const safeProvider = this._allowedProvider(provider)
      if (!safeProvider) return { success: false, error: 'Invalid provider' }
      const keyName = { opencode: 'ai-openai-key.txt', deepseek: 'ai-deepseek-key.txt', dashscope: 'ai-dashscope-key.txt', glm: 'ai-glm-key.txt', mimorium: 'ai-mimorium-key.txt' }
      const keyFile = path.join(this.dataPath, keyName[safeProvider])
      try {
        if (!fs.existsSync(this.dataPath)) fs.mkdirSync(this.dataPath, { recursive: true })
        fs.writeFileSync(keyFile, String(key || '').trim(), 'utf-8')
        fs.writeFileSync(path.join(this.dataPath, 'ai-provider.txt'), safeProvider, 'utf-8')
        this.setConfig('ai.provider', safeProvider)
        if (this.chatEngine) this.chatEngine.config.resetCache()
        return { success: true }
      } catch (e) {
        return { success: false, error: e.message }
      }
    })

    ipcMain.handle('get-api-key-status', (_event, provider) => {
      const fs = require('fs')
      const path = require('path')
      const safeProvider = this._allowedProvider(provider)
      if (!safeProvider) return { configured: false }
      const names = { opencode: 'ai-openai-key.txt', deepseek: 'ai-deepseek-key.txt', dashscope: 'ai-dashscope-key.txt', glm: 'ai-glm-key.txt', mimorium: 'ai-mimorium-key.txt' }
      const keyFile = path.join(this.dataPath, names[safeProvider])
      try {
        const key = fs.readFileSync(keyFile, 'utf-8').trim()
        if (!key) return { configured: false }
        return { configured: true, prefix: key.slice(0, 5), suffix: key.slice(-4), length: key.length }
      } catch { return { configured: false } }
    })

    ipcMain.handle('get-all-api-keys', () => {
      const fs = require('fs')
      const path = require('path')
      const PROVIDER_LABELS = { opencode: 'OpenCode Go', deepseek: 'DeepSeek', dashscope: '阿里云', glm: '智谱GLM', mimorium: '小米 MiMo' }
      const names = { opencode: 'ai-openai-key.txt', deepseek: 'ai-deepseek-key.txt', dashscope: 'ai-dashscope-key.txt', glm: 'ai-glm-key.txt', mimorium: 'ai-mimorium-key.txt' }
      const result = []
      for (const [provider, file] of Object.entries(names)) {
        const keyFile = path.join(this.dataPath, file)
        try {
          const key = fs.readFileSync(keyFile, 'utf-8').trim()
          result.push({
            provider, label: PROVIDER_LABELS[provider] || provider,
            configured: !!key,
            prefix: key ? key.slice(0, 5) : '',
            suffix: key ? key.slice(-4) : '',
          })
        } catch {
          result.push({ provider, label: PROVIDER_LABELS[provider] || provider, configured: false, prefix: '', suffix: '' })
        }
      }
      return result
    })
  }

  // ===== 菜单构建 =====

  _buildPetMenu() {
    const items = []

    const personaPlugins = this._getPersonaItems()
    if (personaPlugins.length > 0) {
      items.push({
        label: '切换人格',
        submenu: personaPlugins,
      })
    }

    items.push({
      label: this.isClickThrough ? '✅ 点击穿透：开' : '⛔ 点击穿透：关',
      click: () => this.toggleClickThrough(),
    })

    items.push({ type: 'separator' })
    items.push({
      label: '控制面板',
      click: () => this._emitToRenderer('open-control-panel'),
    })

    items.push({
      label: '贴到屏幕边缘',
      click: () => this.snapToEdge(),
    })

    items.push({ type: 'separator' })

    const bubbleOn = this.getConfig('behavior.bubbleEnabled') !== false
    const ttsOn = !!this.getConfig('tts.enabled')
    const ttsAutoOn = !!this.getConfig('tts.autoSpeak')
    items.push({
      label: '随机回复',
      submenu: [
        { label: `${bubbleOn ? '✓' : '○'} 随机回复`, click: () => {
          const v = !bubbleOn
          this.setConfig('behavior.bubbleEnabled', v)
          this._emitToRenderer('bubble', { text: v ? '' : '不说啦', duration: 1500 })
          this._rebuildMenus()
        }},
        { label: `${ttsOn ? '✓' : '○'} TTS 朗读`, click: () => {
          const v = !ttsOn
          this.setConfig('tts.enabled', v)
          if (!v) { const t = this.pluginLoader.getLoaded('tts'); if (t && t.stop) t.stop() }
          this._rebuildMenus()
        }},
        { label: `${ttsAutoOn ? '✓' : '○'} 自动朗读`, click: () => {
          this.setConfig('tts.autoSpeak', !ttsAutoOn)
          this._rebuildMenus()
        }},
      ],
    })

    items.push({ type: 'separator' })
    items.push({
      label: '隐藏桌宠',
      click: () => { if (this.window && !this.window.isDestroyed()) this.window.hide() },
    })

    items.push({ type: 'separator' })
    items.push({
      label: '退出',
      click: () => this.shutdown(),
    })

    return Menu.buildFromTemplate(items)
  }

  _rebuildTrayMenu() {
    const bridge = this.pluginLoader.getLoaded('bot-bridge')
    const botConnected = bridge && bridge.connected
    const tItems = [
      { label: '显示桌宠', click: () => { if (this.window && !this.window.isDestroyed()) { this.window.show(); this.window.focus() } } },
      { label: '隐藏桌宠', click: () => { if (this.window && !this.window.isDestroyed()) this.window.hide() } },
      { type: 'separator' },
      { label: botConnected ? '🟢 Bot 已连接' : '🔴 Bot 未连接', enabled: false },
      { type: 'separator' },
      { label: this.isClickThrough ? '✅ 点击穿透：开' : '⛔ 点击穿透：关', click: () => this.toggleClickThrough() },
      { type: 'separator' },
      { label: '退出', click: () => this.shutdown() },
    ]
    if (this.tray && !this.tray.isDestroyed()) {
      this.tray.setContextMenu(Menu.buildFromTemplate(tItems))
    }
  }

  _getPersonaItems() {
    if (!this.chatEngine) return []
    let personas = this._personaCache
    if (!personas || personas.length === 0) {
      return []
    }

    const current = this._getCurrentPersona()
    return personas.map(p => ({
      label: p.name === 'default' ? '默认 (友善)' : p.name,
      type: 'radio',
      checked: p.name === current,
      click: () => {
        this.chatEngine.setPersona(p.name)
        this._personaCache.forEach(x => { x.active = (x.name === p.name) })
        this._rebuildMenus()
      },
    }))
  }

  async _refreshPersonaCache() {
    if (this.chatEngine) {
      try { this._personaCache = await this.chatEngine.persona.getPersonaList() } catch { this._personaCache = [] }
    }
  }

  // ===== 托盘 =====

  createTray() {
    try {
      const icon = nativeImage.createFromPath(this.iconPath).resize({ width: 16, height: 16 })
      this.tray = new Tray(icon)
    } catch {
      this.tray = new Tray(nativeImage.createEmpty())
    }
    this.tray.setToolTip('莲莲桌宠')
    this._rebuildTrayMenu()
    this.tray.on('double-click', () => {
      if (this.window && !this.window.isDestroyed()) {
        if (this.window.isVisible()) this.window.hide()
        else { this.window.show(); this.window.focus() }
      }
    })
  }

  // ===== 渲染进程通信 =====

  _emitToRenderer(event, data) {
    if (this.window && !this.window.isDestroyed() && this.window.webContents && !this.window.webContents.isDestroyed()) {
      this.window.webContents.send('pet-event', event, data)
    }
  }

  // ===== 心跳 =====

  startHeartbeat() {
    setInterval(() => {
      this.pluginLoader.heartbeat()
    }, 30000)
  }

  // ===== 重建菜单 =====

  _rebuildMenus() {
    this._rebuildTrayMenu()
  }

  // ===== AI 聊天 =====

  async _handleChat(text, options = {}) {
    const visualContext = await this._buildVisualContext({ ...options, userText: text })
    if (!visualContext && this._isVisualQuestion(text, options)) {
      const result = { error: '', text: '我这边还没有可用的图片或屏幕截图。先粘贴/拖入图片，或者点一下屏幕分析。' }
      this._emitToRenderer('chat-response', result)
      return result
    }

    const bridge = this.pluginLoader.getLoaded('bot-bridge')
    if (bridge && bridge.connected) {
      const response = await bridge.sendChat(text, { ...options, visualContext })
      const result = {
        text: response?.text || response?.payload?.text || '',
        error: response?.error || response?.payload?.error || '',
      }
      this._emitToRenderer('chat-response', { text: result.text, error: result.error })
      return result
    }

    if (!this.chatEngine) {
      return { error: 'AI core not initialized', text: '' }
    }

    if (this.getConfig('ai.maintenanceMode')) {
      const result = { error: '', text: '莲莲正在维护中，等我一下。' }
      this._emitToRenderer('chat-response', result)
      return result
    }

    const opts = {
      persona: options.persona,
      personaName: options.personaName || this._getCurrentPersona(),
      replyLength: options.replyLength || this.getConfig('ai.replyLength'),
      contextTurns: this.getConfig('ai.contextEnabled') ? (options.contextTurns || this.getConfig('ai.contextTurns')) : 0,
      memory: this.getConfig('ai.memoryEnabled'),
      search: options.search,
      thinking: options.thinking,
      visualContext,
      onChunk: (chunk) => this._emitToRenderer('chat-stream-chunk', { chunk }),
    }
    console.log('[Chat] personaName:', opts.personaName)

    try {
      const result = await this.chatEngine.chat(this.chatUserId, this.chatUserName, text, opts)
      if (result.text && this._shouldAutoSpeak()) {
        const tts = this.pluginLoader.getLoaded('tts')
        if (tts) tts.speak(result.text, await this._getCurrentVoiceOptions())
      }
      this._emitToRenderer('chat-response', { text: result.text, error: result.error })
      return result
    } catch (err) {
      return { error: err.message, text: '' }
    }
  }

  _getChatHistory() {
    if (!this.chatEngine) return []
    return this.chatEngine.getHistory(this.chatUserId)
  }

  async _clearChatHistory() {
    if (this.chatEngine) await this.chatEngine.clearHistory(this.chatUserId)
    return true
  }

  async _clearMemory() {
    if (this.chatEngine) await this.chatEngine.clearMemory(this.chatUserId)
    return true
  }

  _getCurrentPersona() {
    if (this.chatEngine) {
      try {
        const fs = require('fs')
        const path = require('path')
        const file = path.join(this.dataPath, 'current-persona.txt')
        const data = fs.readFileSync(file, 'utf-8').trim()
        if (data) return data
      } catch {}
      try { return this.chatEngine.persona.getCurrent() } catch {}
    }
    return 'default'
  }

  _shouldAutoSpeak() {
    return this.getConfig('tts.enabled') && this.getConfig('tts.autoSpeak')
  }

  async _buildVisualContext(options = {}) {
    const imageIds = Array.isArray(options.imageIds) ? options.imageIds.filter(Boolean) : []
    const includeRecent = !!options.includeRecentImage || this._isVisualQuestion(options.userText, options)
    if (!imageIds.length && !includeRecent) return ''

    const items = []
    for (const imageId of imageIds) {
      const item = await imageHistory.getImage(this.dataPath, imageId).catch(() => null)
      if (item) items.push(item)
    }

    if (includeRecent || /这张图|这个图|图片|截图|屏幕|刚才.*看|刚刚.*看/.test(String(options.userText || ''))) {
      const recent = await imageHistory.getImage(this.dataPath, '').catch(() => null)
      if (recent && !items.some(item => item.id === recent.id)) items.push(recent)
    }

    if (!items.length) return ''
    for (const item of items) {
      if (!item.analysis && this._isVisualQuestion(options.userText, options)) {
        await this._analyzeImageFromHistory(item.id, options.userText || '这张图是什么？').catch(() => null)
      }
    }
    const refreshed = []
    for (const item of items) {
      const next = await imageHistory.getImage(this.dataPath, item.id).catch(() => item)
      refreshed.push(next || item)
    }
    return items.map((item, index) => {
      const current = refreshed[index] || item
      const header = `${index + 1}. ${current.name || current.filename || current.id} (${current.id})`
      const source = current.source ? `来源：${current.source}` : ''
      const analysis = current.analysis ? `分析：${current.analysis}` : '分析：这张图片已保存，但还没有成功分析。'
      return [header, source, analysis].filter(Boolean).join('\n')
    }).join('\n\n')
  }

  _isVisualQuestion(text, options = {}) {
    if (Array.isArray(options.imageIds) && options.imageIds.length) return true
    if (options.includeRecentImage) return true
    return /这张图|这个图|图片|截图|屏幕|刚才.*看|刚刚.*看|画面|照片|图里|屏幕上/.test(String(text || ''))
  }

  async getImageHistoryForAgent(limit = 10) {
    return imageHistory.listImages(this.dataPath, limit || 10)
  }

  async analyzeImageForAgent(params = {}) {
    const result = await this._analyzeImageFromHistory(params.imageId || '', params.question || '请分析这张图片。')
    if (result.success) return result.text
    return `图片分析失败：${result.error || '未知错误'}`
  }

  async _analyzeImageFromHistory(imageId, question = '这张图是什么？') {
    if (!this.chatEngine || !this.chatEngine.api) return { success: false, error: 'AI core not initialized' }
    try {
      const data = await imageHistory.readImageDataUrl(this.dataPath, imageId || '')
      if (!data || !data.dataUrl) return { success: false, error: '还没有可分析的图片。' }
      const result = await this.chatEngine.api.analyzeImage(data.dataUrl, question || '这张图是什么？', { detail: 'low', maxTokens: 500 })
      if (result.error || !result.text) {
        return { success: false, error: result.error || '图片分析没有返回内容。', item: data.item }
      }
      const item = await imageHistory.markImageAnalyzed(this.dataPath, data.item.id, result.text, question)
      this._emitToRenderer('image-analysis', { item, text: result.text })
      return { success: true, text: result.text, item }
    } catch (e) {
      return { success: false, error: e.message }
    }
  }

  async _captureAndAnalyzeScreen(question = '屏幕上现在在显示什么？', options = {}) {
    const monitor = this.pluginLoader.getLoaded('screen-monitor')
    if (monitor && typeof monitor.captureNow === 'function') {
      return monitor.captureNow(question, options)
    }
    try {
      const { captureScreen } = require('./plugins/screen-monitor/capture')
      const dataUrl = await captureScreen()
      if (!dataUrl) return { success: false, error: '没有截到屏幕画面。' }
      const item = await imageHistory.saveImageDataUrl(this.dataPath, dataUrl, { name: 'screen-capture', source: 'screen' })
      return this._analyzeImageFromHistory(item.id, question || '屏幕上现在在显示什么？')
    } catch (e) {
      return { success: false, error: e.message }
    }
  }

  // ===== 桌宠体验 =====

  registerGlobalShortcuts() {
    this.unregisterGlobalShortcuts()
    const pairs = [
      { key: this.getConfig('behavior.chatShortcut') || 'CommandOrControl+Shift+L', event: 'open-chat' },
      { key: this.getConfig('behavior.agentShortcut') || 'CommandOrControl+Shift+A', event: 'open-agent-input' },
    ]
    for (const item of pairs) {
      const key = String(item.key || '').trim()
      if (!key || this.globalShortcutKeys.includes(key)) continue
      try {
        const ok = globalShortcut.register(key, () => {
          if (this.window && !this.window.isDestroyed()) {
            this.window.show()
            this.window.focus()
          }
          this._emitToRenderer(item.event, {})
        })
        if (ok) this.globalShortcutKeys.push(key)
      } catch (e) {
        console.warn('[Shortcut]', key, e.message)
      }
    }
  }

  unregisterGlobalShortcuts() {
    for (const key of this.globalShortcutKeys || []) {
      try { globalShortcut.unregister(key) } catch {}
    }
    this.globalShortcutKeys = []
  }

  snapToEdge() {
    if (!this.window || this.window.isDestroyed()) return
    const [x, y] = this.window.getPosition()
    const [w, h] = this.window.getSize()
    const display = screen.getDisplayNearestPoint({ x: x + Math.round(w / 2), y: y + Math.round(h / 2) })
    const area = display.workArea
    const left = area.x + 8
    const right = area.x + area.width - w - 8
    const nextX = Math.abs(x - left) < Math.abs(x - right) ? left : right
    const nextY = Math.max(area.y + 8, Math.min(y, area.y + area.height - h - 8))
    this.window.setPosition(Math.round(nextX), Math.round(nextY))
    this._savePosition()
    this._emitToRenderer('action', { action: 'snap' })
  }

  _getDesktopExperience() {
    const assetPackDir = this.getConfig('behavior.assetPackDir') || ''
    const assetPackResolved = resolvePetAssetPack(assetPackDir)
    return {
      bubbleEnabled: this.getConfig('behavior.bubbleEnabled') !== false,
      walkEnabled: this.getConfig('behavior.walkEnabled') !== false,
      edgeSnap: this.getConfig('behavior.edgeSnap') !== false,
      sleepAfterMinutes: this.getConfig('behavior.sleepAfterMinutes') || 20,
      chatShortcut: this.getConfig('behavior.chatShortcut') || 'CommandOrControl+Shift+L',
      agentShortcut: this.getConfig('behavior.agentShortcut') || 'CommandOrControl+Shift+A',
      assetPack: this.getConfig('behavior.assetPack') || 'default',
      assetPackDir,
      assetUrl: assetPackResolved.idleUrl || '',
      assetPackResolved,
      reminders: {
        enabled: this.getConfig('reminders.enabled') !== false,
        pomodoroMinutes: this.getConfig('reminders.pomodoroMinutes') || 25,
        breakMinutes: this.getConfig('reminders.breakMinutes') || 5,
      },
    }
  }

  _saveDesktopExperience(config = {}) {
    const boolKeys = ['bubbleEnabled', 'walkEnabled', 'edgeSnap']
    for (const key of boolKeys) {
      if (config[key] !== undefined) this.setConfig(`behavior.${key}`, !!config[key])
    }
    const sleepAfterMinutes = parseInt(config.sleepAfterMinutes, 10)
    if (Number.isFinite(sleepAfterMinutes)) this.setConfig('behavior.sleepAfterMinutes', Math.max(1, Math.min(240, sleepAfterMinutes)))
    if (config.chatShortcut !== undefined) this.setConfig('behavior.chatShortcut', String(config.chatShortcut || '').trim())
    if (config.agentShortcut !== undefined) this.setConfig('behavior.agentShortcut', String(config.agentShortcut || '').trim())
    if (config.assetPack !== undefined) this.setConfig('behavior.assetPack', String(config.assetPack || 'default').slice(0, 80))
    if (config.assetPackDir !== undefined) this.setConfig('behavior.assetPackDir', String(config.assetPackDir || '').trim())
    if (config.reminders && typeof config.reminders === 'object') {
      if (config.reminders.enabled !== undefined) this.setConfig('reminders.enabled', !!config.reminders.enabled)
      const pomodoro = parseInt(config.reminders.pomodoroMinutes, 10)
      const rest = parseInt(config.reminders.breakMinutes, 10)
      if (Number.isFinite(pomodoro)) this.setConfig('reminders.pomodoroMinutes', Math.max(1, Math.min(180, pomodoro)))
      if (Number.isFinite(rest)) this.setConfig('reminders.breakMinutes', Math.max(1, Math.min(60, rest)))
    }
    this.registerGlobalShortcuts()
    this._emitToRenderer('desktop-experience', this._getDesktopExperience())
    return { success: true, config: this._getDesktopExperience() }
  }

  _remindersFile() {
    return path.join(this.dataPath, 'reminders.json')
  }

  _loadReminders() {
    try {
      const raw = JSON.parse(fs.readFileSync(this._remindersFile(), 'utf-8'))
      this.reminders = Array.isArray(raw.items) ? raw.items : []
    } catch {
      this.reminders = []
    }
  }

  _saveReminders() {
    try {
      if (!fs.existsSync(this.dataPath)) fs.mkdirSync(this.dataPath, { recursive: true })
      fs.writeFileSync(this._remindersFile(), JSON.stringify({ items: this.reminders, updatedAt: Date.now() }, null, 2), 'utf-8')
    } catch {}
  }

  startReminderLoop() {
    this._loadReminders()
    this.stopReminderLoop()
    this.reminderTimer = setInterval(() => this._checkReminders(), 15000)
  }

  stopReminderLoop() {
    if (this.reminderTimer) clearInterval(this.reminderTimer)
    this.reminderTimer = null
  }

  getReminders() {
    this._loadReminders()
    return this.reminders.filter(item => !item.doneAt).sort((a, b) => Number(a.dueAt || 0) - Number(b.dueAt || 0))
  }

  addReminder(reminder = {}) {
    const text = String(reminder.text || '').trim()
    if (!text) return { success: false, error: '提醒内容不能为空' }
    const dueAt = Number(reminder.dueAt) || (Date.now() + Math.max(1, parseInt(reminder.minutes, 10) || 10) * 60000)
    const item = {
      id: `rem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      type: reminder.type || 'reminder',
      text: text.slice(0, 200),
      dueAt,
      createdAt: Date.now(),
    }
    this.reminders = [item, ...this.getReminders()].slice(0, 80)
    this._saveReminders()
    return { success: true, item }
  }

  deleteReminder(id) {
    this._loadReminders()
    const before = this.reminders.length
    this.reminders = this.reminders.filter(item => item.id !== id)
    this._saveReminders()
    return { success: true, removed: before - this.reminders.length }
  }

  startPomodoro(options = {}) {
    const minutes = Math.max(1, Math.min(180, parseInt(options.minutes, 10) || this.getConfig('reminders.pomodoroMinutes') || 25))
    return this.addReminder({
      type: 'pomodoro',
      text: options.text || `番茄钟 ${minutes} 分钟到点`,
      dueAt: Date.now() + minutes * 60000,
    })
  }

  _checkReminders() {
    if (this.getConfig('reminders.enabled') === false) return
    this._loadReminders()
    const now = Date.now()
    let changed = false
    for (const item of this.reminders) {
      if (item.doneAt || Number(item.dueAt || 0) > now) continue
      item.doneAt = now
      changed = true
      this._emitToRenderer('reminder-fired', item)
      this._emitToRenderer('state', { state: 'proud' })
      this._emitToRenderer('bubble', { text: item.text, duration: 8000 })
      this._emitToRenderer('action', { action: item.type === 'pomodoro' ? 'proud' : 'surprise' })
    }
    if (changed) this._saveReminders()
  }

  async _getCurrentVoiceOptions() {
    const personaName = this._getCurrentPersona()
    const options = {
      personaName,
      provider: this.getConfig('tts.provider') || 'edge-tts',
      autoSpeak: !!this.getConfig('tts.autoSpeak'),
      voice: this.getConfig('tts.voice') || '',
      style: this.getConfig('tts.style') || '',
    }
    if (!this.chatEngine || !this.chatEngine._buildPersonaRuntimePlan) return options
    try {
      const plan = await this.chatEngine._buildPersonaRuntimePlan(personaName)
      if (plan?.voice) {
        options.voiceId = plan.voice.rawId || plan.voice.id || ''
        options.voiceAssetId = plan.voice.assetId || ''
        options.style = plan.voice.style || options.style
        options.plan = plan
      }
    } catch {}
    return options
  }
}

module.exports = App
