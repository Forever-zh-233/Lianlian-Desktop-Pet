const fs = require('fs')
const path = require('path')
const { PROVIDERS, REQUEST_TIMEOUT, CHUNK_TIMEOUT, FALLBACK_CHAINS_FILE, CUSTOM_PROVIDERS_FILE } = require('./constants')

const FALLBACK_STEPS = [
  { model: 'glm-4.6v-flash', provider: 'glm' },
  { model: 'deepseek-v4-flash', provider: 'opencode' },
  { model: 'qwen3.5-plus', provider: 'dashscope' },
  { model: 'qwen3.6-plus', provider: 'dashscope' },
]

class ApiClient {
  constructor(runtimeConfig) {
    this.runtimeConfig = runtimeConfig
  }

  async chat(messages, options = {}) {
    const config = await this.runtimeConfig.loadConfig()
    const { model, baseURL, apiKey } = config

    if (!apiKey) {
      return { error: '未配置 API Key。请在控制面板中配置。', text: '' }
    }

    const body = { model: model || 'deepseek-v4-flash', messages, max_tokens: options.maxTokens || 500 }
    if (options.temperature !== undefined) body.temperature = Math.max(0, Math.min(2, Number(options.temperature) || 0))
    if (options.search) {
      body.enable_search = true
      body.search_options = options.searchOptions || { forced_search: true }
      body.web_search_options = options.webSearchOptions || {}
    }
    Object.assign(body, this.runtimeConfig.getThinkingArgs(config, options.thinking !== undefined ? options.thinking : config.thinkingEnabled))
    if (options.onChunk) body.stream = true
    if (options.tools && options.tools.length > 0) {
      body.tools = options.tools
      body.tool_choice = options.tool_choice || 'auto'
    }

    return this._requestWithFallback(baseURL, apiKey, model, body, config, options, 0)
  }

  async analyzeImage(imageDataUrl, question = '请描述这张图片。', options = {}) {
    const messages = [
      { role: 'system', content: '你是一个谨慎的视觉助手。只描述图片中能看到的内容；看不清就明确说看不清。' },
      { role: 'user', content: [
        { type: 'image_url', image_url: { url: imageDataUrl, detail: options.detail || 'low' } },
        { type: 'text', text: question || '这张图是什么？' },
      ] },
    ]
    return this.chat(messages, { maxTokens: options.maxTokens || 500, fallbackSet: 'vision', thinking: false })
  }

  async _requestWithFallback(baseURL, apiKey, model, body, config, options, attempt) {
    const result = await this._request(baseURL, apiKey, body, options.onChunk)
    if (result.text) return result
    if (result.error && !this._shouldFallback(result.error)) return result

    const step = this._getFallbackSteps(options.fallbackSet || 'chat')[attempt]
    if (!step) return { error: '所有备用线路均不可用', text: '' }

    const providerCfg = PROVIDERS[step.provider] || this._getCustomProvider(step.provider)
    if (!providerCfg) return this._requestWithFallback(baseURL, apiKey, model, body, config, options, attempt + 1)

    const stepKey = this._resolveFallbackKey(step, config)
    if (!stepKey) return this._requestWithFallback(baseURL, apiKey, model, body, config, options, attempt + 1)

    const fbBody = { ...body, model: step.model }
    if (fbBody.stream) fbBody.stream = true
    Object.assign(fbBody, this.runtimeConfig.getThinkingArgs({ ...config, model: step.model, baseURL: providerCfg.baseURL }, options.thinking !== undefined ? options.thinking : config.thinkingEnabled))

    return this._requestWithFallback(providerCfg.baseURL, stepKey, step.model, fbBody, config, options, attempt + 1)
  }

  _readJson(file, fallback) {
    try {
      const stat = fs.statSync(file)
      if (!stat.isFile() || stat.size > 256 * 1024) return fallback
      return JSON.parse(fs.readFileSync(file, 'utf-8'))
    } catch {
      return fallback
    }
  }

