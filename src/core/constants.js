const path = require('path')
const os = require('os')

const DATA_DIR = process.env.DESKPET_DATA_DIR || path.join(os.homedir(), '.lianlian-pet', 'data')

const PROVIDERS = {
  opencode: {
    name: 'OpenCode Go',
    baseURL: 'https://opencode.ai/zen/go/v1',
    models: [
      { id: 'deepseek-v4-flash', name: 'DSv4' },
      { id: 'deepseek-v4-pro', name: 'DSv4pro' },
      { id: 'glm-5', name: 'GLM-5' },
      { id: 'glm-5.1', name: 'GLM-5.1' },
      { id: 'kimi-k2.5', name: 'Kimi K2.5' },
      { id: 'kimi-k2.6', name: 'Kimi K2.6' },
      { id: 'mimo-v2-pro', name: 'MiMo-V2-Pro' },
      { id: 'mimo-v2-omni', name: 'MiMo-V2-Omni' },
      { id: 'mimo-v2.5-pro', name: 'MiMo-V2.5-Pro' },
      { id: 'mimo-v2.5', name: 'MiMo-V2.5' },
      { id: 'minimax-m2.7', name: 'MiniMax M2.7' },
      { id: 'minimax-m2.5', name: 'MiniMax M2.5' },
      { id: 'qwen3.5-plus', name: '千问3.5' },
      { id: 'qwen3.6-plus', name: '千问3.6' },
    ],
  },
  deepseek: {
    name: 'DeepSeek 官方',
    baseURL: 'https://api.deepseek.com',
    models: [
      { id: 'deepseek-chat', name: 'deepseek-chat' },
      { id: 'deepseek-v4-flash', name: 'DeepSeek V4 Flash' },
      { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro' },
    ],
  },
  dashscope: {
    name: '阿里云',
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: [
      { id: 'qwen3.5-plus', name: 'qwen3.5' },
      { id: 'qwen3.6-plus', name: 'qwen3.6' },
      { id: 'qwen-turbo', name: 'Qwen Turbo' },
    ],
  },
  glm: {
    name: '智谱GLM',
    baseURL: 'https://open.bigmodel.cn/api/paas/v4',
    models: [
      { id: 'glm-4.6v-flash', name: 'GLM 4.6' },
    ],
  },
  mimorium: {
    name: '小米 MiMo',
    baseURL: 'https://token-plan-cn.xiaomimimo.com/v1',
    models: [
      { id: 'mimo-v2.5', name: 'MiMo 2.5' },
      { id: 'mimo-v2.5-pro', name: 'MiMo 2.5 Pro' },
      { id: 'mimo-v2-omni', name: 'MiMo V2 Omni' },
    ],
  },
}

const DEFAULT_PROVIDER = 'opencode'
const DEFAULT_MODEL = 'deepseek-v4-flash'
const DEFAULT_REPLY_LENGTH = 'medium'

const REQUEST_TIMEOUT = Number(process.env.DESKPET_REQUEST_TIMEOUT_MS || 25000)
const FALLBACK_TIMEOUT = 8000
const CHUNK_TIMEOUT = 30000

const MAX_CONTEXT_TURNS = 20
const MAX_MEMORY_ITEMS = 10
const MAX_REPLY_LENGTH_SHORT = 200
const MAX_REPLY_LENGTH_MEDIUM = 500
const MAX_REPLY_LENGTH_LONG = 1000
const CONVERSATION_EXPIRE_MS = 10 * 60 * 1000
const MAX_HISTORY_MESSAGES = 50

const KEY_FILES = {
  opencode: path.join(DATA_DIR, 'ai-openai-key.txt'),
  deepseek: path.join(DATA_DIR, 'ai-deepseek-key.txt'),
  dashscope: path.join(DATA_DIR, 'ai-dashscope-key.txt'),
  glm: path.join(DATA_DIR, 'ai-glm-key.txt'),
  mimorium: path.join(DATA_DIR, 'ai-mimorium-key.txt'),
}

const PROVIDER_FILE = path.join(DATA_DIR, 'ai-provider.txt')
const MODEL_FILE = path.join(DATA_DIR, 'ai-model.txt')
const BASE_URL_FILE = path.join(DATA_DIR, 'ai-base-url.txt')
const CUSTOM_PROVIDERS_FILE = path.join(DATA_DIR, 'ai-providers-custom.json')
const FALLBACK_CHAINS_FILE = path.join(DATA_DIR, 'ai-fallback-chains.json')
const SEARCH_ENABLED_FILE = path.join(DATA_DIR, 'ai-enable-search.txt')
const THINKING_MODE_FILE = path.join(DATA_DIR, 'ai-enable-thinking.txt')
const SKILLS_DIR = path.join(DATA_DIR, 'ai-skills')
const SKILLS_CORE_DIR = path.join(SKILLS_DIR, 'core')
const SKILLS_MODES_DIR = path.join(SKILLS_DIR, 'modes')
const SKILLS_PERSONAS_DIR = path.join(SKILLS_DIR, 'personas')
const SKILLS_LORE_DIR = path.join(SKILLS_DIR, 'lore')
const CONVERSATIONS_DIR = path.join(DATA_DIR, 'conversations')
const MEMORY_DIR = path.join(DATA_DIR, 'memory')
const VOICES_DIR = path.join(DATA_DIR, 'ai-voices')
const TTS_TEMP_DIR = path.join(DATA_DIR, 'tts-temp')
const VOICE_CONFIG_FILE = path.join(DATA_DIR, 'ai-voice-config.json')
const VOICE_ASSETS_FILE = path.join(DATA_DIR, 'ai-voice-assets.json')
const RANDOM_VOICE_RATE_FILE = path.join(DATA_DIR, 'ai-random-voice-rate.json')
const MIMORIUM_KEY_FILE = path.join(DATA_DIR, 'ai-mimorium-key.txt')

const REPLICATION_LENGTH = {
  short: MAX_REPLY_LENGTH_SHORT,
  medium: MAX_REPLY_LENGTH_MEDIUM,
  long: MAX_REPLY_LENGTH_LONG,
}

const LORE_TRIGGER_SET = new Set([
  '悲鸣', '鸣式', '岁主', '声骸', '瑝珑', '黑海岸', '残星会', '黎那汐塔', '今州', '乘霄山', '明庭',
  '超频', '残象潮', '无音区', '蜃境', '索拉里斯', '残象', '共鸣者', '协奏', '黑石', '天空海',
  '虚质', '拉古那', '七丘', '隐海修会', '新联邦', '深空联合', '拉海洛', '星炬学院', '角',
  '英白拉多', '利维亚坦', '隧者', '阿列夫一', '守岸人', '执花', '漂泊者', '斯瓦茨洛', '绯雪',
  '达妮娅', '爱弥斯', '卡提希娅', '坎特雷拉', '罗伊冰原', '黯原', '隧门', '虚质空间', '落日堤屿',
  '封存地', '寂静断崖', '恒黯之原', '隧锚', '永晖石', '共鸣模态', '海蚀', '一庭六州', '声骸之国',
  '黑石群岛', '泰缇斯', '夜归军', '北落野',
])

const TERRA_LORE_TRIGGER_SET = new Set([
  '矿石病', '源石', '天灾', '萨卡兹', '卡兹戴尔', '巴别塔', '罗德岛', '凯尔希', '泰拉',
  '移动城市', '博士', '阿米娅', '特雷西斯', 'W', '可露希尔', '爱国者', '赦罪师', '华法琳',
])

module.exports = {
  DATA_DIR,
  PROVIDERS,
  DEFAULT_PROVIDER,
  DEFAULT_MODEL,
  DEFAULT_REPLY_LENGTH,
  REQUEST_TIMEOUT,
  FALLBACK_TIMEOUT,
  CHUNK_TIMEOUT,
  MAX_CONTEXT_TURNS,
  MAX_MEMORY_ITEMS,
  MAX_REPLY_LENGTH_SHORT,
  MAX_REPLY_LENGTH_MEDIUM,
  MAX_REPLY_LENGTH_LONG,
  CONVERSATION_EXPIRE_MS,
  MAX_HISTORY_MESSAGES,
  KEY_FILES,
  PROVIDER_FILE,
  MODEL_FILE,
  BASE_URL_FILE,
  CUSTOM_PROVIDERS_FILE,
  FALLBACK_CHAINS_FILE,
  SEARCH_ENABLED_FILE,
  THINKING_MODE_FILE,
  SKILLS_DIR,
  SKILLS_CORE_DIR,
  SKILLS_MODES_DIR,
  SKILLS_PERSONAS_DIR,
  SKILLS_LORE_DIR,
  CONVERSATIONS_DIR,
  MEMORY_DIR,
  VOICES_DIR,
  TTS_TEMP_DIR,
  VOICE_CONFIG_FILE,
  VOICE_ASSETS_FILE,
  RANDOM_VOICE_RATE_FILE,
  MIMORIUM_KEY_FILE,
  REPLICATION_LENGTH,
  LORE_TRIGGER_SET,
  TERRA_LORE_TRIGGER_SET,
}
