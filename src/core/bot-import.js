const fs = require('fs')
const path = require('path')
const { getBotDataDir } = require('./bot-discovery')

const MODEL_CONFIG_FILES = Object.freeze([
  'ai-provider.txt',
  'ai-model.txt',
  'ai-base-url.txt',
  'ai-enable-search.txt',
  'ai-enable-thinking.txt',
  'ai-providers-custom.json',
  'ai-fallback-chains.json',
])

const API_KEY_FILES = Object.freeze([
  'ai-openai-key.txt',
  'ai-deepseek-key.txt',
  'ai-dashscope-key.txt',
  'ai-glm-key.txt',
  'ai-mimorium-key.txt',
])

const AGENT_CONFIG_FILES = Object.freeze([
  'ai-tool-config.json',
  'ai-tool-mode.txt',
  'agent-crons.json',
  'agent-user-timezones.json',
])

const VOICE_FILES = Object.freeze([
  'ai-voice-config.json',
  'ai-voice-assets.json',
  'ai-random-voice-rate.json',
])

const VOICE_DIRS = Object.freeze([
  'ai-voices',
  'rare-voice',
])

const MEMORY_DIRS = Object.freeze([
  'agent-memory',
  'agent-memory-dashboard',
  'agent-plans',
])

const DESKTOP_AGENT_TOOLS = Object.freeze([
  'get_current_time',
  'calculate',
  'web_search',
  'web_fetch',
  'read_agent_skill',
  'read_file',
  'list_files',
  'find_files',
  'write_file',
  'edit_file',
  'append_file',
  'grep_search',
  'browser_action',
  'execute_javascript',
  'execute_shell',
  'get_token_usage',
  'set_user_timezone',
  'create_plan',
  'update_task_status',
  'check_plan_status',
  'finish_plan',
  'abandon_plan',
  'remember_memory',
  'search_memory',
  'forget_memory',
  'list_memory',
])

const KEY_LABELS = Object.freeze({
  'ai-openai-key.txt': 'OpenCode Go',
  'ai-deepseek-key.txt': 'DeepSeek',
  'ai-dashscope-key.txt': 'DashScope',
  'ai-glm-key.txt': 'GLM',
  'ai-mimorium-key.txt': 'MiMo',
})

function existsAsFile(file) {
  try { return fs.statSync(file).isFile() } catch { return false }
}

function existsAsDir(dir) {
  try { return fs.statSync(dir).isDirectory() } catch { return false }
}

function hasContent(file) {
  try { return !!fs.readFileSync(file, 'utf-8').trim() } catch { return false }
}

function countFiles(dir, predicate = () => true) {
  let count = 0
  function walk(current) {
    let entries = []
    try { entries = fs.readdirSync(current, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile() && predicate(full, entry.name)) count++
    }
  }
  if (existsAsDir(dir)) walk(dir)
  return count
}

function copyFileIfExists(srcDir, dstDir, name) {
  const src = path.join(srcDir, name)
  if (!existsAsFile(src)) return false
  const dst = path.join(dstDir, name)
  fs.mkdirSync(path.dirname(dst), { recursive: true })
  fs.copyFileSync(src, dst)
  return true
}

function copyDirSync(src, dst) {
  if (!existsAsDir(src)) return 0
  fs.mkdirSync(dst, { recursive: true })
  let copied = 0
  const entries = fs.readdirSync(src, { withFileTypes: true })
  for (const entry of entries) {
    const sp = path.join(src, entry.name)
    const dp = path.join(dst, entry.name)
    if (entry.isDirectory()) {
      copied += copyDirSync(sp, dp)
    } else if (entry.isFile()) {
      fs.mkdirSync(path.dirname(dp), { recursive: true })
      fs.copyFileSync(sp, dp)
      copied++
    }
  }
  return copied
}

function readJsonFile(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf-8').replace(/^\uFEFF/, '')) } catch { return null }
}

