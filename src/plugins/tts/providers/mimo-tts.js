const fs = require('fs')
const path = require('path')
const {
  MIMORIUM_KEY_FILE,
  VOICE_ASSETS_FILE,
  VOICES_DIR,
} = require('../../../core/constants')

const TTS_BASE_URL = 'https://token-plan-cn.xiaomimimo.com/v1'
const TTS_MODEL = 'mimo-v2.5-tts'
const TTS_CLONE_MODEL = 'mimo-v2.5-tts-voiceclone'
const DEFAULT_VOICE = '冰糖'
const NEUTRAL_STYLE = '自然清晰，语气稳定，情绪适度，贴合文本内容；不要夸张表演，不要强行卖萌，不要改变角色人设。'
const MAX_TTS_TEXT_LENGTH = 300
const MAX_STYLE_LENGTH = 240

const DATA_URI_RE = /^data:([^;,]+)(;base64)?,([\s\S]*)$/i
const BUILTIN_VOICES = ['冰糖', '茉莉', '苏打', '白桦', 'Mia', 'Chloe', 'Milo', 'Dean', 'mimo_default']

function readKey() {
  const candidates = [
    MIMORIUM_KEY_FILE,
    path.join(path.dirname(MIMORIUM_KEY_FILE), 'ai-mimorium-key.txt'),
  ]
  for (const file of candidates) {
    try {
      const key = fs.readFileSync(file, 'utf8').replace(/[\r\n]+/g, '').trim()
      if (key) return key
    } catch {}
  }
  return ''
}

function sanitizeStyle(value = '', fallback = NEUTRAL_STYLE) {
  const text = String(value || '')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/\b(?:sk|tp)-[A-Za-z0-9._~+/=-]{8,}\b/g, '[redacted-key]')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return (text || fallback).slice(0, MAX_STYLE_LENGTH)
}

function decodeAudioData(audioData) {
  const raw = String(audioData || '').trim()
  if (!raw) return { error: 'empty audio data' }
  let declaredMime = ''
  let base64 = raw
  const match = raw.match(DATA_URI_RE)
  if (match) {
    declaredMime = String(match[1] || '').toLowerCase()
    if (!match[2]) return { error: 'audio data URI is not base64 encoded', declaredMime }
    base64 = match[3] || ''
  }
  const normalized = String(base64).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/')
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized) || normalized.length % 4 === 1) return { error: 'invalid base64 audio payload', declaredMime }
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  const buffer = Buffer.from(padded, 'base64')
  return buffer.length ? { buffer, declaredMime } : { error: 'decoded audio payload is empty', declaredMime }
}

function hasUsableWavData(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 44) return false
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') return false
  let offset = 12
  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString('ascii', offset, offset + 4)
    const chunkSize = buffer.readUInt32LE(offset + 4)
    if (chunkId === 'data') return chunkSize > 0
    offset += 8 + chunkSize + (chunkSize % 2)
  }
  return false
}

function detectAudioMime(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return ''
  if (hasUsableWavData(buffer)) return 'audio/wav'
  if (buffer.length > 16 && buffer.toString('ascii', 0, 4) === 'OggS') return 'audio/ogg'
  if (buffer.length > 16 && buffer.toString('ascii', 0, 4) === 'fLaC') return 'audio/flac'
  if (buffer.length > 16 && buffer.toString('ascii', 4, 8) === 'ftyp') return 'audio/mp4'
  if (buffer.length > 32 && buffer.toString('ascii', 0, 3) === 'ID3') return 'audio/mpeg'
  if (buffer.length > 32 && buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) return 'audio/mpeg'
  return ''
}

function getAudioExtension(mimeType) {
  switch (mimeType) {
    case 'audio/wav': return '.wav'
    case 'audio/mpeg': return '.mp3'
    case 'audio/ogg': return '.ogg'
    case 'audio/flac': return '.flac'
    case 'audio/mp4': return '.m4a'
    default: return '.audio'
  }
}

function readVoiceAssets() {
  try {
    const raw = JSON.parse(fs.readFileSync(VOICE_ASSETS_FILE, 'utf8'))
    return Array.isArray(raw) ? raw : Array.isArray(raw.assets) ? raw.assets : []
  } catch {
    return []
  }
}

function resolveAssetDataUri(assetId = '') {
  const id = String(assetId || '').trim()
  if (!id) return ''
  const asset = readVoiceAssets().find(item => item && (item.id === id || item.filename === id || item.personaName === id))
  if (!asset || !asset.filename) return ''
  const file = path.join(VOICES_DIR, path.basename(asset.filename))
  try {
    const stat = fs.statSync(file)
    if (!stat.isFile() || stat.size < 1024 || stat.size > 10 * 1024 * 1024) return ''
    const mime = asset.mimeType || (file.endsWith('.wav') ? 'audio/wav' : 'audio/mpeg')
    return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`
  } catch {
    return ''
  }
}

function resolveVoice(config = {}) {
  if (String(config.voice || '').startsWith('data:')) return config.voice
  const voiceId = String(config.voiceId || config.voice || '').trim()
  if (voiceId === '__cloned__' || config.voiceAssetId) {
    const uri = resolveAssetDataUri(config.voiceAssetId || config.personaName || '')
    if (uri) return uri
  }
  if (voiceId && voiceId !== '__cloned__') return voiceId
  return DEFAULT_VOICE
}

async function speak(text, config = {}) {
  const apiKey = readKey()
  const voice = resolveVoice(config)
  const isClone = String(voice).startsWith('data:')
  const model = isClone ? TTS_CLONE_MODEL : TTS_MODEL
  if (!apiKey) throw new Error(`MiMo API key is empty: ${path.basename(MIMORIUM_KEY_FILE)}`)
  const ttsText = String(text || '').slice(0, MAX_TTS_TEXT_LENGTH).trim()
  if (!ttsText) throw new Error('TTS text is empty')

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), isClone ? 30000 : 15000)
  try {
    const response = await fetch(`${TTS_BASE_URL}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'user', content: sanitizeStyle(config.style) },
          { role: 'assistant', content: ttsText },
        ],
        audio: { format: 'wav', voice },
      }),
    })
    if (!response.ok) {
      const body = await response.text().catch(() => '')
      throw new Error(`MiMo TTS HTTP ${response.status}: ${String(body).slice(0, 200)}`)
    }
    const data = await response.json()
    const audioData = data?.choices?.[0]?.message?.audio?.data
    const decoded = decodeAudioData(audioData)
    if (!decoded.buffer) throw new Error(decoded.error || 'invalid audio data')
    const mime = detectAudioMime(decoded.buffer)
    if (!mime) throw new Error('decoded audio is not playable')
    Object.defineProperty(decoded.buffer, 'mimeType', { value: mime, enumerable: false })
    return decoded.buffer
  } finally {
    clearTimeout(timer)
  }
}

async function getStatus(options = {}) {
  return {
    mimoKeyConfigured: !!readKey(),
    builtinVoices: BUILTIN_VOICES.slice(),
    resolvedVoice: String(resolveVoice(options)).startsWith('data:') ? '__cloned__' : resolveVoice(options),
    cloneModel: TTS_CLONE_MODEL,
    ttsModel: TTS_MODEL,
  }
}

module.exports = {
  speak,
  getStatus,
  sanitizeStyle,
  detectAudioMime,
  getAudioExtension,
  resolveAssetDataUri,
  resolveVoice,
  BUILTIN_VOICES,
  TTS_MODEL,
  TTS_CLONE_MODEL,
  DEFAULT_VOICE,
}
