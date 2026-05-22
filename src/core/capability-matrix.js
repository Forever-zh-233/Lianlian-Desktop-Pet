const fs = require('fs')
const path = require('path')
const { getBotCapabilitySnapshot } = require('./bot-discovery')

const CAPABILITIES = Object.freeze([
  { id: 'chat', label: '聊天', local: true, botCopy: true, bridge: true },
  { id: 'persona', label: '人格', local: true, botCopy: true, bridge: true },
  { id: 'lore', label: '世界观', local: true, botCopy: true, bridge: true },
  { id: 'agent', label: 'Agent', local: 'partial', botCopy: true, bridge: true },
  { id: 'agentTools', label: 'Agent 工具', local: 'partial', botCopy: true, bridge: true },
  { id: 'agentMemory', label: 'Agent 长期记忆', local: false, botCopy: true, bridge: true },
  { id: 'planMode', label: '计划模式', local: false, botCopy: true, bridge: true },
  { id: 'tts', label: 'TTS', local: 'partial', botCopy: true, bridge: true },
  { id: 'voiceClone', label: '语音克隆', local: false, botCopy: true, bridge: true },
  { id: 'stt', label: '语音识别', local: 'partial', botCopy: true, bridge: true },
  { id: 'vision', label: '图片识别', local: false, botCopy: true, bridge: true },
  { id: 'screenMonitor', label: '屏幕感知', local: 'partial', botCopy: false, bridge: false },
  { id: 'emotionReport', label: '今日情绪', local: false, botCopy: false, bridge: true },
  { id: 'groupOps', label: '群聊运营', local: false, botCopy: false, bridge: true },
  { id: 'reminders', label: '提醒/番茄钟', local: false, botCopy: false, bridge: false },
])

function hasAnyKey(dataDir) {
  try {
    return fs.readdirSync(dataDir).some(name => /-key\.txt$/i.test(name) && fs.readFileSync(path.join(dataDir, name), 'utf-8').trim())
  } catch {
    return false
  }
}

function hasSkillDir(dataDir, name) {
  try { return fs.statSync(path.join(dataDir, 'ai-skills', name)).isDirectory() } catch { return false }
}

function getLocalSignals(dataDir) {
  return {
    hasApiKey: hasAnyKey(dataDir),
    hasPersonas: hasSkillDir(dataDir, 'personas'),
    hasLore: hasSkillDir(dataDir, 'lore'),
  }
}

function resolveMode({ bridgeConnected = false, bot = null, local = null } = {}) {
  if (bridgeConnected) return 'bridge'
  if (bot && bot.hasData) return 'copyable'
  if (local && local.hasApiKey) return 'standalone'
  return 'setup'
}

function statusForCapability(capability, mode, bot) {
  if (mode === 'bridge') return capability.bridge ? 'ready' : 'missing'
  if (mode === 'copyable') {
    if (capability.botCopy === true && bot?.hasData) return 'copyable'
    if (capability.local === true) return 'ready'
    if (capability.local === 'partial') return 'partial'
    return 'missing'
  }
  if (mode === 'standalone') {
    if (capability.local === true) return 'ready'
    if (capability.local === 'partial') return 'partial'
    return 'missing'
  }
  return capability.local === true ? 'needsSetup' : 'missing'
}

function buildCapabilityMatrix(options = {}) {
  const dataDir = options.dataDir || ''
  const bridgeConnected = !!options.bridgeConnected
  const bot = options.bot || getBotCapabilitySnapshot(options)
  const local = getLocalSignals(dataDir)
  const mode = resolveMode({ bridgeConnected, bot, local })
  const capabilities = CAPABILITIES.map(item => ({
    id: item.id,
    label: item.label,
    status: statusForCapability(item, mode, bot),
  }))
  return { mode, local, bot, capabilities }
}

module.exports = {
  CAPABILITIES,
  getLocalSignals,
  resolveMode,
  buildCapabilityMatrix,
}
