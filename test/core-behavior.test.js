/**
 * 桌宠核心模块 — 行为级测试
 * 测试实际功能：文件读写、数据流、边缘情况
 * 使用临时目录，不污染真实数据
 */
const path = require('path')
const fs = require('fs')
const os = require('os')
const ROOT = path.resolve(__dirname, '..')
const CORE = path.join(ROOT, 'src/core')

let passed = 0
let failed = 0

function assert(cond, msg) {
  if (cond) { passed++; process.stdout.write('  ✅ ') }
  else { failed++; process.stdout.write('  ❌ ') }
  console.log(msg)
}

function group(name) { console.log(`\n=== ${name} ===`) }

// ===== 工具：创建临时数据目录 =====
function createTempDir() {
  const dir = path.join(os.tmpdir(), `deskpet-test-${Date.now()}`)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function cleanupTempDir(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }) } catch {}
}

async function main() {

// =========================================================================
// constants.js 行为测试
// =========================================================================
group('constants.js')
const constants = require(path.join(CORE, 'constants'))

assert(constants.DATA_DIR && constants.DATA_DIR.length > 0, 'DATA_DIR 非空')
assert(constants.PROVIDERS.opencode.models.length >= 10, 'opencode 至少 10 个模型')
assert(constants.PROVIDERS.deepseek.models.length >= 2, 'deepseek 至少 2 个模型')
assert(constants.PROVIDERS.dashscope.models.length >= 2, 'dashscope 至少 2 个模型')
assert(constants.PROVIDERS.glm.models.length >= 1, 'glm 至少 1 个模型')

// 验证每个模型的 id 和 name 都不为空
for (const [name, p] of Object.entries(constants.PROVIDERS)) {
  assert(p.baseURL.startsWith('http'), `${name} 的 baseURL 是有效 URL`)
  for (const m of p.models) {
    assert(m.id && m.id.length > 0, `${name}/${m.name} 有 id`)
    assert(m.name && m.name.length > 0, `${name}/${m.id} 有 name`)
  }
}

// 验证 REPLICATION_LENGTH 映射
assert(constants.REPLICATION_LENGTH.short === constants.MAX_REPLY_LENGTH_SHORT, 'short 映射正确')
assert(constants.REPLICATION_LENGTH.medium === constants.MAX_REPLY_LENGTH_MEDIUM, 'medium 映射正确')
assert(constants.REPLICATION_LENGTH.long === constants.MAX_REPLY_LENGTH_LONG, 'long 映射正确')

// 验证 KEY_FILES 包含所有供应商
for (const name of Object.keys(constants.PROVIDERS)) {
  assert(constants.KEY_FILES[name] !== undefined, `KEY_FILES 包含 ${name}`)
  assert(constants.KEY_FILES[name].endsWith('.txt'), `${name} 的 key 文件是 .txt`)
}

assert(constants.DEFAULT_PROVIDER.length > 0, '有默认供应商')
assert(constants.DEFAULT_MODEL.length > 0, '有默认模型')

// =========================================================================
// bot-discovery.js 行为测试
// =========================================================================
group('bot-discovery.js')
const botDiscovery = require(path.join(CORE, 'bot-discovery'))
const tmpDiscoveryRoot = createTempDir()
const fakePetRoot = path.join(tmpDiscoveryRoot, '莲莲桌宠')
const fakeBotRoot = path.join(tmpDiscoveryRoot, '莲莲Bot')
const fakePluginDir = path.join(fakeBotRoot, 'packages', 'koishi-plugin-dongxuelian-ai')
const fakeDataDir = path.join(fakePluginDir, 'data')
const fakeAgentDir = path.join(fakePluginDir, 'lib', 'agent')
fs.mkdirSync(path.join(fakePetRoot, 'src'), { recursive: true })
fs.writeFileSync(path.join(fakePetRoot, 'package.json'), '{}', 'utf-8')
fs.mkdirSync(fakeDataDir, { recursive: true })
fs.mkdirSync(fakeAgentDir, { recursive: true })

const detectedBot = botDiscovery.detectBotProject({ petRoot: fakePetRoot })
assert(detectedBot.available === true, '同级莲莲Bot 可被探测')
assert(detectedBot.dataDir === fakeDataDir, '探测到 Bot data 目录')
assert(detectedBot.agentDir === fakeAgentDir, '探测到 Bot agent 目录')

const originalBotDataPath = process.env.DESKPET_BOT_DATA_PATH
const envDataDir = path.join(tmpDiscoveryRoot, 'custom-data')
fs.mkdirSync(envDataDir, { recursive: true })
process.env.DESKPET_BOT_DATA_PATH = envDataDir
const envData = botDiscovery.getBotDataDir({ petRoot: fakePetRoot })
assert(envData.path === envDataDir && envData.available === true, 'DESKPET_BOT_DATA_PATH 覆盖 data 探测')
if (originalBotDataPath === undefined) delete process.env.DESKPET_BOT_DATA_PATH
else process.env.DESKPET_BOT_DATA_PATH = originalBotDataPath

const tmpMissingDiscoveryRoot = createTempDir()
const missingBot = botDiscovery.detectBotProject({ petRoot: path.join(tmpMissingDiscoveryRoot, 'missing-pet') })
assert(missingBot.available === false, '缺少 Bot 时返回不可用')
cleanupTempDir(tmpDiscoveryRoot)
cleanupTempDir(tmpMissingDiscoveryRoot)

// =========================================================================
// capability-matrix.js 行为测试
// =========================================================================
group('capability-matrix.js')
const capabilityMatrix = require(path.join(CORE, 'capability-matrix'))
const tmpCapability = createTempDir()
const setupMatrix = capabilityMatrix.buildCapabilityMatrix({
  dataDir: tmpCapability,
  bot: { available: false, hasData: false, hasAgent: false },
})
assert(setupMatrix.mode === 'setup', '无 key 无 Bot 时为 setup 模式')

fs.writeFileSync(path.join(tmpCapability, 'ai-openai-key.txt'), 'dummy-open-key', 'utf-8')
const standaloneMatrix = capabilityMatrix.buildCapabilityMatrix({
  dataDir: tmpCapability,
  bot: { available: false, hasData: false, hasAgent: false },
})
assert(standaloneMatrix.mode === 'standalone', '有本地 key 时为 standalone 模式')
assert(standaloneMatrix.capabilities.some(c => c.id === 'chat' && c.status === 'ready'), 'standalone 聊天可用')

const copyableMatrix = capabilityMatrix.buildCapabilityMatrix({
  dataDir: tmpCapability,
  bot: { available: true, hasData: true, hasAgent: true },
})
assert(copyableMatrix.mode === 'copyable', '有 Bot data 时为 copyable 模式')
assert(copyableMatrix.capabilities.some(c => c.id === 'agentMemory' && c.status === 'copyable'), 'Agent 记忆可复制')

const bridgeMatrix = capabilityMatrix.buildCapabilityMatrix({
  dataDir: tmpCapability,
  bridgeConnected: true,
  bot: { available: true, hasData: true, hasAgent: true },
})
assert(bridgeMatrix.mode === 'bridge', '桥接连接时为 bridge 模式')
assert(bridgeMatrix.capabilities.some(c => c.id === 'groupOps' && c.status === 'ready'), 'bridge 群聊运营可用')
cleanupTempDir(tmpCapability)

// =========================================================================
// bot-import.js 行为测试
// =========================================================================
group('bot-import.js')
const botImport = require(path.join(CORE, 'bot-import'))
const tmpImportRoot = createTempDir()
const fakeBotData = path.join(tmpImportRoot, 'bot-data')
const fakePetData = path.join(tmpImportRoot, 'pet-data')
fs.mkdirSync(path.join(fakeBotData, 'ai-skills', 'personas'), { recursive: true })
fs.mkdirSync(path.join(fakeBotData, 'ai-skills', 'lore'), { recursive: true })
fs.mkdirSync(path.join(fakeBotData, 'agent-memory'), { recursive: true })
fs.writeFileSync(path.join(fakeBotData, 'ai-provider.txt'), 'deepseek', 'utf-8')
fs.writeFileSync(path.join(fakeBotData, 'ai-model.txt'), 'deepseek-v4-pro', 'utf-8')
fs.writeFileSync(path.join(fakeBotData, 'ai-openai-key.txt'), 'dummy-import-key', 'utf-8')
fs.writeFileSync(path.join(fakeBotData, 'ai-tool-config.json'), JSON.stringify({
  version: 2,
  channels: {
    dashboard: { enabled: true, tools: { get_current_time: true, read_file: true, execute_shell: true, remember_memory: true } },
    qq: { enabled: true, tools: { web_search: true } },
  },
  dangerousPolicy: 'confirm',
}), 'utf-8')
fs.writeFileSync(path.join(fakeBotData, 'ai-voice-assets.json'), '{}', 'utf-8')
fs.writeFileSync(path.join(fakeBotData, 'ai-skills', 'personas', 'SKILL.test.md'), '---\nname: test\n---\n\nhello', 'utf-8')
fs.writeFileSync(path.join(fakeBotData, 'ai-skills', 'lore', 'SKILL.world.md'), '---\nname: world\n---\n\nworld', 'utf-8')
fs.writeFileSync(path.join(fakeBotData, 'agent-memory', 'memory.json'), '[]', 'utf-8')

const preview = botImport.createBotImportPreview({
  sourceInfo: { available: true, path: fakeBotData, source: 'test-source' },
})
assert(preview.available === true, 'Bot 导入预览可用')
assert(preview.categories.some(c => c.id === 'skills' && c.count === 2), '导入预览统计人格与世界观')
assert(preview.categories.some(c => c.id === 'apiKeys' && c.sensitive && c.defaultSelected === false), 'API Key 默认不选中')
assert(preview.categories.some(c => c.id === 'memory' && c.sensitive && c.defaultSelected === false), '记忆默认不选中')

const importDefault = botImport.importBotData({
  targetDataDir: fakePetData,
  sourceInfo: { available: true, path: fakeBotData, source: 'test-source' },
})
assert(importDefault.success === true, '默认导入成功')
assert(fs.existsSync(path.join(fakePetData, 'ai-model.txt')), '默认导入模型配置')
assert(fs.existsSync(path.join(fakePetData, 'ai-skills', 'personas', 'SKILL.test.md')), '默认导入人格')
const importedAgentConfig = JSON.parse(fs.readFileSync(path.join(fakePetData, 'ai-tool-config.json'), 'utf-8'))
assert(importedAgentConfig.channels.pet.enabled === true, 'Bot Agent config 映射 pet 渠道')
assert(importedAgentConfig.channels.desktop.enabled === true, 'Bot Agent config 映射 desktop 渠道')
assert(importedAgentConfig.channels.pet.tools.read_file === true, 'pet 渠道继承 dashboard 工具')
assert(importedAgentConfig.channels.pet.tools.web_search === true, 'pet 渠道继承 qq 工具')
assert(!fs.existsSync(path.join(fakePetData, 'ai-openai-key.txt')), '默认不导入 API Key')
assert(!fs.existsSync(path.join(fakePetData, 'agent-memory', 'memory.json')), '默认不导入 Agent 记忆')
assert(!String(importDefault.summary.source || '').includes(fakeBotData), '导入摘要不记录真实路径')

const importSensitive = botImport.importBotData({
  targetDataDir: fakePetData,
  sourceInfo: { available: true, path: fakeBotData, source: 'test-source' },
  include: { apiKeys: true, memory: true },
})
assert(importSensitive.success === true, '显式选择敏感项后导入成功')
assert(fs.existsSync(path.join(fakePetData, 'ai-openai-key.txt')), '显式导入 API Key')
assert(fs.existsSync(path.join(fakePetData, 'agent-memory', 'memory.json')), '显式导入 Agent 记忆')
cleanupTempDir(tmpImportRoot)

// =========================================================================
// persona-schema.js 行为测试
// =========================================================================
group('persona-schema.js')
const personaSchema = require(path.join(CORE, 'persona-schema'))
const schemaDoc = personaSchema.parsePersonaDocument('---\nschema: 1\nname: 莲莲\nwill: 0.8\nnsfw: none\nvoice_id: __cloned__\nvoice_asset_id: voice-a\n---\n\n正文', { type: 'persona' })
assert(schemaDoc.hasFrontmatter === true, '人格 schema 解析 frontmatter')
assert(schemaDoc.meta.name === '莲莲', '人格 schema 读取 name')
assert(schemaDoc.body === '正文', '人格 schema 分离正文')
assert(schemaDoc.diagnostics.length === 0, '合法人格 schema 无诊断')

const legacyDoc = personaSchema.parsePersonaDocument('只有正文', { type: 'persona' })
assert(legacyDoc.diagnostics.some(d => d.code === 'missing_frontmatter'), '缺 frontmatter 产生诊断')
assert(legacyDoc.diagnostics.some(d => d.code === 'missing_name'), '缺 name 产生诊断')

const invalidDoc = personaSchema.parsePersonaDocument('---\nschema: 9\nname: 坏例子\nwill: 9\nnsfw: mystery\nvoice_asset_id: sample-a\nunknown_x: true\n---\n\n正文', { type: 'persona' })
assert(invalidDoc.diagnostics.some(d => d.code === 'unsupported_schema_version'), 'schema 版本异常有诊断')
assert(invalidDoc.diagnostics.some(d => d.code === 'will_out_of_range'), 'will 越界有诊断')
assert(invalidDoc.diagnostics.some(d => d.code === 'unknown_nsfw_policy'), '未知 nsfw 有诊断')
assert(invalidDoc.diagnostics.some(d => d.code === 'voice_asset_without_clone_voice'), '克隆音色字段不完整有诊断')
assert(invalidDoc.diagnostics.some(d => d.code === 'unknown_frontmatter_field'), '未知字段有诊断')

// =========================================================================
// persona-runtime-plan / prompt / safety 行为测试
// =========================================================================
group('persona-runtime-plan.js / chat-prompt-builder.js / reply-safety.js')
const runtimePlan = require(path.join(CORE, 'persona-runtime-plan'))
const promptBuilder = require(path.join(CORE, 'chat-prompt-builder'))
const replySafety = require(path.join(CORE, 'reply-safety'))
const compiledPlan = runtimePlan.compilePersonaRuntimePlan({
  personaName: '测试人格',
  personaContent: '---\nschema: 1\nname: 测试人格\nlore: test-lore\nwill: 1.4\nnsfw: reply\nvoice_id: __cloned__\nvoice_asset_id: va1\nvoice_style: 平静\n---\n\n人格正文',
})
assert(compiledPlan.prompt.body === '人格正文', '运行计划提取人格正文')
assert(compiledPlan.lore.primary === 'test-lore', '运行计划提取 lore')
assert(compiledPlan.random.will === 1.4, '运行计划提取 will')
assert(compiledPlan.voice.assetId === 'va1', '运行计划提取 voice_asset_id')
assert(compiledPlan.safety.nsfw === 'reply', '运行计划提取 nsfw')
assert(!!promptBuilder.createMemoryMessage('喜欢喝茶'), 'prompt builder 生成记忆消息')
assert(!!promptBuilder.createSearchRuleMessage({ searchEnabled: true }), 'prompt builder 生成搜索规则')
assert(promptBuilder.createVisualContextMessage('图片分析：一只猫')?.content.includes('视觉上下文'), 'prompt builder 生成视觉上下文')
assert(promptBuilder.createNsfwMessage(compiledPlan)?.content.includes('适度宽松'), 'prompt builder 生成 nsfw 规则')
assert(replySafety.sanitizeReplyText('<think>秘密思考</think> 正文') === '正文', '回复安全剥离 thinking 标签')
assert(replySafety.isUnsafeThinkingReply('我的思路是先这样') === true, '回复安全识别思考泄漏')

// =========================================================================
// image-history.js 行为测试
// =========================================================================
group('image-history.js')
const imageHistory = require(path.join(CORE, 'image-history'))
const tmpImageHistory = createTempDir()
const pngDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMB/ax84nAAAAAASUVORK5CYII='
const savedImage = await imageHistory.saveImageDataUrl(tmpImageHistory, pngDataUrl, { name: 'tiny.png', source: 'test' })
assert(savedImage.id.startsWith('img_'), '图片历史保存 data URL')
const imageItems = await imageHistory.listImages(tmpImageHistory, 10)
assert(imageItems.length === 1 && imageItems[0].name === 'tiny.png', '图片历史可列表')
const imageData = await imageHistory.readImageDataUrl(tmpImageHistory, savedImage.id)
assert(imageData.dataUrl.startsWith('data:image/png;base64,'), '图片历史可读回 data URL')
await imageHistory.markImageAnalyzed(tmpImageHistory, savedImage.id, '一张 1x1 测试图', '这张图是什么？')
const analyzedImages = await imageHistory.listImages(tmpImageHistory, 10)
assert(analyzedImages[0].analysis.includes('测试图'), '图片历史记录分析结果')
assert(imageHistory.summarizeImages(analyzedImages).includes(savedImage.id), '图片历史摘要包含 id')
cleanupTempDir(tmpImageHistory)

// =========================================================================
// pet-assets.js 行为测试
// =========================================================================
group('pet-assets.js')
const petAssets = require(path.join(CORE, 'pet-assets'))
const tmpPetAssets = createTempDir()
fs.writeFileSync(path.join(tmpPetAssets, 'idle.png'), 'fake-image', 'utf-8')
fs.writeFileSync(path.join(tmpPetAssets, 'happy.png'), 'fake-image', 'utf-8')
fs.writeFileSync(path.join(tmpPetAssets, 'pet-asset.json'), JSON.stringify({
  name: '测试资产包',
  type: 'image-sequence',
  states: { idle: 'idle.png', proud: 'happy.png' },
  sequences: { walk: ['idle.png', 'happy.png'] },
}), 'utf-8')
const resolvedPetAssets = petAssets.resolvePetAssetPack(tmpPetAssets)
assert(resolvedPetAssets.type === 'image-sequence', '宠物资产包读取 manifest 类型')
assert(resolvedPetAssets.states.proud.startsWith('file://'), '宠物资产包解析状态图片')
assert(resolvedPetAssets.sequences.walk.length === 2, '宠物资产包预留图片序列')
cleanupTempDir(tmpPetAssets)

// =========================================================================
// runtime-config.js 行为测试
// =========================================================================
group('runtime-config.js')
const RuntimeConfig = require(path.join(CORE, 'runtime-config'))

// 测试 1：无文件时的默认值
const tmp1 = createTempDir()
const cfg1 = new RuntimeConfig(tmp1)
const config1 = await cfg1.loadConfig()
assert(config1.provider === 'opencode', '空目录默认 provider = opencode')
assert(config1.model === 'deepseek-v4-flash', '空目录默认 model = deepseek-v4-flash')
assert(config1.apiKey === '', '空目录默认 apiKey = ""')
assert(config1.searchEnabled === false, '空目录默认 searchEnabled = false')
assert(cfg1.getThinkingEnabled() === false, '空目录默认 thinking = false')
cleanupTempDir(tmp1)

// 测试 2：有配置文件
const tmp2 = createTempDir()
fs.writeFileSync(path.join(tmp2, 'ai-provider.txt'), 'deepseek')
fs.writeFileSync(path.join(tmp2, 'ai-deepseek-key.txt'), 'dummy-deepseek-key')
fs.writeFileSync(path.join(tmp2, 'ai-model.txt'), 'deepseek-v4-pro')
fs.writeFileSync(path.join(tmp2, 'ai-enable-search.txt'), 'on')
fs.writeFileSync(path.join(tmp2, 'ai-enable-thinking.txt'), 'on')

const cfg2 = new RuntimeConfig(tmp2)
const config2 = await cfg2.loadConfig()
assert(config2.provider === 'deepseek', '读 provider 文件')
assert(config2.model === 'deepseek-v4-pro', '读 model 文件')
assert(config2.apiKey === 'dummy-deepseek-key', '读 key 文件')
assert(config2.searchEnabled === true, '读 search 文件')
assert(cfg2.getThinkingEnabled() === true, '读 thinking 文件')
assert(cfg2.getThinkingArgs(config2, false).enable_thinking === false, 'thinking 关闭时 deepseek 显式禁用')
assert(cfg2.getThinkingArgs({ ...config2, model: 'glm-5' }, true).thinking.type === 'enabled', 'thinking 开启时 GLM 使用 thinking 参数')

// 验证 baseURL 从 PROVIDERS 自动补全
assert(config2.baseURL === 'https://api.deepseek.com', 'baseURL 从 PROVIDERS 自动补全')
cleanupTempDir(tmp2)

// 测试 2.1：非法 provider 回退默认值，避免动态拼 key 文件名
const tmpInvalidProvider = createTempDir()
fs.writeFileSync(path.join(tmpInvalidProvider, 'ai-provider.txt'), '../evil')
fs.writeFileSync(path.join(tmpInvalidProvider, 'ai-openai-key.txt'), 'dummy-default-key')
const cfgInvalid = new RuntimeConfig(tmpInvalidProvider)
const invalidProviderConfig = await cfgInvalid.loadConfig()
assert(invalidProviderConfig.provider === 'opencode', '非法 provider 回退默认值')
assert(invalidProviderConfig.apiKey === 'dummy-default-key', '非法 provider 读取默认 key 文件')
cleanupTempDir(tmpInvalidProvider)

// 测试 3：setThinkingEnabled
const tmp3 = createTempDir()
const cfg3 = new RuntimeConfig(tmp3)
assert(cfg3.getThinkingEnabled() === false, '初始 thinking = false')
cfg3.setThinkingEnabled(true)
assert(cfg3.getThinkingEnabled() === true, 'setThinkingEnabled 生效')
cleanupTempDir(tmp3)

// 测试 4：resetCache
const tmp4 = createTempDir()
const cfg4 = new RuntimeConfig(tmp4)
await cfg4.loadConfig()
const before = cfg4.getProvider()
cfg4.resetCache()
const after = cfg4.getProvider()
assert(after === 'opencode', 'resetCache 后 getProvider 能工作')
cleanupTempDir(tmp4)

// =========================================================================
// api.js 行为测试
// =========================================================================
group('api.js')
const ApiClient = require(path.join(CORE, 'api'))
const tmpApi = createTempDir()
fs.writeFileSync(path.join(tmpApi, 'ai-provider.txt'), 'opencode', 'utf-8')
fs.writeFileSync(path.join(tmpApi, 'ai-model.txt'), 'glm-5', 'utf-8')
fs.writeFileSync(path.join(tmpApi, 'ai-openai-key.txt'), 'dummy-api-key', 'utf-8')
fs.writeFileSync(path.join(tmpApi, 'ai-enable-search.txt'), 'on', 'utf-8')
fs.writeFileSync(path.join(tmpApi, 'ai-enable-thinking.txt'), 'on', 'utf-8')
const apiConfig = new RuntimeConfig(tmpApi)
const apiClient = new ApiClient(apiConfig)
let capturedBody = null
apiClient._request = async (_baseURL, _apiKey, body) => {
  capturedBody = body
  return { text: 'ok' }
}
const apiResult = await apiClient.chat([{ role: 'user', content: '最新消息' }], {
  search: true,
  thinking: true,
  maxTokens: 321,
  temperature: 1.7,
})
assert(apiResult.text === 'ok', 'ApiClient 可使用 mock 请求')
assert(capturedBody.max_tokens === 321, 'ApiClient 写入 max_tokens')
assert(capturedBody.temperature === 1.7, 'ApiClient 写入 temperature')
assert(capturedBody.enable_search === true, 'ApiClient 写入 enable_search')
assert(capturedBody.search_options.forced_search === true, 'ApiClient 写入 search_options')
assert(capturedBody.enable_thinking !== undefined || capturedBody.thinking !== undefined, 'ApiClient 写入 thinking 参数')
cleanupTempDir(tmpApi)

// =========================================================================
// agent-memory.js / quick-commands.js 行为测试
// =========================================================================
group('agent-memory.js / quick-commands.js')
const agentMemory = require(path.join(CORE, 'agent-memory'))
const quickCommands = require(path.join(CORE, 'quick-commands'))
const tmpAgentMemory = createTempDir()
const remembered = await agentMemory.remember(tmpAgentMemory, { userId: 'u1', channelKey: 'desktop', text: '用户喜欢喝乌龙茶', tags: ['preference'] })
assert(remembered.id.startsWith('mem_'), 'Agent memory 生成 mem_ id')
const searchedMemory = await agentMemory.searchMemory(tmpAgentMemory, { userId: 'u1', query: '乌龙茶' })
assert(searchedMemory.length === 1 && searchedMemory[0].text.includes('乌龙茶'), 'Agent memory 支持搜索')
const listedMemory = await agentMemory.listMemory(tmpAgentMemory, { userId: 'u1' })
assert(listedMemory.length === 1, 'Agent memory 支持列表')
const formattedMemory = agentMemory.formatMemoryItems(listedMemory)
assert(formattedMemory.includes(remembered.id), 'Agent memory 格式化包含 id')
const removedMemory = await agentMemory.forgetMemory(tmpAgentMemory, { userId: 'u1', memoryId: remembered.id })
assert(removedMemory === 1, 'Agent memory 支持删除')
assert(quickCommands.resolveQuickCommand('东雪莲联网查看').type === 'searchStatus', '快捷命令识别联网查看')
assert(quickCommands.resolveQuickCommand('AI状态').type === 'aiStatus', '快捷命令识别 AI状态')
assert(quickCommands.resolveQuickCommand('莲莲帮我选 红茶 还是 绿茶').type === 'pickChoice', '快捷命令识别帮我选')
cleanupTempDir(tmpAgentMemory)

// =========================================================================
// conversation.js 行为测试
// =========================================================================
group('conversation.js')
const Conversation = require(path.join(CORE, 'conversation'))

const tmpConv = createTempDir()
const conv = new Conversation(tmpConv)

// 测试 1：空历史
const empty = await conv.getHistory('user1')
assert(Array.isArray(empty) && empty.length === 0, '新用户历史为 []')

// 测试 2：追加消息
await conv.append('user1', { role: 'user', content: '你好' })
await conv.append('user1', { role: 'assistant', content: '你好呀' })
const hist1 = await conv.getHistory('user1')
assert(hist1.length === 2, '追加 2 条后历史长度为 2')
assert(hist1[0].role === 'user', '第 1 条 role = user')
assert(hist1[1].role === 'assistant', '第 2 条 role = assistant')

// 测试 3：不同用户隔离
await conv.append('user2', { role: 'user', content: '测试' })
const hist2 = await conv.getHistory('user2')
assert(hist2.length === 1, 'user2 只有 1 条消息')
const hist1Again = await conv.getHistory('user1')
assert(hist1Again.length === 2, 'user1 仍然 2 条，不受影响')

// 测试 4：清空
await conv.clear('user1')
const cleared = await conv.getHistory('user1')
assert(cleared.length === 0, 'clear 后历史为空')

// 测试 5：缓存速度
await conv.clearCache()
const afterCache = await conv.getHistory('user3')
assert(afterCache.length === 0, 'clearCache 后新用户正常')

cleanupTempDir(tmpConv)

// =========================================================================
// persona.js 行为测试
// =========================================================================
group('persona.js')
const PersonaManager = require(path.join(CORE, 'persona'))

const tmpPersona = createTempDir()

// 创建测试人格文件结构
const skillsDir = path.join(tmpPersona, 'ai-skills')
fs.mkdirSync(path.join(skillsDir, 'core'), { recursive: true })
fs.mkdirSync(path.join(skillsDir, 'personas'), { recursive: true })
fs.writeFileSync(path.join(skillsDir, 'core', 'default.md'), '你是一个可爱的桌面宠物。')
fs.writeFileSync(path.join(skillsDir, 'personas', '长离.md'), '你是长离，温柔的大姐姐。')
fs.writeFileSync(path.join(skillsDir, 'personas', '椿.md'), '你是椿，活泼的少女。')

const pm = new PersonaManager(tmpPersona)

const plist2 = await pm.getPersonaList()
assert(plist2.length === 3, `扫描到 ${plist2.length} 个人格(default+2自定义)`)
assert(plist2[0].name === 'default', '第一项是 default')
assert(plist2.some(p => p.name === '长离'), '包含 长离')
assert(plist2.some(p => p.name === '椿'), '包含 椿')

const content = await pm.getPersonaFull('长离')
assert(content.includes('温柔的大姐姐'), '长离 人格内容加载正确')

const current = await pm.getCurrent()
assert(current === 'default', '默认人格 = default')
await pm.setCurrent('长离')
const switched = await pm.getCurrent()
assert(switched === '长离', 'setCurrent 生效')

cleanupTempDir(tmpPersona)

// =========================================================================
// persona.js — 新版架构测试（2026-05-09）
// =========================================================================
group('persona.js 人格架构')
const tmpPA = createTempDir()
const skillsDirPA = path.join(tmpPA, 'ai-skills')
fs.mkdirSync(path.join(skillsDirPA, 'core'), { recursive: true })
fs.mkdirSync(path.join(skillsDirPA, 'modes'), { recursive: true })
fs.mkdirSync(path.join(skillsDirPA, 'personas'), { recursive: true })
fs.mkdirSync(path.join(skillsDirPA, 'lore'), { recursive: true })

const pm2 = new PersonaManager(tmpPA)
const coreFile = path.join(skillsDirPA, 'core', 'SKILL.persona-core.md')
fs.writeFileSync(coreFile, '核心安全规则：禁止承认AI、禁止政治话题。')

const modeFile = path.join(skillsDirPA, 'modes', 'SKILL.persona-friendly.md')
fs.writeFileSync(modeFile, '你是友善的莲莲，用温柔的语气说话。')

const personaFile = path.join(skillsDirPA, 'personas', 'SKILL.椿.md')
fs.writeFileSync(personaFile, '你是椿，黑海岸的执花，对用户有极致的执念。')

const loreFile = path.join(skillsDirPA, 'lore', 'SKILL.wuwa-lore.md')
fs.writeFileSync(loreFile, '鸣潮世界观设定：索拉里斯、黑海岸、共鸣者...')

// 测试1: getCore() 返回核心内容
const core = await pm2.getContent('persona-core', 'core') || ''
assert(core.includes('核心安全规则'), 'getCore 返回核心内容')

// 测试2: getPersonaList() 不包含 core 和 mode
const plist = await pm2.getPersonaList()
assert(plist.length === 2, `persona列表只有2个(default+椿)，实际: ${plist.length}`)
assert(plist[0].name === 'default', '第一项是 default')
assert(!plist.some(p => p.name === 'persona-core'), '不包含 core')
assert(!plist.some(p => p.name === 'persona-friendly'), '不包含 friendly')
assert(plist.some(p => p.name === '椿'), '包含 椿')

// 测试3: getContent 能按类型读取
const coreC = await pm2.getContent('persona-core', 'core') || ''
assert(coreC.includes('禁止承认AI'), 'core内容按类型读取')
const modeC = await pm2.getContent('persona-friendly', 'mode') || ''
assert(modeC.includes('友善'), 'mode内容按类型读取')

// 测试4: getLore 读取lore名称
const loreA = pm2.getLoreByName('wuwa-lore') || ''
assert(loreA.includes('鸣潮'), 'getLoreByName 正确')

cleanupTempDir(tmpPA)

// =========================================================================
// chat.js 行为测试
// =========================================================================
group('chat.js')
const ChatEngine = require(path.join(CORE, 'chat'))
const tmpChat = createTempDir()
const chat = new ChatEngine(tmpChat)
fs.mkdirSync(path.join(tmpChat, 'memory'), { recursive: true })
fs.writeFileSync(path.join(tmpChat, 'memory', 'u1.json'), JSON.stringify({ items: [{ text: '本地记忆' }] }), 'utf-8')
const memoryText = await chat._getMemory('u1')
assert(memoryText.includes('本地记忆'), 'ChatEngine 从实例 dataDir 读取记忆')
await chat.clearMemory('u1')
assert(!fs.existsSync(path.join(tmpChat, 'memory', 'u1.json')), 'ChatEngine 从实例 dataDir 清理记忆')
cleanupTempDir(tmpChat)

const tmpChatMemory = createTempDir()
fs.writeFileSync(path.join(tmpChatMemory, 'ai-openai-key.txt'), 'dummy-chat-key', 'utf-8')
const memoryChat = new ChatEngine(tmpChatMemory)
const rememberResult = await memoryChat.chat('u1', '主人', '莲莲记住 我喜欢乌龙茶', { disableSave: true })
assert(rememberResult.text.startsWith('已记住：mem_'), 'ChatEngine 支持莲莲记住命令')
const searchMemoryResult = await memoryChat.chat('u1', '主人', '莲莲回忆 乌龙茶', { disableSave: true })
assert(searchMemoryResult.text.includes('乌龙茶'), 'ChatEngine 支持莲莲回忆命令')
const listMemoryResult = await memoryChat.chat('u1', '主人', '莲莲记忆列表', { disableSave: true })
assert(listMemoryResult.text.includes('mem_'), 'ChatEngine 支持莲莲记忆列表命令')
const idMatch = listMemoryResult.text.match(/mem_[a-zA-Z0-9_-]+/)
const forgetMemoryResult = await memoryChat.chat('u1', '主人', `莲莲忘记 ${idMatch[0]}`, { disableSave: true })
assert(forgetMemoryResult.text.includes('已删除'), 'ChatEngine 支持莲莲忘记命令')
const statusResult = await memoryChat.chat('u1', '主人', 'AI状态', { disableSave: true })
assert(statusResult.text.includes('主模型'), 'ChatEngine 支持 AI状态命令')
const pickResult = await memoryChat.chat('u1', '主人', '莲莲帮我选 红茶 还是 绿茶', { disableSave: true })
assert(/红茶|绿茶/.test(pickResult.text), 'ChatEngine 支持帮我选命令')
cleanupTempDir(tmpChatMemory)

const tmpChatPrompt = createTempDir()
fs.mkdirSync(path.join(tmpChatPrompt, 'ai-skills', 'core'), { recursive: true })
fs.mkdirSync(path.join(tmpChatPrompt, 'ai-skills', 'personas'), { recursive: true })
fs.mkdirSync(path.join(tmpChatPrompt, 'ai-skills', 'lore'), { recursive: true })
fs.mkdirSync(path.join(tmpChatPrompt, 'memory'), { recursive: true })
fs.writeFileSync(path.join(tmpChatPrompt, 'ai-openai-key.txt'), 'dummy-chat-key', 'utf-8')
fs.writeFileSync(path.join(tmpChatPrompt, 'ai-enable-search.txt'), 'on', 'utf-8')
fs.writeFileSync(path.join(tmpChatPrompt, 'ai-skills', 'core', 'SKILL.core.md'), '核心规则', 'utf-8')
fs.writeFileSync(path.join(tmpChatPrompt, 'ai-skills', 'personas', 'SKILL.测试人格.md'), '---\nschema: 1\nname: 测试人格\nlore: test-lore\nnsfw: reply\nstyle_fingerprint: 句子短\n---\n\n人格正文', 'utf-8')
fs.writeFileSync(path.join(tmpChatPrompt, 'ai-skills', 'lore', 'SKILL.test-lore.md'), '世界观正文', 'utf-8')
fs.writeFileSync(path.join(tmpChatPrompt, 'memory', 'u1.json'), JSON.stringify({ items: [{ text: '喜欢喝茶' }] }), 'utf-8')
const promptChat = new ChatEngine(tmpChatPrompt)
let capturedMessages = null
promptChat.api.chat = async (messages) => {
  capturedMessages = messages
  return { text: '<think>不该出现</think> 好的' }
}
const promptResult = await promptChat.chat('u1', '主人', 'test-lore 相关问题', {
  personaName: '测试人格',
  memory: true,
  disableSave: true,
})
assert(promptResult.text === '好的', 'ChatEngine 清理 thinking 输出')
assert(capturedMessages.some(m => m.content.includes('人格正文')), 'ChatEngine 注入人格运行计划正文')
assert(capturedMessages.some(m => m.content.includes('句子短')), 'ChatEngine 注入风格指纹')
assert(capturedMessages.some(m => m.content.includes('记住的信息') && m.content.includes('喜欢喝茶')), 'ChatEngine 注入记忆消息')
assert(capturedMessages.some(m => m.content.includes('联网搜索规则')), 'ChatEngine 注入搜索规则')
assert(capturedMessages.some(m => m.content.includes('世界观正文')), 'ChatEngine 注入世界观')
assert(capturedMessages.some(m => m.content.includes('适度宽松')), 'ChatEngine 注入 nsfw 规则')
cleanupTempDir(tmpChatPrompt)

// =========================================================================
// bot-bridge 行为测试
// =========================================================================
group('bot-bridge.js')
const botBridge = require(path.join(ROOT, 'src/plugins/bot-bridge'))
const originalSend = botBridge.send
let sent = null
botBridge.send = async (type, payload) => {
  sent = { type, payload }
  return { success: true, payload: {} }
}

await botBridge.switchModel({ provider: 'glm', model: 'glm-4.6v-flash' })
assert(sent.type === 'command', 'switchModel 发送 command')
assert(sent.payload.action === 'switch_model', 'switchModel action 正确')
assert(sent.payload.provider === 'glm', 'switchModel provider 正确')
assert(sent.payload.model === 'glm-4.6v-flash', 'switchModel model 正确')

await botBridge.sendGroupMessage({ groupId: '123', text: 'hello' })
assert(sent.payload.groupId === '123', 'sendGroupMessage groupId 正确')
assert(sent.payload.text === 'hello', 'sendGroupMessage text 正确')

await botBridge.manageWhitelist({ action: 'list', groupId: '456' })
assert(sent.payload.action === 'manage_whitelist', 'manageWhitelist command 正确')
assert(sent.payload.whitelistAction === 'list', 'manageWhitelist action 正确')
assert(sent.payload.groupId === '456', 'manageWhitelist groupId 正确')

await botBridge.getAgentStatus()
assert(sent.type === 'query' && sent.payload.type === 'agent_status', 'getAgentStatus 查询 agent_status')
await botBridge.getTools({ channel: 'pet' })
assert(sent.type === 'query' && sent.payload.type === 'tools', 'getTools 查询 tools')
await botBridge.runTool({ name: 'get_current_time' })
assert(sent.type === 'command' && sent.payload.action === 'run_tool', 'runTool 发送 run_tool')
await botBridge.getVoiceStatus()
assert(sent.type === 'query' && sent.payload.type === 'voice', 'getVoiceStatus 查询 voice')
await botBridge.getRemoteConfig('ai')
assert(sent.type === 'query' && sent.payload.type === 'config' && sent.payload.scope === 'ai', 'getRemoteConfig 查询 config')
await botBridge.setRemoteConfig({ scope: 'ai', patch: { searchEnabled: true } })
assert(sent.type === 'command' && sent.payload.action === 'set_config', 'setRemoteConfig 发送 set_config')

botBridge.send = originalSend
botBridge.ws = { close() {} }
botBridge.reconnectTimer = setTimeout(() => {}, 10000)
botBridge.disconnect()
assert(botBridge._manualDisconnect === true, 'disconnect 标记手动断开')
assert(botBridge.ws === null, 'disconnect 清理 socket')
assert(botBridge.reconnectTimer === null, 'disconnect 清理重连计时器')

// =========================================================================
// agent/engine-adapter.js 行为测试
// =========================================================================
group('agent/engine-adapter.js')
const agentAdapter = require(path.join(ROOT, 'src/plugins/agent/engine-adapter'))
const originalAgentDir = process.env.DESKPET_BOT_AGENT_DIR
const tmpMissingAgent = createTempDir()
process.env.DESKPET_BOT_AGENT_DIR = path.join(tmpMissingAgent, 'missing-agent')
agentAdapter.resetAdapterCache()
const unavailable = agentAdapter.getAgentAvailability()
assert(unavailable.available === true, 'Agent 缺少 Bot 模块时仍可使用本地 registry')
assert(unavailable.botAvailable === false, 'Agent 标记 Bot 工具目录不可用')
const unavailableTools = agentAdapter.getToolDefinitions('pet')
assert(Array.isArray(unavailableTools) && unavailableTools.some(t => t.function.name === 'get_current_time'), '本地 Agent 工具列表可用')
const unavailableRun = await agentAdapter.runAgent({
  userMessage: '查一下时间',
  apiClient: { chat: async (_messages, options) => {
    assert(options.tools.some(t => t.function.name === 'get_current_time'), 'Agent 调用模型时提供工具')
    return { text: '本地 Agent 正常' }
  } },
})
assert(unavailableRun.reply === '本地 Agent 正常', '无 Bot 时 Agent 仍返回模型结果')
if (originalAgentDir === undefined) delete process.env.DESKPET_BOT_AGENT_DIR
else process.env.DESKPET_BOT_AGENT_DIR = originalAgentDir
agentAdapter.resetAdapterCache()
cleanupTempDir(tmpMissingAgent)

// =========================================================================
// 结果
// =========================================================================
console.log(`\n${'='.repeat(40)}`)
if (failed === 0) {
  console.log(`全部通过: ${passed}/${passed} ✅`)
} else {
  console.log(`通过: ${passed}, 失败: ${failed} ⚠️`)
  process.exit(1)
}
}

main().catch(e => {
  console.error('测试崩溃:', e.message)
  process.exit(1)
})
