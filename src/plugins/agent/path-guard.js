const fs = require('fs/promises')
const path = require('path')
const { DATA_DIR, SKILLS_DIR } = require('../../core/constants')
const { getReadFileRoots } = require('./config')

const WRITE_BLOCKED_BASENAMES = new Set([
  'ai-tool-config.json',
  'ai-tool-mode.txt',
  'pet-config.json',
])

function normalizeCase(value) {
  const resolved = path.resolve(String(value || ''))
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

function isInside(target, root) {
  const absTarget = normalizeCase(target)
  const absRoot = normalizeCase(root)
  return absTarget === absRoot || absTarget.startsWith(absRoot + path.sep)
}

function pushRoot(result, root) {
  if (!root) return
  const value = path.resolve(String(root))
  if (!result.some(item => normalizeCase(item) === normalizeCase(value))) result.push(value)
}

function getDefaultRoots() {
  const roots = []
  pushRoot(roots, process.cwd())
  pushRoot(roots, path.resolve(__dirname, '..', '..', '..'))
  pushRoot(roots, DATA_DIR)
  pushRoot(roots, SKILLS_DIR)
  return roots
}

function getConfiguredRoots() {
  const roots = []
  for (const root of getReadFileRoots()) pushRoot(roots, root)
  for (const root of getDefaultRoots()) pushRoot(roots, root)
  return roots
}

async function realpathOrResolve(target) {
  try { return await fs.realpath(path.resolve(target)) } catch { return path.resolve(target) }
}

async function getAllowedRoots() {
  const roots = []
  for (const root of getConfiguredRoots()) roots.push(await realpathOrResolve(root))
  return roots
}

function assertNotBlocked(target, label = '路径') {
  const basename = path.basename(path.resolve(String(target || '')))
  if (WRITE_BLOCKED_BASENAMES.has(basename)) throw new Error(`${label}禁止写入安全配置文件：${basename}`)
}

async function assertExistingPathInsideRoots(target, label = '路径') {
  const abs = path.resolve(String(target || ''))
  const real = await fs.realpath(abs).catch(() => null)
  if (!real) throw new Error(`${label}不存在：${abs}`)
  const roots = await getAllowedRoots()
  if (!roots.some(root => isInside(real, root))) throw new Error(`${label}超出允许范围：${abs}`)
  return { abs, real, roots }
}

async function assertNewPathInsideRoots(target, label = '路径', createDirectories = false) {
  const abs = path.resolve(String(target || ''))
  assertNotBlocked(abs, label)
  let parent = path.dirname(abs)
  let realParent = await fs.realpath(parent).catch(() => null)
  if (!realParent && createDirectories) {
    let current = parent
    while (!realParent && current !== path.dirname(current)) {
      current = path.dirname(current)
      realParent = await fs.realpath(current).catch(() => null)
    }
  }
  if (!realParent) throw new Error(`父目录不存在：${parent}`)
  const roots = await getAllowedRoots()
  if (!roots.some(root => isInside(realParent, root))) throw new Error(`${label}超出允许范围：${abs}`)
  return { abs, realParent, roots }
}

module.exports = {
  isInside,
  getDefaultRoots,
  getAllowedRoots,
  assertExistingPathInsideRoots,
  assertNewPathInsideRoots,
}
