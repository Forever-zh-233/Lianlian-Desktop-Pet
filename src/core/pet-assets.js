const fs = require('fs')
const path = require('path')

const FALLBACK_IMAGES = ['idle.png', 'pet.png', 'lianlian.png']
const SUPPORTED_TYPES = new Set(['image', 'image-sequence', 'live2d', 'three'])

function toFileUrl(file) {
  return `file://${String(file || '').replace(/\\/g, '/')}`
}

function safeAssetPath(baseDir, fileName) {
  if (!baseDir || !fileName) return ''
  const base = path.resolve(baseDir)
  const full = path.resolve(base, fileName)
  if (full !== base && !full.startsWith(base + path.sep)) return ''
  try {
    if (fs.statSync(full).isFile()) return full
  } catch {}
  return ''
}

function readManifest(assetPackDir = '') {
  if (!assetPackDir) return null
  const file = path.join(assetPackDir, 'pet-asset.json')
  try {
    const stat = fs.statSync(file)
    if (!stat.isFile() || stat.size > 128 * 1024) return null
    const data = JSON.parse(fs.readFileSync(file, 'utf-8').replace(/^\uFEFF/, ''))
    if (!data || typeof data !== 'object') return null
    const type = SUPPORTED_TYPES.has(data.type) ? data.type : 'image'
    return { ...data, type }
  } catch {
    return null
  }
}

function resolvePetAssetPack(assetPackDir = '') {
  const dir = String(assetPackDir || '').trim()
  const manifest = readManifest(dir)
  const result = {
    type: manifest?.type || 'image',
    name: manifest?.name || 'default',
    idleUrl: '',
    states: {},
    sequences: {},
    live2d: null,
    three: null,
    warnings: [],
  }

  if (!dir) return result

  if (manifest) {
    const states = manifest.states && typeof manifest.states === 'object' ? manifest.states : {}
    for (const [state, fileName] of Object.entries(states)) {
      const file = safeAssetPath(dir, fileName)
      if (file) result.states[state] = toFileUrl(file)
      else result.warnings.push(`状态资源不可用：${state}`)
    }

    const sequences = manifest.sequences && typeof manifest.sequences === 'object' ? manifest.sequences : {}
    for (const [state, files] of Object.entries(sequences)) {
      if (!Array.isArray(files)) continue
      const resolved = files.map(fileName => safeAssetPath(dir, fileName)).filter(Boolean).map(toFileUrl)
      if (resolved.length) result.sequences[state] = resolved
    }

    if (manifest.live2d && typeof manifest.live2d === 'object') {
      const model = safeAssetPath(dir, manifest.live2d.model)
      result.live2d = model ? { ...manifest.live2d, modelUrl: toFileUrl(model) } : null
      if (manifest.type === 'live2d' && !result.live2d) result.warnings.push('Live2D 模型文件不可用')
    }

    if (manifest.three && typeof manifest.three === 'object') {
      const model = safeAssetPath(dir, manifest.three.model)
      result.three = model ? { ...manifest.three, modelUrl: toFileUrl(model) } : null
      if (manifest.type === 'three' && !result.three) result.warnings.push('3D 模型文件不可用')
    }
  }

  for (const name of FALLBACK_IMAGES) {
    const file = safeAssetPath(dir, name)
    if (file) {
      result.idleUrl = toFileUrl(file)
      break
    }
  }
  result.idleUrl = result.states.idle || result.idleUrl
  return result
}

module.exports = {
  readManifest,
  resolvePetAssetPack,
}
