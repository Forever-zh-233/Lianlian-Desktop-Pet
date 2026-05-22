const path = require('path')
const { spawn } = require('child_process')

class TTSPlugin {
  constructor() {
    this.name = 'tts'
    this.version = '1.0.0'
    this.description = '文字转语音'
    this.dependencies = []
    this.hasUI = false
    this._enabled = false
    this.config = {
      provider: 'edge-tts',
      autoSpeak: false,
      voice: 'zh-CN-XiaoxiaoNeural',
      style: '',
      rate: 0,
      volume: 1.0,
    }
    this._currentProcess = null
    this._queue = []
  }

  get config() {
    return this._config
  }

  set config(val) {
    this._config = val
  }

  async onLoad(app) {
    this.app = app
    this._enabled = true
    this.config = {
      ...this.config,
      provider: app.getConfig('tts.provider') || this.config.provider,
      autoSpeak: !!app.getConfig('tts.autoSpeak'),
      voice: app.getConfig('tts.voice') || this.config.voice,
      style: app.getConfig('tts.style') || this.config.style,
    }
    const pluginDir = path.join(__dirname, 'providers')

    try {
      const providers = {}
      const files = ['edge-tts', 'mimo-tts']
      for (const f of files) {
        try {
          providers[f] = require(path.join(pluginDir, f))
        } catch {}
      }
      this.providers = providers
    } catch {
      this.providers = {}
    }
  }

  async onUnload() {
    this._enabled = false
    this.providers = {}
    this.app = null
  }

  async speak(text, options = {}) {
    if (!this._enabled || !text) return false
    try {
      const merged = { ...this.config, ...(options || {}) }
      const providerName = merged.provider === 'mimo-voiceclone' ? 'mimo-tts' : (merged.provider || this.config.provider)
      if (merged.provider === 'mimo-voiceclone' && !merged.voiceId) merged.voiceId = '__cloned__'
      const provider = this.providers[providerName]
      if (provider && typeof provider.speak === 'function') {
        return await provider.speak(text, merged)
      }
      return await this._fallbackSpeak(text, merged)
    } catch (err) {
      console.error('[TTS] Speak failed:', err.message)
      return false
    }
  }

  stop() {
    if (this._currentProcess) {
      try { this._currentProcess.kill() } catch {}
      this._currentProcess = null
    }
    this._queue = []
  }

  async _fallbackSpeak(text, config = this.config) {
    try {
      const proc = spawn('edge-tts', [
        '--voice', config.voice || 'zh-CN-XiaoxiaoNeural',
        '--rate', `${config.rate || 0}%`,
        '--text', text,
        '--write-media', '-',
      ], { stdio: ['ignore', 'pipe', 'pipe'] })

      this._currentProcess = proc
      const chunks = []
      for await (const chunk of proc.stdout) chunks.push(chunk)

      await new Promise(resolve => proc.on('close', resolve))
      this._currentProcess = null
      return Buffer.concat(chunks)
    } catch {
      this._currentProcess = null
      return false
    }
  }

  getAudioExtension(mimeType) {
    return this.providers['mimo-tts']?.getAudioExtension
      ? this.providers['mimo-tts'].getAudioExtension(mimeType)
      : '.wav'
  }

  async getStatus(options = {}) {
    const providerName = options.provider === 'mimo-voiceclone' ? 'mimo-tts' : (options.provider || this.config.provider)
    const provider = this.providers[providerName]
    const status = {
      available: this._enabled,
      provider: providerName,
      providers: Object.keys(this.providers || {}),
      voice: options.voiceId || options.voice || this.config.voice,
      voiceAssetId: options.voiceAssetId || '',
      style: options.style || this.config.style || '',
      lastError: this._lastError || null,
    }
    if (provider && provider.getStatus) return { ...status, ...(await provider.getStatus(options)) }
    return status
  }
}

module.exports = new TTSPlugin()
