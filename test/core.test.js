/**
 * 桌宠核心模块测试
 * TDD: 先写测试（RED），再实现（GREEN），最后重构（REFACTOR）
 * 不依赖 Electron，纯 Node.js 运行：node test/core.test.js
 */
const path = require('path')
const fs = require('fs')

const ROOT = path.resolve(__dirname, '..')
const CORE = path.join(ROOT, 'src/core')

let passed = 0
let failed = 0

function assert(cond, msg) {
  if (cond) { passed++ } else { failed++; console.error('  ❌', msg) }
}

function group(name, fn) {
  const count = { pass: 0, fail: 0 }
  console.log(`\n=== ${name} ===`)
  fn(assert)
  // After each group, report
}

// =========================================================================
// core/constants.js — 所有测试应先失败（模块不存在），实现后通过
// =========================================================================
group('core/constants.js - 基础常量', (assert) => {
  // 第1批测试：模块可加载
  let constants
  try {
    constants = require(path.join(CORE, 'constants'))
    assert(true, '模块可加载')
  } catch (e) {
    assert(false, `模块可加载: ${e.message}`)
    return // 无法继续
  }

  // 第2批测试：供应商配置
  assert(constants.PROVIDERS && typeof constants.PROVIDERS === 'object', 'PROVIDERS 是对象')
  assert(constants.PROVIDERS.opencode !== undefined, '包含 opencode 供应商')
  assert(constants.PROVIDERS.deepseek !== undefined, '包含 deepseek 供应商')
  assert(constants.PROVIDERS.dashscope !== undefined, '包含 dashscope 供应商')
  assert(constants.PROVIDERS.glm !== undefined, '包含 glm 供应商')

  const opencode = constants.PROVIDERS.opencode
  assert(typeof opencode.baseURL === 'string' && opencode.baseURL.startsWith('http'), 'opencode 有 baseURL')
  assert(Array.isArray(opencode.models) && opencode.models.length > 0, 'opencode 有模型列表')
  assert(opencode.models.every(m => m.id && m.name), '每个模型有 id 和 name')

  // 第3批测试：默认配置
  assert(constants.DEFAULT_PROVIDER !== undefined, 'DEFAULT_PROVIDER 已定义')
  assert(constants.DEFAULT_MODEL !== undefined, 'DEFAULT_MODEL 已定义')
  assert(constants.DEFAULT_REPLY_LENGTH !== undefined, 'DEFAULT_REPLY_LENGTH 已定义')

  // 第4批测试：超时和限制
  assert(typeof constants.REQUEST_TIMEOUT === 'number' && constants.REQUEST_TIMEOUT > 0, 'REQUEST_TIMEOUT 是正数')
  assert(typeof constants.MAX_CONTEXT_TURNS === 'number' && constants.MAX_CONTEXT_TURNS > 0, 'MAX_CONTEXT_TURNS 是正数')
  assert(typeof constants.MAX_MEMORY_ITEMS === 'number' && constants.MAX_MEMORY_ITEMS > 0, 'MAX_MEMORY_ITEMS 是正数')
  assert(typeof constants.MAX_REPLY_LENGTH_SHORT === 'number', 'MAX_REPLY_LENGTH_SHORT 已定义')
  assert(typeof constants.MAX_REPLY_LENGTH_MEDIUM === 'number', 'MAX_REPLY_LENGTH_MEDIUM 已定义')
  assert(typeof constants.MAX_REPLY_LENGTH_LONG === 'number', 'MAX_REPLY_LENGTH_LONG 已定义')

  // 第5批测试：路径
  assert(typeof constants.DATA_DIR === 'string', 'DATA_DIR 是字符串')
  assert(constants.KEY_FILES && typeof constants.KEY_FILES === 'object', 'KEY_FILES 已定义')

  // 第6批测试：默认值语义
  assert(constants.MAX_REPLY_LENGTH_SHORT < constants.MAX_REPLY_LENGTH_MEDIUM, 'short < medium')
  assert(constants.MAX_REPLY_LENGTH_MEDIUM < constants.MAX_REPLY_LENGTH_LONG, 'medium < long')
})

// =========================================================================
// core/runtime-config.js — 运行时配置
// =========================================================================
group('core/runtime-config.js - 运行时配置', (assert) => {
  let RuntimeConfig
  try {
    RuntimeConfig = require(path.join(CORE, 'runtime-config'))
    assert(true, '模块可加载')
  } catch (e) {
    assert(false, `模块可加载: ${e.message}`)
    return
  }

  // 测试工厂函数或类
  assert(typeof RuntimeConfig === 'function' || typeof RuntimeConfig.create === 'function', '导出一个工厂/类')

  // 创建实例（使用临时目录避免污染真实 data）
  const tmpDir = path.join(ROOT, 'tmp_test_data')
  if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true })

  const config = typeof RuntimeConfig === 'function' ? new RuntimeConfig(tmpDir) : RuntimeConfig.create(tmpDir)

  assert(typeof config.loadConfig === 'function', '有 loadConfig 方法')
  assert(typeof config.getProvider === 'function' || typeof config.get === 'function', '有读取方法')
})

// =========================================================================
// core/api.js — API 调用层
// =========================================================================
group('core/api.js - API 调用', (assert) => {
  let ApiClient
  try {
    ApiClient = require(path.join(CORE, 'api'))
    assert(true, '模块可加载')
  } catch (e) {
    assert(false, `模块可加载: ${e.message}`)
    return
  }

  assert(typeof ApiClient === 'function' || typeof ApiClient.create === 'function', '导出一个工厂/类')
})

// =========================================================================
// core/conversation.js — 对话历史
// =========================================================================
group('core/conversation.js - 对话历史', (assert) => {
  let Conversation
  try {
    Conversation = require(path.join(CORE, 'conversation'))
    assert(true, '模块可加载')
  } catch (e) {
    assert(false, `模块可加载: ${e.message}`)
    return
  }

  assert(typeof Conversation === 'function' || typeof Conversation.create === 'function', '导出一个工厂/类')
})

// =========================================================================
// core/persona.js — 人格系统
// =========================================================================
group('core/persona.js - 人格系统', (assert) => {
  let PersonaManager
  try {
    PersonaManager = require(path.join(CORE, 'persona'))
    assert(true, '模块可加载')
  } catch (e) {
    assert(false, `模块可加载: ${e.message}`)
    return
  }

  assert(typeof PersonaManager === 'function' || typeof PersonaManager.create === 'function', '导出一个工厂/类')
})

// =========================================================================
// core/chat.js — 聊天引擎（主编排层）
// =========================================================================
group('core/chat.js - 聊天引擎', (assert) => {
  let ChatEngine
  try {
    ChatEngine = require(path.join(CORE, 'chat'))
    assert(true, '模块可加载')
  } catch (e) {
    assert(false, `模块可加载: ${e.message}`)
    return
  }

  assert(typeof ChatEngine === 'function' || typeof ChatEngine.create === 'function', '导出一个工厂/类')
})

// =========================================================================
// 结果
// =========================================================================
console.log(`\n${'='.repeat(40)}`)
if (failed === 0) {
  console.log(`全部通过: ${passed}/${passed} ✅`)
} else {
  console.log(`通过: ${passed}, 失败: ${failed} ⚠️`)
}
process.exit(failed > 0 ? 1 : 0)