  _getFallbackSteps(setName) {
    const data = this._readJson(FALLBACK_CHAINS_FILE, null)
    if (data?.chains && Array.isArray(data.chains[setName])) return data.chains[setName]
    if (data && Array.isArray(data[setName])) return data[setName]
    return FALLBACK_STEPS
  }

  _getCustomProvider(providerId) {
    const data = this._readJson(CUSTOM_PROVIDERS_FILE, [])
    if (!Array.isArray(data)) return null
    const provider = data.find(item => item && item.id === providerId)
    if (!provider || !provider.baseURL) return null
    return { baseURL: String(provider.baseURL).replace(/\/+$/, ''), keyFile: provider.keyFile || '' }
  }

  _resolveFallbackKey(step, config) {
    if (step.keyFile) {
      try {
        const stat = fs.statSync(step.keyFile)
        if (stat.isFile() && stat.size < 64 * 1024) {
          const key = fs.readFileSync(step.keyFile, 'utf-8').trim()
          if (key) return key
        }
      } catch {}
    }
    const custom = this._getCustomProvider(step.provider)
    if (custom?.keyFile) {
      try {
        const key = fs.readFileSync(custom.keyFile, 'utf-8').trim()
        if (key) return key
      } catch {}
    }
    return config.keys?.[step.provider] || config.apiKey || ''
  }

  _shouldFallback(error) {
    if (!error) return false
    if (error.includes('HTTP 429')) return true
    if (error.includes('HTTP 401')) return true
    if (error.includes('HTTP 400')) return true
    if (error.includes('Request timeout')) return true
    if (error.includes('fetch')) return true
    return false
  }

  async _request(baseURL, apiKey, body, onChunk) {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), onChunk ? CHUNK_TIMEOUT : REQUEST_TIMEOUT)

    try {
      const response = await fetch(`${baseURL}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
        body: JSON.stringify(body),
        signal: controller.signal,
      })

      clearTimeout(timeout)

      if (!response.ok) {
        const text = await response.text().catch(() => '')
        let msg = `HTTP ${response.status}`
        try { const j = JSON.parse(text); if (j.error?.message) msg += ': ' + j.error.message } catch {}
        return { error: msg, text: '' }
      }

      if (onChunk) return await this._readStream(response, onChunk)

      const data = await response.json()
      const choice = data.choices?.[0]
      if (!choice) return { error: 'No choices in response', text: '' }
      if (choice.message?.tool_calls) {
        return {
          text: choice.message.content || '',
          tool_calls: choice.message.tool_calls,
          message: choice.message,
        }
      }
      const text = choice.message?.content || choice.delta?.content || ''
      return { text: text.trim() }
    } catch (err) {
      clearTimeout(timeout)
      if (err.name === 'AbortError') return { error: 'Request timeout', text: '' }
      return { error: err.message, text: '' }
    }
  }

  async _readStream(response, onChunk) {
    const decoder = new TextDecoder()
    let buffer = ''
    let fullBody = ''
    let fullText = ''
    let foundEvent = false

    try {
      for await (const chunk of response.body) {
        const text = decoder.decode(chunk, { stream: true })
        fullBody += text
        buffer += text
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          foundEvent = true
          const data = line.slice(6).trim()
          if (data === '[DONE]') break
          try {
            const json = JSON.parse(data)
            const content = json.choices?.[0]?.delta?.content || ''
            if (content) { fullText += content; onChunk(content) }
          } catch {}
        }
      }
      if (!foundEvent && fullBody.trim()) {
        try {
          const data = JSON.parse(fullBody.trim())
          const text = data.choices?.[0]?.message?.content || data.choices?.[0]?.text || ''
          return { text: text.trim(), streamed: false }
        } catch {}
      }
    } catch (err) {
      return { error: err.message, text: fullText.trim() }
    }
    return { text: fullText.trim(), streamed: true }
  }
}

module.exports = ApiClient
