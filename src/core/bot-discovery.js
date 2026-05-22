const fs = require('fs')
const path = require('path')

function normalizePath(value) {
  const text = String(value || '').trim()
  if (!text) return ''
  try { return path.resolve(text) } catch { return '' }
}

function isDir(value) {
  try { return !!value && fs.statSync(value).isDirectory() } catch { return false }
}

function isFile(value) {
  try { return !!value && fs.statSync(value).isFile() } catch { return false }
}

function findProjectRoot(startDir = process.cwd()) {
  let dir = normalizePath(startDir)
  while (dir) {
    if (isFile(path.join(dir, 'package.json')) && isDir(path.join(dir, 'src'))) return dir
    const parent = path.dirname(dir)
    if (!parent || parent === dir) break
    dir = parent
  }
  return normalizePath(startDir)
}

function getBotProjectCandidates(options = {}) {
  const candidates = []
  const envProject = normalizePath(process.env.DESKPET_BOT_PROJECT_DIR)
  if (envProject) candidates.push({ source: 'env:DESKPET_BOT_PROJECT_DIR', path: envProject })

  const petRoot = findProjectRoot(options.petRoot || path.resolve(__dirname, '..', '..'))
  const parent = path.dirname(petRoot)
  for (const name of ['莲莲Bot', 'lianlian-bot', 'LianlianBot']) {
    candidates.push({ source: `sibling:${name}`, path: path.join(parent, name) })
  }

  return candidates
}

function detectBotProject(options = {}) {
  for (const item of getBotProjectCandidates(options)) {
    const pluginDir = path.join(item.path, 'packages', 'koishi-plugin-dongxuelian-ai')
    const dataDir = path.join(pluginDir, 'data')
    const agentDir = path.join(pluginDir, 'lib', 'agent')
    if (isDir(pluginDir)) {
      return {
        available: true,
        source: item.source,
        projectDir: item.path,
        pluginDir,
        dataDir: isDir(dataDir) ? dataDir : '',
        agentDir: isDir(agentDir) ? agentDir : '',
      }
    }
  }
  return { available: false, source: '', projectDir: '', pluginDir: '', dataDir: '', agentDir: '' }
}

function getBotDataDir(options = {}) {
  const envData = normalizePath(process.env.DESKPET_BOT_DATA_PATH)
  if (envData) return { path: envData, source: 'env:DESKPET_BOT_DATA_PATH', available: isDir(envData) }
  const detected = detectBotProject(options)
  return { path: detected.dataDir, source: detected.source, available: !!detected.dataDir && isDir(detected.dataDir) }
}

function getBotAgentDir(options = {}) {
  const envAgent = normalizePath(process.env.DESKPET_BOT_AGENT_DIR)
  if (envAgent) return { path: envAgent, source: 'env:DESKPET_BOT_AGENT_DIR', available: isDir(envAgent) }
  const detected = detectBotProject(options)
  return { path: detected.agentDir, source: detected.source, available: !!detected.agentDir && isDir(detected.agentDir) }
}

function getBotCapabilitySnapshot(options = {}) {
  const detected = detectBotProject(options)
  const data = getBotDataDir(options)
  const agent = getBotAgentDir(options)
  return {
    available: detected.available,
    source: detected.source || data.source || agent.source,
    hasData: data.available,
    hasAgent: agent.available,
    modeHint: detected.available ? 'copyable' : 'standalone',
  }
}

module.exports = {
  normalizePath,
  findProjectRoot,
  getBotProjectCandidates,
  detectBotProject,
  getBotDataDir,
  getBotAgentDir,
  getBotCapabilitySnapshot,
}
