const { captureScreen } = require('./capture')
const { analyzeScreen } = require('./analyzer')
const imageHistory = require('../../core/image-history')

function withTimeout(promise, timeoutMs, label) {
  let timer = null
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label || '操作'}超时`)), timeoutMs)
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer)
  })
}

class ScreenMonitorPlugin {
  constructor() {
    this.name = 'screen-monitor'
    this.version = '1.0.0'
    this.description = '屏幕感知'
    this.dependencies = []
    this.hasUI = true
    this._enabled = false
    this.app = null
    this.captureTimer = null
    this.lastAnalysis = null
    this.lastError = ''
    this.isCapturing = false
    this.frequencies = { off: 0, low: 300000, medium: 120000, high: 30000 }
  }

  get config() {
    return this.getConfig()
  }

  set config(val) {
    if (val.enabled !== undefined) this._enabled = !!val.enabled
    if (val.frequency) this._frequency = val.frequency
    this._resetTimer()
  }

  async onLoad(app) {
    this.app = app
    this._enabled = !!app.getConfig('screenMonitor.enabled')
    this._frequency = app.getConfig('screenMonitor.frequency') || 'off'
    this._resetTimer()
  }

  async onUnload() {
    this._enabled = false
    this._clearTimer()
    this.app = null
  }

  _resetTimer() {
    this._clearTimer()
    if (!this._enabled || this._frequency === 'off') return
    const interval = this.frequencies[this._frequency] || 0
    if (interval <= 0) return
    this.captureTimer = setInterval(() => this._capture(), interval)
  }

  _clearTimer() {
    if (this.captureTimer) { clearInterval(this.captureTimer); this.captureTimer = null }
  }

  async _capture(question = '屏幕上现在在显示什么？') {
    if (this.isCapturing) return { success: false, error: '屏幕分析正在进行中。' }
    this.isCapturing = true
    try {
      if (!await this._isVisionAvailable()) {
        this.lastError = '当前模型或供应商不支持视觉分析，或 API 未配置。'
        return { success: false, error: this.lastError }
      }
      const img = await withTimeout(captureScreen(), this._getTimeoutMs(), '截图')
      if (!img) return { success: false, error: '没有截到屏幕画面。' }
      const item = await imageHistory.saveImageDataUrl(this.app.dataPath, img, { name: 'screen-capture', source: 'screen' })
      const result = await withTimeout(analyzeScreen(img, this._getApiClient(), question), this._getTimeoutMs(), '屏幕分析')
      if (!result) return { success: false, error: '屏幕分析没有返回内容。', item }
      const analyzed = await imageHistory.markImageAnalyzed(this.app.dataPath, item.id, result, question)
      this.lastError = ''
      if (result !== this.lastAnalysis) {
        this.lastAnalysis = result
        this._onDetected(result, analyzed)
      }
      return { success: true, text: result, item: analyzed }
    } catch (err) {
      this.lastError = err.message
      console.error('[ScreenMonitor]', err.message)
      return { success: false, error: err.message }
    } finally {
      this.isCapturing = false
    }
  }

  async _isVisionAvailable() {
    if (!this.app || !this.app.chatEngine) return false
    try {
      await this.app.chatEngine.config.loadConfig(true)
      const model = this.app.chatEngine.config.getModel()
      const provider = this.app.chatEngine.config.getProvider()
      return /qwen|glm|kimi|omni/i.test(model) || /qwen|glm|kimi|mimo/i.test(provider)
    } catch { return false }
  }

  _getApiClient() {
    if (this.app && this.app.chatEngine && this.app.chatEngine.api) {
      return this.app.chatEngine.api
    }
    return null
  }

  _getTimeoutMs() {
    const value = this.app ? this.app.getConfig('screenMonitor.timeoutMs') : null
    const parsed = parseInt(value, 10)
    return Number.isFinite(parsed) ? Math.max(3000, Math.min(60000, parsed)) : 25000
  }

  _onDetected(result, item) {
    if (!this.app) return
    this.app._emitToRenderer('state', { state: 'thinking' })
    setTimeout(() => {
      this.app._emitToRenderer('state', { state: 'idle' })
      const txt = result || '你在看什么呢？'
      this.app._emitToRenderer('bubble', { text: txt.slice(0, 50), duration: 5000 })
      this.app._emitToRenderer('image-analysis', { item, text: result })
      this.app._emitToRenderer('action', { action: 'tilt' })
    }, 1500)
  }

  getConfig() {
    return {
      enabled: !!this._enabled,
      frequency: this._frequency || 'off',
      timeoutMs: this._getTimeoutMs(),
      privacy: '截图只保存在本机 data/image-history；不会自动上传，除非启用视觉分析并配置了模型 API。',
      running: !!this.isCapturing,
      lastAnalysis: this.lastAnalysis || '',
      lastError: this.lastError || '',
    }
  }

  setScreenConfig(config = {}) {
    if (!this.app) return { success: false, error: 'screen monitor not loaded' }
    const enabled = config.enabled !== undefined ? !!config.enabled : !!this._enabled
    const frequency = this.frequencies[config.frequency] !== undefined ? config.frequency : (this._frequency || 'off')
    const timeoutMs = parseInt(config.timeoutMs, 10)
    this.app.setConfig('screenMonitor.enabled', enabled)
    this.app.setConfig('screenMonitor.frequency', enabled ? frequency : 'off')
    if (Number.isFinite(timeoutMs)) this.app.setConfig('screenMonitor.timeoutMs', Math.max(3000, Math.min(60000, timeoutMs)))
    this._enabled = enabled
    this._frequency = enabled ? frequency : 'off'
    this._resetTimer()
    return { success: true, config: this.getConfig() }
  }

  captureNow(question = '屏幕上现在在显示什么？') {
    return this._capture(question)
  }

  onHeartbeat() {}
}

module.exports = new ScreenMonitorPlugin()
