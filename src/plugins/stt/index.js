const fs = require('fs/promises')
const path = require('path')
const { MIMORIUM_KEY_FILE } = require('../../core/constants')

const MIMO_BASE_URL = 'https://token-plan-cn.xiaomimimo.com/v1'
const MIMO_ASR_MODEL = 'mimo-v2.5'
const MAX_AUDIO_BYTES = 8 * 1024 * 1024

function getAudioMimeFromPath(file = '') {
  const ext = path.extname(String(file || '')).slice(1).toLowerCase()
  return {
    wav: 'audio/wav',
    mp3: 'audio/mpeg',
    ogg: 'audio/ogg',
    flac: 'audio/flac',
    m4a: 'audio/mp4',
    mp4: 'audio/mp4',
    webm: 'audio/webm',
  }[ext] || 'audio/wav'
}

async function readMimoKey() {
  try { return (await fs.readFile(MIMORIUM_KEY_FILE, 'utf8')).replace(/[\r\n]+/g, '').trim() } catch { return '' }
}

class STTPlugin {
  constructor() {
    this.name = 'stt'
    this.version = '1.0.0'
    this.description = '语音识别'
    this.dependencies = []
    this.hasUI = false
    this._enabled = false
    this.app = null
    this.onResult = null
  }

  get config() {
    return { provider: 'web-speech-api' }
  }

  set config(val) {}

  async onLoad(app) {
    this.app = app
    this._enabled = true
  }

  async onUnload() {
    this._enabled = false
    this.app = null
  }

  async startListening(onResult) {
    if (!this._enabled) return false
    this.onResult = onResult
    return true
  }

  stopListening() {
    this.onResult = null
  }

  async transcribeFile(filePath) {
    if (!this._enabled) return { success: false, error: 'STT plugin disabled' }
    const file = path.resolve(String(filePath || ''))
    let stat
    try { stat = await fs.stat(file) } catch { return { success: false, error: '音频文件不存在' } }
    if (!stat.isFile()) return { success: false, error: '不是音频文件' }
    if (stat.size <= 0 || stat.size > MAX_AUDIO_BYTES) return { success: false, error: `音频过大，最大 ${MAX_AUDIO_BYTES} bytes` }

    const apiKey = await readMimoKey()
    if (!apiKey) return { success: false, error: '未配置 MiMo API Key' }
    const buffer = await fs.readFile(file)
    const audio = `data:${getAudioMimeFromPath(file)};base64,${buffer.toString('base64')}`
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 30000)
    try {
      const response = await fetch(`${MIMO_BASE_URL}/chat/completions`, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: MIMO_ASR_MODEL,
          messages: [{
            role: 'user',
            content: [
              { type: 'text', text: '请将这段语音转写成文字，只返回转写文字本身。' },
              { type: 'input_audio', input_audio: { data: audio } },
            ],
          }],
          max_tokens: 500,
        }),
      })
      if (!response.ok) {
        const body = await response.text().catch(() => '')
        return { success: false, error: `ASR HTTP ${response.status}: ${String(body).slice(0, 160)}` }
      }
      const data = await response.json()
      const text = data?.choices?.[0]?.message?.content || ''
      return text.trim() ? { success: true, text: text.trim() } : { success: false, error: 'ASR 未返回文字' }
    } catch (e) {
      return { success: false, error: e.name === 'AbortError' ? 'ASR 超时' : e.message }
    } finally {
      clearTimeout(timer)
    }
  }
}

module.exports = new STTPlugin()
