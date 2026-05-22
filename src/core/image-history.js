const fs = require('fs/promises')
const path = require('path')

const MAX_IMAGE_BYTES = 8 * 1024 * 1024
const MAX_HISTORY = 80
const IMAGE_EXT_MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
}

function getImageDir(dataDir) {
  return path.join(dataDir, 'image-history')
}

function getImageIndexFile(dataDir) {
  return path.join(getImageDir(dataDir), 'index.json')
}

function safeImageId(value = '') {
  return String(value || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80)
}

function buildImageId(now = Date.now()) {
  return `img_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

function getMimeFromPath(filePath = '') {
  const ext = path.extname(String(filePath || '')).slice(1).toLowerCase()
  return IMAGE_EXT_MIME[ext] || ''
}

function getExtFromMime(mime = '') {
  const value = String(mime || '').toLowerCase()
  if (value.includes('png')) return 'png'
  if (value.includes('webp')) return 'webp'
  if (value.includes('gif')) return 'gif'
  if (value.includes('bmp')) return 'bmp'
  return 'jpg'
}

async function readIndex(dataDir) {
  try {
    const raw = JSON.parse((await fs.readFile(getImageIndexFile(dataDir), 'utf8')).replace(/^\uFEFF/, ''))
    return { items: Array.isArray(raw.items) ? raw.items : [] }
  } catch {
    return { items: [] }
  }
}

async function writeIndex(dataDir, items) {
  const dir = getImageDir(dataDir)
  await fs.mkdir(dir, { recursive: true })
  const file = getImageIndexFile(dataDir)
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now()
  await fs.writeFile(tmp, JSON.stringify({ items: items.slice(0, MAX_HISTORY), updatedAt: Date.now() }, null, 2), 'utf8')
  await fs.rename(tmp, file)
}

async function saveImageBuffer(dataDir, buffer, meta = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length <= 0) throw new Error('图片为空')
  if (buffer.length > MAX_IMAGE_BYTES) throw new Error(`图片过大，最大 ${MAX_IMAGE_BYTES} bytes`)
  const mime = meta.mimeType || getMimeFromPath(meta.name || '') || 'image/jpeg'
  const id = safeImageId(meta.id || buildImageId())
  const ext = getExtFromMime(mime)
  const dir = getImageDir(dataDir)
  await fs.mkdir(dir, { recursive: true })
  const filename = `${id}.${ext}`
  const file = path.join(dir, filename)
  await fs.writeFile(file, buffer)
  const item = {
    id,
    filename,
    name: String(meta.name || filename).slice(0, 160),
    mimeType: mime,
    size: buffer.length,
    source: String(meta.source || 'local').slice(0, 40),
    createdAt: Date.now(),
    analysis: '',
    question: '',
  }
  const index = await readIndex(dataDir)
  const items = [item, ...index.items.filter(x => x.id !== id)].slice(0, MAX_HISTORY)
  await writeIndex(dataDir, items)
  return item
}

async function saveImageFile(dataDir, filePath, meta = {}) {
  const file = path.resolve(String(filePath || ''))
  const stat = await fs.stat(file)
  if (!stat.isFile()) throw new Error('不是图片文件')
  const mime = getMimeFromPath(file)
  if (!mime) throw new Error('不支持的图片格式')
  const buffer = await fs.readFile(file)
  return saveImageBuffer(dataDir, buffer, { ...meta, name: meta.name || path.basename(file), mimeType: mime, source: meta.source || 'file' })
}

async function saveImageDataUrl(dataDir, dataUrl, meta = {}) {
  const match = String(dataUrl || '').match(/^data:([^;,]+);base64,([\s\S]+)$/i)
  if (!match || !/^image\//i.test(match[1])) throw new Error('不是有效图片 data URL')
  return saveImageBuffer(dataDir, Buffer.from(match[2], 'base64'), { ...meta, mimeType: match[1], source: meta.source || 'data-url' })
}

async function listImages(dataDir, limit = 20) {
  const index = await readIndex(dataDir)
  return index.items.slice(0, Math.max(1, Math.min(MAX_HISTORY, parseInt(limit, 10) || 20)))
}

async function getImage(dataDir, imageId = '') {
  const id = safeImageId(imageId)
  const items = await listImages(dataDir, MAX_HISTORY)
  return items.find(item => item.id === id) || items[0] || null
}

async function readImageDataUrl(dataDir, imageId = '') {
  const item = await getImage(dataDir, imageId)
  if (!item) return null
  const file = path.join(getImageDir(dataDir), item.filename)
  const buffer = await fs.readFile(file)
  return { item, dataUrl: `data:${item.mimeType || 'image/jpeg'};base64,${buffer.toString('base64')}` }
}

async function markImageAnalyzed(dataDir, imageId, analysis, question = '') {
  const id = safeImageId(imageId)
  const index = await readIndex(dataDir)
  const items = index.items.map(item => {
    if (item.id !== id) return item
    return { ...item, analysis: String(analysis || '').slice(0, 4000), question: String(question || '').slice(0, 500), analyzedAt: Date.now() }
  })
  await writeIndex(dataDir, items)
  return items.find(item => item.id === id) || null
}

function summarizeImages(items = []) {
  if (!items.length) return '还没有图片历史。'
  return items.map((item, index) => `${index + 1}. ${item.id} ${item.name || item.filename}${item.analysis ? `\n${item.analysis}` : ''}`).join('\n')
}

module.exports = {
  getImageDir,
  getImageIndexFile,
  safeImageId,
  saveImageFile,
  saveImageDataUrl,
  saveImageBuffer,
  listImages,
  getImage,
  readImageDataUrl,
  markImageAnalyzed,
  summarizeImages,
  MAX_IMAGE_BYTES,
}
