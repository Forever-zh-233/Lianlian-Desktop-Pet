const fs = require('fs')
const fsp = require('fs/promises')
const path = require('path')

const DEFAULT_CONFIG = {
  version: 2,
  channels: {
    pet: {
      enabled: true,
      tools: {
        get_current_time: true,
        calculate: true,
        web_search: true,
        web_fetch: true,
        read_agent_skill: true,
        read_file: true,
        list_files: true,
        find_files: true,
        grep_search: true,
        write_file: false,
        append_file: false,
        edit_file: false,
        execute_shell: false,
        execute_javascript: false,
        browser_action: false,
        get_token_usage: true,
        set_user_timezone: true,
        create_plan: true,
        update_task_status: true,
        check_plan_status: true,
        finish_plan: true,
        abandon_plan: true,
        remember_memory: true,
        search_memory: true,
        forget_memory: true,
        list_memory: true,
        read_image_history: true,
        analyze_historical_image: true,
      },
    },
    desktop: {
      enabled: true,
      tools: {},
    },
  },
  dangerousPolicy: 'confirm',
  enabledSkills: [],
  readFileRoots: [],
  queue: {
    maxGlobal: 2,
    maxPerChannel: 1,
    maxPendingPerUser: 1,
    timeoutMs: 90000,
  },
  planMode: {
    enabled: true,
    autoCreate: false,
  },
  memory: {
    enabled: true,
    adminOnly: false,
  },
}

let configCache = null
let configPath = null
let dataPath = null

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function normalizeToolMap(value, defaults) {
  const result = { ...defaults }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result
  for (const [name, enabled] of Object.entries(value)) result[name] = !!enabled
  return result
}

function normalizeChannel(value, defaults) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  return {
    enabled: source.enabled === undefined ? defaults.enabled !== false : !!source.enabled,
    tools: normalizeToolMap(source.tools, defaults.tools),
  }
}

