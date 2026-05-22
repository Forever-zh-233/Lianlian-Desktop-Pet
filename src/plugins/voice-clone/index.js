const fs = require('fs')
const path = require('path')
const { VOICES_DIR, VOICE_ASSETS_FILE } = require('../../core/constants')

const MIME_BY_EXT = {
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
}

function sanitizeId(value = '') {
  return String(value || '').replace(/[^a-zA-Z0-9\u4e00-\u9fff._-]/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'voice'
}

function sanitizeFilename(filename = '') {
  const base = path.basename(String(filename || ''))
  const ext = path.extname(base).slice(1).toLowerCase()
  if (!base || !MIME_BY_EXT[ext]) return ''
  return base.replace(/[^a-zA-Z0-9\u4e00-\u9fff._-]/g, '_').slice(0, 120)
}

function getAudioMime(filename = '') {
  const ext = path.extname(String(filename || '')).slice(1).toLowerCase()
  return MIME_BY_EXT[ext] || 'audio/mpeg'
}

function readStore() {
  try {
    const raw = JSON.parse(fs.readFileSync(VOICE_ASSETS_FILE, 'utf8'))
    return Array.isArray(raw) ? raw : Array.isArray(raw.assets) ? raw.assets : []
  } catch {
    return []
  }
}

function writeStore(assets) {
  fs.mkdirSync(path.dirname(VOICE_ASSETS_FILE), { recursive: true })
  const tmp = `${VOICE_ASSETS_FILE}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, JSON.stringify({ version: 1, assets }, null, 2), 'utf8')
  fs.renameSync(tmp, VOICE_ASSETS_FILE)
}

function normalizeAsset(raw = {}) {
  const filename = sanitizeFilename(raw.filename)
  const filePath = filename ? path.join(VOICES_DIR, filename) : ''
  let size = 0
  let mtime = 0
  let missing = true
  try {
    const stat = fs.statSync(filePath)
    size = stat.size
    mtime = stat.mtimeMs
    missing = !stat.isFile()
  } catch {}
  const baseName = filename ? path.basename(filename, path.extname(filename)) : ''
  const personaName = String(raw.personaName || raw.persona || baseName || '').trim().slice(0, 80)
  return {
    id: sanitizeId(raw.id || personaName || baseName),
    personaName,
    displayName: String(raw.displayName || raw.name || `${personaName || baseName} 克隆音色`).trim().slice(0, 80),
    description: String(raw.description || '').trim().slice(0, 300),
    filename,
    mimeType: raw.mimeType || getAudioMime(filename),
    size,
    mtime,
    sampleText: String(raw.sampleText || '你好，这是一段语音测试。').trim().slice(0, 120),
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || raw.createdAt || new Date().toISOString(),
    missing,
  }
}

class VoiceClonePlugin {
  constructor() {
    this.name = 'voice-clone'
    this.version = '1.0.0'
    this.description = '语音克隆'
    this.dependencies = ['tts']
    this.hasUI = false
    this._enabled = false
    this.app = null
    this.samples = []
  }

  get config() {
    return {
      provider: '',
      sampleCount: this.samples.length,
    }
  }

  set config(val) {}

  async onLoad(app) {
    this.app = app
    this._enabled = true
    if (this.app.pluginLoader.getLoaded('tts')) {
    }
  }

  async onUnload() {
    this._enabled = false
    this.samples = []
    this.app = null
  }

  async addSample(audioBuffer, transcript) {
    this.samples.push({ audio: audioBuffer, transcript, addedAt: Date.now() })
    return true
  }

  listAssets() {
    const fromStore = readStore().map(normalizeAsset)
    const seen = new Set(fromStore.map(item => item.filename))
    const files = []
    try {
      for (const filename of fs.readdirSync(VOICES_DIR)) {
        const safe = sanitizeFilename(filename)
        if (!safe || seen.has(safe)) continue
        files.push(normalizeAsset({ id: path.basename(safe, path.extname(safe)), filename: safe }))
      }
    } catch {}
    return fromStore.concat(files).sort((a, b) => (b.mtime || 0) - (a.mtime || 0))
  }

  findAsset(assetId) {
    const id = String(assetId || '').trim()
    const safe = sanitizeId(id)
    return this.listAssets().find(asset => asset.id === id || asset.id === safe || asset.filename === id || asset.personaName === id) || null
  }

  saveAssetMetadata(asset = {}) {
    try {
      const filename = sanitizeFilename(asset.filename)
      if (!filename) return { success: false, error: '音频文件名无效' }
      const filePath = path.join(VOICES_DIR, filename)
      const exists = fs.existsSync(filePath)
      if (!exists) return { success: false, error: '音频样本不存在，请先把文件放到 ai-voices 目录' }
      const existing = readStore().map(normalizeAsset)
      const normalized = normalizeAsset({
        ...asset,
        id: asset.id || path.basename(filename, path.extname(filename)),
        filename,
        updatedAt: new Date().toISOString(),
      })
      writeStore(existing.filter(item => item.id !== normalized.id && item.filename !== normalized.filename).concat(normalized))
      return { success: true, asset: normalized }
    } catch (e) {
      return { success: false, error: e.message }
    }
  }

  deleteAsset(assetId) {
    try {
      const asset = this.findAsset(assetId)
      if (!asset) return { success: false, error: '音色不存在' }
      if (asset.filename) {
        try { fs.unlinkSync(path.join(VOICES_DIR, asset.filename)) } catch {}
      }
      writeStore(readStore().map(normalizeAsset).filter(item => item.id !== asset.id && item.filename !== asset.filename))
      return { success: true, asset }
    } catch (e) {
      return { success: false, error: e.message }
    }
  }

  resolveAssetDataUri(assetId) {
    const asset = this.findAsset(assetId)
    if (!asset || !asset.filename || asset.missing) return ''
    try {
      const file = path.join(VOICES_DIR, asset.filename)
      const stat = fs.statSync(file)
      if (!stat.isFile() || stat.size < 1024 || stat.size > 10 * 1024 * 1024) return ''
      return `data:${asset.mimeType || getAudioMime(asset.filename)};base64,${fs.readFileSync(file).toString('base64')}`
    } catch {
      return ''
    }
  }

  async clearSamples() {
    this.samples = []
    return true
  }
}

module.exports = new VoiceClonePlugin()