function writeJsonFile(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8')
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value))
}

function normalizeToolMap(value = {}) {
  const result = {}
  for (const name of DESKTOP_AGENT_TOOLS) {
    result[name] = !!value[name]
  }
  return result
}

function normalizeDesktopAgentConfig(raw = {}) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? cloneJson(raw) : {}
  const dashboard = source.channels?.dashboard || {}
  const qq = source.channels?.qq || {}
  const fallbackTools = {
    get_current_time: true,
    calculate: true,
    web_search: true,
    web_fetch: true,
    read_agent_skill: true,
    read_file: true,
    list_files: true,
    find_files: true,
    write_file: false,
    edit_file: false,
    append_file: false,
    grep_search: true,
    browser_action: false,
    execute_javascript: false,
    execute_shell: false,
    get_token_usage: true,
    set_user_timezone: true,
    create_plan: true,
    update_task_status: true,
    check_plan_status: true,
    finish_plan: true,
    abandon_plan: true,
    remember_memory: false,
    search_memory: true,
    forget_memory: false,
    list_memory: true,
  }
  const desktopTools = normalizeToolMap({ ...fallbackTools, ...(dashboard.tools || {}), ...(qq.tools || {}) })
  const desktopChannel = {
    enabled: dashboard.enabled !== false,
    tools: desktopTools,
  }
  return {
    ...source,
    version: Math.max(2, Number(source.version || 0) || 2),
    channels: {
      ...(source.channels || {}),
      pet: desktopChannel,
      desktop: cloneJson(desktopChannel),
    },
    dangerousPolicy: ['auto', 'confirm', 'block'].includes(source.dangerousPolicy) ? source.dangerousPolicy : 'confirm',
  }
}

function copyAgentConfig(src, dst) {
  let copied = 0
  const toolConfig = readJsonFile(path.join(src, 'ai-tool-config.json'))
  if (toolConfig) {
    writeJsonFile(path.join(dst, 'ai-tool-config.json'), normalizeDesktopAgentConfig(toolConfig))
    copied++
  }
  for (const name of AGENT_CONFIG_FILES.filter(name => name !== 'ai-tool-config.json')) {
    if (copyFileIfExists(src, dst, name)) copied++
  }
  return copied
}

function inspectSkillDir(dataDir) {
  const root = path.join(dataDir, 'ai-skills')
  const buckets = {}
  for (const name of ['core', 'modes', 'personas', 'lore', 'docs', 'workspace']) {
    buckets[name] = countFiles(path.join(root, name), (_full, file) => file.endsWith('.md'))
  }
  const total = Object.values(buckets).reduce((sum, value) => sum + value, 0)
  return { total, buckets }
}

function inspectApiKeys(dataDir) {
  return API_KEY_FILES
    .filter(name => hasContent(path.join(dataDir, name)))
    .map(name => ({ file: name, label: KEY_LABELS[name] || name.replace(/\.txt$/, '') }))
}

function buildCategory(id, label, count, options = {}) {
  return {
    id,
    label,
    count,
    available: count > 0,
    sensitive: !!options.sensitive,
    defaultSelected: options.defaultSelected !== false,
    details: options.details || {},
  }
}