function normalizeInteger(value, min, max, fallback) {
  const parsed = parseInt(value, 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(min, Math.min(max, parsed))
}

function normalizeRoot(root) {
  const value = String(root || '').trim()
  if (!value) return ''
  return path.resolve(value)
}

function buildDefaults() {
  const defaults = clone(DEFAULT_CONFIG)
  defaults.channels.desktop.tools = { ...defaults.channels.pet.tools }
  return defaults
}

function normalizeConfig(raw = {}) {
  const defaults = buildDefaults()
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const petSource = source.channels?.pet || source.channels?.desktop || source.channels?.dashboard || {}
  const desktopSource = source.channels?.desktop || source.channels?.pet || source.channels?.dashboard || {}
  const config = {
    version: 2,
    channels: {
      pet: normalizeChannel(petSource, defaults.channels.pet),
      desktop: normalizeChannel(desktopSource, defaults.channels.desktop),
    },
    dangerousPolicy: ['auto', 'confirm', 'block'].includes(source.dangerousPolicy) ? source.dangerousPolicy : defaults.dangerousPolicy,
    enabledSkills: Array.isArray(source.enabledSkills)
      ? source.enabledSkills.map(item => String(item || '').trim()).filter(Boolean).slice(0, 32)
      : defaults.enabledSkills,
    readFileRoots: Array.isArray(source.readFileRoots)
      ? source.readFileRoots.map(normalizeRoot).filter(Boolean).slice(0, 16)
      : defaults.readFileRoots,
    queue: {
      maxGlobal: normalizeInteger(source.queue?.maxGlobal, 1, 8, defaults.queue.maxGlobal),
      maxPerChannel: normalizeInteger(source.queue?.maxPerChannel, 1, 8, defaults.queue.maxPerChannel),
      maxPendingPerUser: normalizeInteger(source.queue?.maxPendingPerUser, 0, 8, defaults.queue.maxPendingPerUser),
      timeoutMs: normalizeInteger(source.queue?.timeoutMs, 5000, 10 * 60 * 1000, defaults.queue.timeoutMs),
    },
    planMode: {
      enabled: source.planMode?.enabled === undefined ? defaults.planMode.enabled : !!source.planMode.enabled,
      autoCreate: source.planMode?.autoCreate === undefined ? defaults.planMode.autoCreate : !!source.planMode.autoCreate,
    },
    memory: {
      enabled: source.memory?.enabled === undefined ? defaults.memory.enabled : !!source.memory.enabled,
      adminOnly: source.memory?.adminOnly === undefined ? defaults.memory.adminOnly : !!source.memory.adminOnly,
    },
  }

  for (const channel of Object.values(config.channels)) {
    channel.tools.browser_action = false
  }
  return config
}

function initConfig(dataDir) {
  dataPath = dataDir
  configPath = path.join(dataDir, 'ai-tool-config.json')
  configCache = null
  try {
    const raw = fs.readFileSync(configPath, 'utf-8')
    configCache = normalizeConfig(JSON.parse(raw))
  } catch {
    configCache = normalizeConfig(DEFAULT_CONFIG)
  }
}

function getAgentConfig() {
  if (!configCache) return normalizeConfig(DEFAULT_CONFIG)
  return clone(configCache)
}

async function saveAgentConfig(nextConfig) {
  const normalized = normalizeConfig(nextConfig)
  if (!configPath) {
    const base = dataPath || require('../../core/constants').DATA_DIR
    configPath = path.join(base, 'ai-tool-config.json')
  }
  await fsp.mkdir(path.dirname(configPath), { recursive: true })
  await fsp.writeFile(configPath, JSON.stringify(normalized, null, 2), 'utf-8')
  configCache = normalized
  return clone(normalized)
}

async function patchAgentConfig(patch = {}) {
  const current = getAgentConfig()
  return saveAgentConfig({
    ...current,
    ...patch,
    channels: {
      ...current.channels,
      ...(patch.channels || {}),
    },
    queue: {
      ...current.queue,
      ...(patch.queue || {}),
    },
    planMode: {
      ...current.planMode,
      ...(patch.planMode || {}),
    },
    memory: {
      ...current.memory,
      ...(patch.memory || {}),
    },
  })
}

async function setToolEnabled(channel, toolName, enabled) {
  const config = getAgentConfig()
  const ch = config.channels[channel]
  if (!ch) throw new Error(`未知渠道：${channel}`)
  ch.tools[String(toolName)] = !!enabled
  return saveAgentConfig(config)
}

function getDangerousPolicy() {
  const config = getAgentConfig()
  return config.dangerousPolicy || 'confirm'
}

function isToolEnabled(channel, toolName) {
  const config = getAgentConfig()
  const ch = config.channels[channel]
  if (!ch || !ch.enabled) return false
  return !!ch.tools[toolName]
}

function isChannelEnabled(channel) {
  const config = getAgentConfig()
  const ch = config.channels[channel]
  return !!(ch && ch.enabled)
}

function getEnabledSkills() {
  const config = getAgentConfig()
  return config.enabledSkills || []
}

function getReadFileRoots() {
  return getAgentConfig().readFileRoots.map(normalizeRoot).filter(Boolean)
}

function getQueueConfig() {
  return getAgentConfig().queue || buildDefaults().queue
}

function getPlanModeConfig() {
  return getAgentConfig().planMode || buildDefaults().planMode
}

function resetConfigForTests() {
  configCache = null
  configPath = null
  dataPath = null
}

module.exports = {
  initConfig,
  getAgentConfig,
  saveAgentConfig,
  patchAgentConfig,
  setToolEnabled,
  getDangerousPolicy,
  isToolEnabled,
  isChannelEnabled,
  getEnabledSkills,
  getReadFileRoots,
  getQueueConfig,
  getPlanModeConfig,
  normalizeConfig,
  resetConfigForTests,
  DEFAULT_CONFIG,
}
