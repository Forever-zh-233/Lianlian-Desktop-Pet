/**
 * 无头测试：验证核心模块（不依赖 Electron）
 */
const path = require('path')
const fs = require('fs')
const cp = require('child_process')

async function main() {
  let passed = 0, failed = 0

  function assert(cond, msg) {
    if (cond) { passed++; process.stdout.write('  ✅ ') }
    else { failed++; process.stdout.write('  ❌ ') }
    console.log(msg)
  }

  function group(name) { console.log(`\n=== ${name} ===`) }

  // ===== 测试 1: 配置文件 =====
  group('配置文件')
  const cfg = JSON.parse(fs.readFileSync('config/default.json', 'utf-8'))
  assert(cfg.window.width === 140, '默认窗口宽 140')
  assert(cfg.window.height === 160, '默认窗口高 160')
  assert(cfg.ai.provider === 'opencode', 'AI 供应商')
  assert(cfg.ai.contextEnabled === true, '上下文默认开')
  assert(cfg.ai.memoryEnabled === false, '记忆默认关')
  assert(cfg.bot.host === '127.0.0.1', 'Bot 地址默认值')
  assert(cfg.bot.port === 9600, 'Bot 端口默认值')
  assert(cfg.tts.enabled === false, 'TTS 默认关')

  const pluginsCfg = JSON.parse(fs.readFileSync('config/plugins.json', 'utf-8'))
  assert(Object.keys(pluginsCfg).length >= 5, '至少 5 个插件配置项')

  // ===== 测试 2: Plugin Loader =====
  group('Plugin Loader')
  const PluginLoader = require('./src/plugins/loader')
  const loader = new PluginLoader(path.join(__dirname, 'src/plugins'))
  assert(typeof loader.discover === 'function', '有 discover 方法')
  assert(typeof loader.loadAll === 'function', '有 loadAll 方法')
  assert(typeof loader.setEnabled === 'function', '有 setEnabled 方法')

  // ===== 测试 3: 插件发现 =====
  group('插件发现')
  await loader.loadStates(path.join(__dirname, 'config/plugins.json'))
  await loader.discover()
  const all = loader.getAllPluginInfo()
  assert(all.length >= 6, `发现 ${all.length} 个插件`)
  const names = all.map(p => p.name).sort()
  assert(names.includes('agent'), '包含 agent')
  assert(names.includes('bot-bridge'), '包含 bot-bridge')
  assert(names.includes('screen-monitor'), '包含 screen-monitor')
  assert(names.includes('stt'), '包含 stt')
  assert(names.includes('tts'), '包含 tts')
  assert(names.includes('voice-clone'), '包含 voice-clone')

  // ===== 测试 4: 插件信息 =====
  group('插件信息')
  const ttsInfo = loader.getPluginInfo('tts')
  assert(ttsInfo.name === 'tts', 'name 正确')
  assert(ttsInfo.version === '1.0.0', 'version 正确')
  assert(ttsInfo.description.length > 0, '有描述')
  assert(typeof ttsInfo.enabled === 'boolean', 'enabled 是 boolean')

  // ===== 测试 5: 各插件语法加载 =====
  group('各插件加载')
  const pluginsDir = path.join(__dirname, 'src/plugins')
  for (const name of ['agent/index', 'tts/index', 'tts/providers/edge-tts', 'bot-bridge/index', 'screen-monitor/index', 'stt/index', 'voice-clone/index']) {
    const p = path.join(pluginsDir, name)
    try {
      require(p)
      assert(true, `${name} 加载正常`)
    } catch (e) {
      assert(false, `${name} 加载失败: ${e.message}`)
    }
  }

  // ===== 测试 6: Bot 探测模块 =====
  group('Bot 探测')
  const botDiscovery = require('./src/core/bot-discovery')
  assert(typeof botDiscovery.detectBotProject === 'function', '有 detectBotProject 方法')
  assert(typeof botDiscovery.getBotDataDir === 'function', '有 getBotDataDir 方法')
  assert(typeof botDiscovery.getBotAgentDir === 'function', '有 getBotAgentDir 方法')
  const capabilityMatrix = require('./src/core/capability-matrix')
  assert(typeof capabilityMatrix.buildCapabilityMatrix === 'function', '有 buildCapabilityMatrix 方法')
  const botImport = require('./src/core/bot-import')
  assert(typeof botImport.createBotImportPreview === 'function', '有 createBotImportPreview 方法')
  assert(typeof botImport.importBotData === 'function', '有 importBotData 方法')
  const personaSchema = require('./src/core/persona-schema')
  assert(typeof personaSchema.parsePersonaDocument === 'function', '有 parsePersonaDocument 方法')
  const runtimePlan = require('./src/core/persona-runtime-plan')
  assert(typeof runtimePlan.compilePersonaRuntimePlan === 'function', '有 compilePersonaRuntimePlan 方法')
  const promptBuilder = require('./src/core/chat-prompt-builder')
  assert(typeof promptBuilder.createMemoryMessage === 'function', '有 createMemoryMessage 方法')
  assert(typeof promptBuilder.createVisualContextMessage === 'function', '有 createVisualContextMessage 方法')
  const replySafety = require('./src/core/reply-safety')
  assert(typeof replySafety.sanitizeReplyText === 'function', '有 sanitizeReplyText 方法')
  const agentMemory = require('./src/core/agent-memory')
  assert(typeof agentMemory.remember === 'function', '有 agent-memory remember 方法')
  const imageHistory = require('./src/core/image-history')
  assert(typeof imageHistory.saveImageDataUrl === 'function', '有 image-history saveImageDataUrl 方法')
  const petAssets = require('./src/core/pet-assets')
  assert(typeof petAssets.resolvePetAssetPack === 'function', '有 pet-assets resolvePetAssetPack 方法')
  const quickCommands = require('./src/core/quick-commands')
  assert(typeof quickCommands.resolveQuickCommand === 'function', '有 resolveQuickCommand 方法')

  // ===== 测试 7: 关键文件语法检查 =====
  group('关键文件语法')
  const keyFiles = ['src/app.js', 'src/plugins/loader.js', 'src/core/frontmatter.js', 'src/core/persona-schema.js', 'src/core/persona-runtime-plan.js', 'src/core/chat-prompt-builder.js', 'src/core/reply-safety.js', 'src/core/agent-memory.js', 'src/core/image-history.js', 'src/core/pet-assets.js', 'src/core/quick-commands.js', 'src/core/bot-discovery.js', 'src/core/capability-matrix.js', 'src/core/bot-import.js', 'main.js', 'preload.js']
  for (const f of keyFiles) {
    const fullPath = path.join(__dirname, f)
    try {
      cp.execSync(`node --check "${fullPath}"`, { stdio: 'pipe', encoding: 'utf-8' })
      assert(true, `${f} 语法通过`)
    } catch (e) {
      const stderr = e.stderr || ''
      const lines = stderr.toString().trim().split('\n')
      assert(false, `${f} 语法错误: ${lines[lines.length - 1]}`)
    }
  }

  // ===== 结果 =====
  console.log(`\n${'='.repeat(40)}`)
  console.log(`  结果: ${passed}/${passed + failed} 通过${failed > 0 ? ` ⚠️ ${failed} 失败` : ' ✅'}`)
  process.exit(failed > 0 ? 1 : 0)
}

main().catch(e => {
  console.error('测试崩溃:', e.message)
  process.exit(1)
})