function createBotImportPreview(options = {}) {
  const srcInfo = options.sourceInfo || getBotDataDir(options)
  if (!srcInfo.available || !srcInfo.path || !existsAsDir(srcInfo.path)) {
    return {
      available: false,
      source: srcInfo.source || '',
      categories: [],
      keyProviders: [],
    }
  }

  const dataDir = srcInfo.path
  const skills = inspectSkillDir(dataDir)
  const keyProviders = inspectApiKeys(dataDir)
  const voiceDirCount = VOICE_DIRS.reduce((sum, name) => sum + countFiles(path.join(dataDir, name)), 0)
  const voiceFileCount = VOICE_FILES.filter(name => existsAsFile(path.join(dataDir, name))).length
  const memoryCount = MEMORY_DIRS.reduce((sum, name) => sum + countFiles(path.join(dataDir, name)), 0)

  const categories = [
    buildCategory(
      'modelConfig',
      '模型与功能配置',
      MODEL_CONFIG_FILES.filter(name => existsAsFile(path.join(dataDir, name))).length,
    ),
    buildCategory('skills', '人格/世界观/技能', skills.total, { details: skills.buckets }),
    buildCategory(
      'agentConfig',
      'Agent 配置',
      AGENT_CONFIG_FILES.filter(name => existsAsFile(path.join(dataDir, name))).length,
    ),
    buildCategory('voiceAssets', '语音配置与资产', voiceDirCount + voiceFileCount),
    buildCategory('apiKeys', 'API Key', keyProviders.length, { sensitive: true, defaultSelected: false }),
    buildCategory('memory', 'Agent 记忆与计划', memoryCount, { sensitive: true, defaultSelected: false }),
  ]

  return {
    available: true,
    source: srcInfo.source || '',
    categories,
    keyProviders,
  }
}

function normalizeImportOptions(options = {}) {
  const include = options.include && typeof options.include === 'object' ? options.include : {}
  return {
    includeModelConfig: include.modelConfig !== false,
    includeSkills: include.skills !== false,
    includeAgentConfig: include.agentConfig !== false,
    includeVoiceAssets: include.voiceAssets !== false,
    includeApiKeys: include.apiKeys === true,
    includeMemory: include.memory === true,
  }
}

function importBotData(options = {}) {
  const targetDataDir = options.targetDataDir
  if (!targetDataDir) return { success: false, error: 'Target data dir is required' }

  const srcInfo = options.sourceInfo || getBotDataDir(options)
  if (!srcInfo.available || !srcInfo.path || !existsAsDir(srcInfo.path)) {
    return { success: false, error: 'Bot data not found' }
  }

  const importOptions = normalizeImportOptions(options)
  const src = srcInfo.path
  const dst = targetDataDir
  const copied = {}
  fs.mkdirSync(dst, { recursive: true })

  if (importOptions.includeModelConfig) {
    copied.modelConfig = MODEL_CONFIG_FILES.filter(name => copyFileIfExists(src, dst, name)).length
  }
  if (importOptions.includeSkills) {
    copied.skills = copyDirSync(path.join(src, 'ai-skills'), path.join(dst, 'ai-skills'))
  }
  if (importOptions.includeAgentConfig) {
    copied.agentConfig = copyAgentConfig(src, dst)
  }
  if (importOptions.includeVoiceAssets) {
    copied.voiceAssets = 0
    copied.voiceAssets += VOICE_FILES.filter(name => copyFileIfExists(src, dst, name)).length
    for (const name of VOICE_DIRS) copied.voiceAssets += copyDirSync(path.join(src, name), path.join(dst, name))
  }
  if (importOptions.includeApiKeys) {
    copied.apiKeys = API_KEY_FILES.filter(name => copyFileIfExists(src, dst, name)).length
  }
  if (importOptions.includeMemory) {
    copied.memory = 0
    for (const name of MEMORY_DIRS) copied.memory += copyDirSync(path.join(src, name), path.join(dst, name))
  }

  const categories = Object.keys(copied).filter(key => copied[key] > 0)
  const summary = {
    source: srcInfo.source || '',
    importedAt: new Date().toISOString(),
    categories,
    includeApiKeys: !!importOptions.includeApiKeys,
    counts: copied,
  }

  return { success: true, source: srcInfo.source || '', copied, summary }
}

module.exports = {
  MODEL_CONFIG_FILES,
  API_KEY_FILES,
  AGENT_CONFIG_FILES,
  VOICE_FILES,
  VOICE_DIRS,
  MEMORY_DIRS,
  createBotImportPreview,
  importBotData,
  normalizeDesktopAgentConfig,
}
