const fs = require('fs')
const path = require('path')
const {
  PROVIDERS,
  DEFAULT_PROVIDER,
  DEFAULT_MODEL,
} = require('./constants')

class RuntimeConfig {
  constructor(dataDir) {
    this.dataDir = dataDir
    this._cache = null
    this._thinkingEnabled = false
  }

  _providerFile() { return path.join(this.dataDir, 'ai-provider.txt') }
  _modelFile() { return path.join(this.dataDir, 'ai-model.txt') }
  _baseURLFile() { return path.join(this.dataDir, 'ai-base-url.txt') }
  _searchFile() { return path.join(this.dataDir, 'ai-enable-search.txt') }
  _thinkingFile() { return path.join(this.dataDir, 'ai-enable-thinking.txt') }
  _keyFile(provider) {
    const names = { opencode: 'ai-openai-key.txt', deepseek: 'ai-deepseek-key.txt', dashscope: 'ai-dashscope-key.txt', glm: 'ai-glm-key.txt', mimorium: 'ai-mimorium-key.txt' }
    return path.join(this.dataDir, names[provider] || names[DEFAULT_PROVIDER])
  }

  async loadConfig(force) {
    if (this._cache && !force) return this._cache

    const config = {
      provider: DEFAULT_PROVIDER,
      model: DEFAULT_MODEL,
      baseURL: '',
      apiKey: '',
      keys: {},
      searchEnabled: false,
      thinkingEnabled: false,
    }

    try {
      config.provider = fs.readFileSync(this._providerFile(), 'utf-8').trim() || config.provider
    } catch {}

    try {
      config.model = fs.readFileSync(this._modelFile(), 'utf-8').trim() || config.model
    } catch {}

    try {
      config.baseURL = fs.readFileSync(this._baseURLFile(), 'utf-8').trim()
    } catch {}

    if (!PROVIDERS[config.provider]) config.provider = DEFAULT_PROVIDER
    const provider = config.provider
    const providerCfg = PROVIDERS[provider]

    // 如果 ai-base-url.txt 的 URL 与当前供应商的默认 URL 不匹配，
    // 说明是从 Bot 的旧配置导入的，忽略它
    if (config.baseURL && providerCfg && config.baseURL !== providerCfg.baseURL) {
      config.baseURL = ''
    }

    if (!config.baseURL && providerCfg) {
      config.baseURL = providerCfg.baseURL
    }

    try {
      config.apiKey = fs.readFileSync(this._keyFile(provider), 'utf-8').trim()
    } catch {}

    // 读取所有供应商的 Key（用于 fallback 链）
    for (const p of Object.keys(PROVIDERS)) {
      try { config.keys[p] = fs.readFileSync(this._keyFile(p), 'utf-8').trim() } catch {}
    }

    try {
      config.searchEnabled = fs.readFileSync(this._searchFile(), 'utf-8').trim().toLowerCase() === 'on'
    } catch {}

    try {
      this._thinkingEnabled = fs.readFileSync(this._thinkingFile(), 'utf-8').trim().toLowerCase() === 'on'
    } catch {}
    config.thinkingEnabled = this._thinkingEnabled

    this._cache = config
    return config
  }

  getThinkingArgs(config = null, enabled = this._thinkingEnabled) {
    const cfg = config || this._cache || {}
    const model = String(cfg.model || '')
    const baseURL = String(cfg.baseURL || '')
    const isDashScope = /dashscope|aliyuncs/i.test(baseURL)
    if (!enabled) {
      if (isDashScope) return { enable_thinking: false }
      if (/glm|mimo|kimi/i.test(model)) return { thinking: { type: 'disabled' } }
      if (/deepseek/i.test(model)) return { enable_thinking: false }
      return {}
    }
    if (isDashScope) return { enable_thinking: true }
    if (/glm|mimo|kimi/i.test(model)) return { thinking: { type: 'enabled' } }
    return {}
  }

  get(provider) { return PROVIDERS[provider] || null }
  getProvider() { return this._cache ? this._cache.provider : DEFAULT_PROVIDER }
  getModel() { return this._cache ? this._cache.model : DEFAULT_MODEL }
  getApiKey() { return this._cache ? this._cache.apiKey : '' }
  getBaseURL() { return this._cache ? this._cache.baseURL : '' }
  getSearchEnabled() { return this._cache ? this._cache.searchEnabled : false }
  getThinkingEnabled() { return this._thinkingEnabled }
  setThinkingEnabled(val) { this._thinkingEnabled = !!val }
  resetCache() { this._cache = null }
}

module.exports = RuntimeConfig
