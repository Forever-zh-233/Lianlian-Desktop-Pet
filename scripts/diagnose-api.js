/**
 * API 诊断工具 — 在真实环境中测试 ChatEngine 的完整调用链
 * 运行方式：node scripts/diagnose-api.js
 * 会读取 ~/.lianlian-pet/data/ 下的配置，尝试调 API 并打印诊断信息
 */
const path = require('path')
const fs = require('fs')

const homeDir = process.env.DESKPET_DATA_DIR || path.join(require('os').homedir(), '.lianlian-pet', 'data')

console.log('=== 莲莲桌宠 API 诊断 ===')
console.log('Data dir:', homeDir)
console.log('')

// 1. 检查 data 目录
console.log('[1] Data 目录状态:')
if (!fs.existsSync(homeDir)) {
  console.log('  ❌ data 目录不存在')
  process.exit(1)
} else {
  console.log('  ✅ data 目录存在')
  const files = fs.readdirSync(homeDir)
  console.log(`  文件数: ${files.length}`)
  files.filter(f => f.includes('key') || f.includes('provider') || f.includes('model')).forEach(f => {
    const size = fs.statSync(path.join(homeDir, f)).size
    console.log(`  - ${f} (${size} bytes)`)
  })
}

// 2. 读取配置
console.log('')
console.log('[2] 运行时配置:')
const providerFile = path.join(homeDir, 'ai-provider.txt')
const modelFile = path.join(homeDir, 'ai-model.txt')

let provider = 'opencode'
let model = 'deepseek-v4-flash'
try { provider = fs.readFileSync(providerFile, 'utf-8').trim() } catch { console.log('  ⚠️ ai-provider.txt 不存在，使用默认值') }
try { model = fs.readFileSync(modelFile, 'utf-8').trim() } catch { console.log('  ⚠️ ai-model.txt 不存在，使用默认值') }
console.log(`  供应商: ${provider}`)
console.log(`  模型: ${model}`)

// 3. 检查 API Key
console.log('')
console.log('[3] API Key:')
const keyNames = {
  opencode: 'ai-openai-key.txt',
  deepseek: 'ai-deepseek-key.txt',
  dashscope: 'ai-dashscope-key.txt',
  glm: 'ai-glm-key.txt',
}
const keyFile = path.join(homeDir, keyNames[provider] || `ai-${provider}-key.txt`)
console.log(`  查找 Key 文件: ${keyFile}`)

let apiKey = ''
try {
  apiKey = fs.readFileSync(keyFile, 'utf-8').trim()
  if (apiKey) {
    console.log(`  ✅ Key 已配置 (${apiKey.slice(0, 5)}...${apiKey.slice(-4)})`)
  } else {
    console.log('  ❌ Key 文件为空')
  }
} catch (e) {
  console.log(`  ❌ Key 文件不存在: ${e.message}`)
}

if (!apiKey) {
  console.log('')
  console.log('[结论] API Key 未配置或未找到，请先在控制面板中配置')
  process.exit(1)
}

// 4. 检查 BASE_URL
console.log('')
console.log('[4] API 地址:')
const PROVIDERS = {
  opencode: { name: 'OpenCode Go', baseURL: 'https://opencode.ai/zen/go/v1' },
  deepseek: { name: 'DeepSeek 官方', baseURL: 'https://api.deepseek.com' },
  dashscope: { name: '阿里云', baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  glm: { name: '智谱GLM', baseURL: 'https://open.bigmodel.cn/api/paas/v4' },
}

const baseURLFile = path.join(homeDir, 'ai-base-url.txt')
let baseURL = ''
try { baseURL = fs.readFileSync(baseURLFile, 'utf-8').trim() } catch {}
if (!baseURL) {
  const p = PROVIDERS[provider]
  if (p) baseURL = p.baseURL
}
console.log(`  baseURL: ${baseURL || '❌ 未配置'}`)

// 5. 测试 API 调用
console.log('')
console.log('[5] API 调用测试:')
const url = `${baseURL}/chat/completions`
const body = JSON.stringify({
  model: model,
  messages: [{ role: 'user', content: '回复"你好"两个字' }],
  max_tokens: 50,
})

console.log(`  请求: POST ${url}`)
console.log(`  Body: ${body.slice(0, 200)}...`)

async function testAPI() {
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15000)

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
      body: body,
      signal: controller.signal,
    })
    clearTimeout(timeout)

    console.log(`  响应状态: ${response.status} ${response.statusText}`)

    if (!response.ok) {
      const text = await response.text().catch(() => '')
      console.log(`  响应体: ${text.slice(0, 500)}`)
      console.log('')
      console.log('[结论] API 返回错误，请检查 Key 是否正确')
      return
    }

    // 检查是否支持流式
    console.log('')
    console.log('[6] 流式测试:')
    const streamBody = JSON.stringify({
      model: model,
      messages: [{ role: 'user', content: '回复"你好"两个字' }],
      max_tokens: 50,
      stream: true,
    })

    const streamResponse = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
      body: streamBody,
    })
    console.log(`  流式响应状态: ${streamResponse.status} ${streamResponse.statusText}`)

    if (streamResponse.ok) {
      console.log('  ✅ 流式支持正常')
      try {
        let fullText = ''
        for await (const chunk of streamResponse.body) {
          const text = new TextDecoder().decode(chunk)
          const lines = text.split('\n').filter(l => l.startsWith('data: '))
          for (const line of lines) {
            const data = line.slice(6).trim()
            if (data === '[DONE]') break
            try {
              const json = JSON.parse(data)
              const content = json.choices?.[0]?.delta?.content || ''
              fullText += content
            } catch {}
          }
        }
        console.log(`  流式结果: "${fullText.slice(0, 100)}"`)
      } catch (e) {
        console.log(`  ❌ 流式读取失败: ${e.message}`)
      }
    } else {
      const text = await streamResponse.text().catch(() => '')
      console.log(`  ❌ 流式不支持: ${text.slice(0, 300)}`)
    }

    console.log('')
    if (streamResponse.ok) {
      console.log('[结论] API 配置正确，桌宠应该可以正常聊天')
    } else {
      console.log('[结论] 主请求正常但流式失败，这是关键问题')
    }

  } catch (err) {
    console.log(`  ❌ 请求异常: ${err.message}`)
    console.log('')
    if (err.message.includes('fetch')) {
      console.log('[结论] fetch 不可用，请确认 Node.js 版本 ≥ 18')
    } else if (err.message.includes('ENOTFOUND') || err.message.includes('ECONNREFUSED')) {
      console.log('[结论] 网络连接失败，请检查网络')
    } else {
      console.log('[结论] 请求异常，请检查配置')
    }
  }
}

testAPI().catch(e => console.log('诊断异常:', e.message))
