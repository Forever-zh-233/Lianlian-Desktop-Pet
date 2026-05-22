const fs = require('fs/promises')
const path = require('path')
const { spawn } = require('child_process')
const { DATA_DIR, SKILLS_DIR } = require('../../core/constants')
const memory = require('../../core/agent-memory')
const plans = require('./plans')
const { assertExistingPathInsideRoots, assertNewPathInsideRoots } = require('./path-guard')
const { getToolGroup, isDangerousTool } = require('./tool-metadata')

const TOOL_TIMEOUT_MS = 90000
const MAX_FILE_BYTES = 512 * 1024
const MAX_OUTPUT_CHARS = 30000

function clampInt(value, min, max, fallback) {
  const parsed = parseInt(value, 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(min, Math.min(max, parsed))
}

function bufferLooksBinary(buffer) {
  if (!buffer || !buffer.length) return false
  const sample = buffer.subarray(0, Math.min(buffer.length, 8000))
  return sample.includes(0)
}

function normalizeTextOutput(value, max = MAX_OUTPUT_CHARS) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  return text.length > max ? text.slice(0, max) + `\n...(输出截断，共 ${text.length} 字符)` : text
}

function createDefinition(name, description, properties = {}, required = []) {
  return {
    name,
    description,
    parameters: { type: 'object', properties, required },
  }
}

async function readTextFile(file) {
  const stat = await fs.stat(file)
  if (!stat.isFile()) throw new Error(`不是文件：${file}`)
  if (stat.size > MAX_FILE_BYTES) throw new Error(`文件过大：${stat.size} bytes，最大 ${MAX_FILE_BYTES} bytes`)
  const buffer = await fs.readFile(file)
  if (bufferLooksBinary(buffer)) throw new Error('疑似二进制文件，拒绝读取')
  return buffer.toString('utf8')
}

function escapeRegExp(text) {
  return String(text || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

async function walkFiles(root, options = {}) {
  const max = clampInt(options.max, 1, 500, 100)
  const results = []
  const queue = [root]
  const pattern = options.pattern ? new RegExp(escapeRegExp(options.pattern), 'i') : null
  while (queue.length && results.length < max) {
    const dir = queue.shift()
    let entries = []
    try { entries = await fs.readdir(dir, { withFileTypes: true }) } catch { continue }
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (!/^(node_modules|\.git|dist|build)$/i.test(entry.name)) queue.push(full)
      } else if (!pattern || pattern.test(entry.name) || pattern.test(full)) {
        results.push(full)
        if (results.length >= max) break
      }
    }
  }
  return results
}

async function fetchText(url, maxChars = 6000) {
  const parsed = new URL(url)
  if (!/^https?:$/.test(parsed.protocol)) throw new Error('只允许 http/https URL')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    const res = await fetch(parsed.toString(), {
      headers: { 'User-Agent': 'LianlianDeskPet/2.0' },
      signal: controller.signal,
    })
    const contentType = res.headers.get('content-type') || ''
    const raw = await res.text()
    let text = raw
    if (/html/i.test(contentType)) {
      text = raw
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\s+/g, ' ')
        .trim()
    }
    return [
      `URL：${parsed.toString()}`,
      `状态：HTTP ${res.status}`,
      contentType ? `类型：${contentType}` : '',
      '正文：',
      text.slice(0, Math.max(1000, Math.min(12000, parseInt(maxChars, 10) || 6000))),
    ].filter(Boolean).join('\n')
  } finally {
    clearTimeout(timer)
  }
}

function runProcess(command, args = [], options = {}) {
  return new Promise((resolve) => {
    const proc = spawn(command, args, {
      cwd: options.cwd || process.cwd(),
      shell: !!options.shell,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const chunks = []
    const errors = []
    const timer = setTimeout(() => {
      try { proc.kill() } catch {}
    }, clampInt(options.timeoutMs, 1000, 30000, 10000))
    proc.stdout.on('data', chunk => chunks.push(chunk))
    proc.stderr.on('data', chunk => errors.push(chunk))
    proc.on('close', code => {
      clearTimeout(timer)
      resolve({
        code,
        stdout: Buffer.concat(chunks).toString('utf8'),
        stderr: Buffer.concat(errors).toString('utf8'),
      })
    })
    proc.on('error', err => {
      clearTimeout(timer)
      resolve({ code: -1, stdout: '', stderr: err.message })
    })
  })
}

function createTools() {
  return [
    {
      definition: createDefinition('get_current_time', '获取当前本地时间。', {
        timezone: { type: 'string', description: '可选时区，如 Asia/Shanghai' },
      }),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}) {
        const now = new Date()
        const timezone = String(params.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || '').trim()
        const formatted = timezone
          ? now.toLocaleString('zh-CN', { timeZone: timezone, hour12: false })
          : now.toLocaleString('zh-CN', { hour12: false })
        return `当前时间：${formatted}${timezone ? ` (${timezone})` : ''}`
      },
    },
    {
      definition: createDefinition('calculate', '计算一个数学表达式，只支持数字和基础运算符。', {
        expression: { type: 'string', description: '表达式，如 (2+3)*4' },
      }, ['expression']),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}) {
        const expression = String(params.expression || '').trim()
        if (!/^[0-9+\-*/%().,\s]+$/.test(expression)) throw new Error('表达式包含不允许的字符')
        const fn = new Function(`return (${expression})`)
        const value = fn()
        if (!Number.isFinite(Number(value))) throw new Error('计算结果无效')
        return `${expression} = ${value}`
      },
    },
    {
      definition: createDefinition('web_fetch', '读取公开 http/https URL 的轻量正文。', {
        url: { type: 'string' },
        maxChars: { type: 'number' },
      }, ['url']),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}) {
        return fetchText(String(params.url || '').trim(), params.maxChars)
      },
    },
    {
      definition: createDefinition('web_search', '联网搜索当前信息。优先使用已配置模型的搜索能力，失败时返回可继续查询的提示。', {
        query: { type: 'string' },
      }, ['query']),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}, context = {}) {
        const query = String(params.query || '').trim()
        if (!query) throw new Error('query 不能为空')
        if (!context.apiClient) return `需要搜索：${query}\n当前没有可用 API Client。`
        const result = await context.apiClient.chat([
          { role: 'system', content: '你是联网搜索工具。搜索并给出简短、带来源线索的结果；无法搜索时明确说明。' },
          { role: 'user', content: query },
        ], { search: true, searchOptions: { forced_search: true }, maxTokens: 900 })
        if (result.error) return `搜索失败：${result.error}`
        return result.text || '搜索未返回内容。'
      },
    },
    {
      definition: createDefinition('read_agent_skill', '读取桌宠 ai-skills 下的技能/人格/世界观文档。', {
        name: { type: 'string', description: '文件名关键词' },
      }, ['name']),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}) {
        const name = String(params.name || '').trim()
        if (!name) throw new Error('name 不能为空')
        const files = await walkFiles(SKILLS_DIR, { pattern: name, max: 10 })
        if (!files.length) return '没有找到匹配的技能文档。'
        const first = files[0]
        const content = await readTextFile(first)
        return `文档：${first}\n${normalizeTextOutput(content, 12000)}`
      },
    },
    {
      definition: createDefinition('read_file', '读取允许根目录内的本地文本文件。', {
        path: { type: 'string' },
        offset: { type: 'number' },
        limit: { type: 'number' },
      }, ['path']),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}) {
        const { abs } = await assertExistingPathInsideRoots(params.path, '文件')
        const content = await readTextFile(abs)
        const lines = content.split('\n')
        const start = clampInt(params.offset, 1, Math.max(1, lines.length), 1) - 1
        const end = Math.min(lines.length, start + clampInt(params.limit, 1, 500, 200))
        return `文件：${abs}（共 ${lines.length} 行，显示 ${start + 1}-${end} 行）\n${normalizeTextOutput(lines.slice(start, end).join('\n'))}`
      },
    },
    {
      definition: createDefinition('list_files', '列出允许根目录内的目录内容。', {
        path: { type: 'string' },
        limit: { type: 'number' },
      }, ['path']),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}) {
        const { abs } = await assertExistingPathInsideRoots(params.path, '目录')
        const entries = await fs.readdir(abs, { withFileTypes: true })
        const limit = clampInt(params.limit, 1, 300, 80)
        return entries.slice(0, limit).map(e => `${e.isDirectory() ? '[dir] ' : '      '}${e.name}`).join('\n') || '(空目录)'
      },
    },
    {
      definition: createDefinition('find_files', '在允许根目录内按名称查找文件。', {
        path: { type: 'string' },
        pattern: { type: 'string' },
        limit: { type: 'number' },
      }, ['path', 'pattern']),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}) {
        const { abs } = await assertExistingPathInsideRoots(params.path, '目录')
        const files = await walkFiles(abs, { pattern: params.pattern, max: clampInt(params.limit, 1, 500, 100) })
        return files.join('\n') || '没有找到匹配文件。'
      },
    },
    {
      definition: createDefinition('grep_search', '在允许根目录内搜索文本。', {
        path: { type: 'string' },
        query: { type: 'string' },
        limit: { type: 'number' },
      }, ['path', 'query']),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}) {
        const { abs } = await assertExistingPathInsideRoots(params.path, '目录')
        const query = String(params.query || '').trim()
        if (!query) throw new Error('query 不能为空')
        const files = await walkFiles(abs, { max: 500 })
        const limit = clampInt(params.limit, 1, 100, 30)
        const hits = []
        for (const file of files) {
          if (hits.length >= limit) break
          let content = ''
          try { content = await readTextFile(file) } catch { continue }
          const lines = content.split('\n')
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].toLowerCase().includes(query.toLowerCase())) {
              hits.push(`${file}:${i + 1}: ${lines[i].slice(0, 240)}`)
              if (hits.length >= limit) break
            }
          }
        }
        return hits.join('\n') || '没有搜索到匹配内容。'
      },
    },
    {
      definition: createDefinition('write_file', '创建或覆盖允许根目录内的文本文件。', {
        path: { type: 'string' },
        content: { type: 'string' },
      }, ['path', 'content']),
      dangerous: true,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}) {
        const { abs } = await assertNewPathInsideRoots(params.path, '文件', true)
        await fs.mkdir(path.dirname(abs), { recursive: true })
        await fs.writeFile(abs, String(params.content || ''), 'utf8')
        return `已写入文件：${abs}`
      },
    },
    {
      definition: createDefinition('append_file', '向允许根目录内的文本文件追加内容。', {
        path: { type: 'string' },
        content: { type: 'string' },
      }, ['path', 'content']),
      dangerous: true,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}) {
        const { abs } = await assertNewPathInsideRoots(params.path, '文件', true)
        await fs.mkdir(path.dirname(abs), { recursive: true })
        await fs.appendFile(abs, String(params.content || ''), 'utf8')
        return `已追加文件：${abs}`
      },
    },
    {
      definition: createDefinition('edit_file', '替换允许根目录内文本文件的一段内容。', {
        path: { type: 'string' },
        search: { type: 'string' },
        replace: { type: 'string' },
      }, ['path', 'search', 'replace']),
      dangerous: true,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}) {
        const { abs } = await assertExistingPathInsideRoots(params.path, '文件')
        const content = await readTextFile(abs)
        const search = String(params.search || '')
        if (!search) throw new Error('search 不能为空')
        if (!content.includes(search)) throw new Error('未找到要替换的文本')
        const next = content.replace(search, String(params.replace || ''))
        await fs.writeFile(abs, next, 'utf8')
        return `已编辑文件：${abs}`
      },
    },
    {
      definition: createDefinition('execute_shell', '在允许目录内执行本地命令。危险工具，默认需要确认。', {
        command: { type: 'string' },
        cwd: { type: 'string' },
      }, ['command']),
      dangerous: true,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}) {
        const command = String(params.command || '').trim()
        if (!command) throw new Error('command 不能为空')
        if (/git\s+(?:push|reset\s+--hard)|ssh\b|scp\b|rm\s+-rf|Remove-Item\s+.*-Recurse/i.test(command)) {
          throw new Error('该命令被桌宠安全策略拦截')
        }
        const cwd = params.cwd ? (await assertExistingPathInsideRoots(params.cwd, '工作目录')).abs : process.cwd()
        const result = await runProcess(command, [], { cwd, shell: true, timeoutMs: 15000 })
        return normalizeTextOutput(`exit=${result.code}\n${result.stdout}${result.stderr ? `\n[stderr]\n${result.stderr}` : ''}`)
      },
    },
    {
      definition: createDefinition('execute_javascript', '执行一段受限 JavaScript 表达式。危险工具，默认需要确认。', {
        expression: { type: 'string' },
      }, ['expression']),
      dangerous: true,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}) {
        const expression = String(params.expression || '').trim()
        if (!expression || /require|process|child_process|fs|Function|eval/i.test(expression)) throw new Error('表达式包含不允许的能力')
        const fn = new Function(`"use strict"; return (${expression})`)
        return normalizeTextOutput(fn())
      },
    },
    {
      definition: createDefinition('browser_action', '浏览器自动化占位工具。桌宠端默认禁用。', {
        action: { type: 'string' },
      }, ['action']),
      dangerous: true,
      defaultChannels: ['pet', 'desktop'],
      async execute() {
        return '桌宠端暂未启用浏览器自动化。'
      },
    },
    {
      definition: createDefinition('get_token_usage', '查看桌宠本地 token 用量占位信息。', {}),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute() {
        return '桌宠本地暂未记录 token 用量明细。'
      },
    },
    {
      definition: createDefinition('set_user_timezone', '记录当前用户时区。', {
        timezone: { type: 'string' },
      }, ['timezone']),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}, context = {}) {
        const timezone = String(params.timezone || '').trim().slice(0, 80)
        await memory.remember(DATA_DIR, {
          userId: context.userId || 'desktop-user',
          channelKey: context.channelKey || 'desktop',
          text: `用户时区：${timezone}`,
          tags: ['timezone'],
        })
        return `已记录时区：${timezone}`
      },
    },
    {
      definition: createDefinition('create_plan', '创建一个持久化多步骤计划。', {
        title: { type: 'string' },
        tasks: { type: 'array', items: { type: 'object' } },
      }, ['title', 'tasks']),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}, context = {}) {
        return plans.formatPlan(await plans.createPlan(params, context))
      },
    },
    {
      definition: createDefinition('update_task_status', '更新计划中单个任务的状态。', {
        planId: { type: 'string' },
        taskId: { type: 'string' },
        state: { type: 'string' },
        outcome: { type: 'string' },
        toolCallCount: { type: 'number' },
      }, ['planId', 'taskId', 'state']),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}) {
        return plans.formatPlan(await plans.updateTaskStatus(params))
      },
    },
    {
      definition: createDefinition('check_plan_status', '查询计划或当前计划列表。', {
        planId: { type: 'string' },
      }),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}) {
        const result = await plans.checkPlanStatus(params.planId)
        return Array.isArray(result) ? (result.map(plans.formatPlan).join('\n\n') || '暂无计划。') : plans.formatPlan(result)
      },
    },
    {
      definition: createDefinition('finish_plan', '将计划标记为完成。', {
        planId: { type: 'string' },
        summary: { type: 'string' },
      }, ['planId']),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}) {
        return plans.formatPlan(await plans.finishPlan(params))
      },
    },
    {
      definition: createDefinition('abandon_plan', '放弃计划并记录原因。', {
        planId: { type: 'string' },
        reason: { type: 'string' },
      }, ['planId']),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}) {
        return plans.formatPlan(await plans.abandonPlan(params))
      },
    },
    {
      definition: createDefinition('remember_memory', '为当前用户写入长期记忆。', {
        text: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
      }, ['text']),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}, context = {}) {
        const item = await memory.remember(DATA_DIR, {
          userId: context.userId || 'desktop-user',
          channelKey: context.channelKey || 'desktop',
          text: params.text,
          tags: params.tags,
        })
        return `已记住：${item.id}`
      },
    },
    {
      definition: createDefinition('search_memory', '搜索当前用户长期记忆。', {
        query: { type: 'string' },
        limit: { type: 'number' },
      }),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}, context = {}) {
        const items = await memory.searchMemory(DATA_DIR, {
          userId: context.userId || 'desktop-user',
          channelKey: context.channelKey || 'desktop',
          query: params.query || '',
          limit: params.limit || 8,
        })
        return memory.formatMemoryItems(items)
      },
    },
    {
      definition: createDefinition('forget_memory', '删除当前用户长期记忆。', {
        memoryId: { type: 'string' },
      }, ['memoryId']),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}, context = {}) {
        const removed = await memory.forgetMemory(DATA_DIR, {
          userId: context.userId || 'desktop-user',
          memoryId: params.memoryId,
        })
        return removed ? `已删除记忆：${params.memoryId}` : '没有找到这条记忆。'
      },
    },
    {
      definition: createDefinition('list_memory', '列出当前用户最近的长期记忆。', {
        limit: { type: 'number' },
      }),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}, context = {}) {
        const items = await memory.listMemory(DATA_DIR, {
          userId: context.userId || 'desktop-user',
          limit: params.limit || 20,
        })
        return memory.formatMemoryItems(items)
      },
    },
    {
      definition: createDefinition('read_image_history', '读取桌宠最近图片历史。', {
        limit: { type: 'number' },
      }),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}, context = {}) {
        const history = context.getImageHistory ? await context.getImageHistory(params.limit || 10) : []
        if (!history.length) return '还没有图片历史。'
        return history.map((item, index) => `${index + 1}. ${item.id || item.messageId || ''} ${item.name || item.url || item.file || ''}\n${item.analysis || ''}`).join('\n')
      },
    },
    {
      definition: createDefinition('analyze_historical_image', '分析图片历史中的一张图片。', {
        imageId: { type: 'string' },
        question: { type: 'string' },
      }),
      dangerous: false,
      defaultChannels: ['pet', 'desktop'],
      async execute(params = {}, context = {}) {
        if (!context.analyzeImage) return '桌宠视觉分析尚未初始化。'
        return context.analyzeImage(params)
      },
    },
  ]
}

const tools = createTools()
const toolRegistry = {}
for (const tool of tools) toolRegistry[tool.definition.name] = tool

function getToolDefinitions(channel = 'pet', config = null) {
  const cfg = config || require('./config').getAgentConfig()
  const channelConfig = cfg.channels[channel]
  if (!channelConfig || !channelConfig.enabled) return []
  return tools
    .filter(tool => {
      const name = tool.definition.name
      const channels = tool.defaultChannels || ['pet', 'desktop']
      return channels.includes(channel) && !!channelConfig.tools[name]
    })
    .map(tool => ({ type: 'function', function: tool.definition }))
}

function getToolSummaries(channel = 'pet', config = null) {
  const cfg = config || require('./config').getAgentConfig()
  const channelConfig = cfg.channels[channel] || { tools: {} }
  return tools.map(tool => {
    const name = tool.definition.name
    return {
      name,
      description: tool.definition.description || '',
      group: getToolGroup(name),
      dangerous: !!tool.dangerous || isDangerousTool(name),
      readOnly: !tool.dangerous && !/write|append|edit|shell|javascript|browser|remember|forget|create_plan|update_task_status|finish_plan|abandon_plan/i.test(name),
      defaultChannels: tool.defaultChannels || ['pet', 'desktop'],
      enabled: !!channelConfig.tools[name],
    }
  })
}

async function executeTool(toolName, params = {}, context = {}) {
  const tool = toolRegistry[toolName]
  if (!tool) return { ok: false, text: `未知工具：${toolName}`, error: `未知工具：${toolName}` }
  let timeoutId = null
  try {
    const result = await Promise.race([
      tool.execute(params, context),
      new Promise((_, reject) => { timeoutId = setTimeout(() => reject(new Error('执行超时')), TOOL_TIMEOUT_MS) }),
    ])
    return { ok: true, text: normalizeTextOutput(result) }
  } catch (error) {
    const message = `工具 '${toolName}' 执行失败: ${error.message || error}`
    return { ok: false, text: message, error: error.message || String(error) }
  } finally {
    if (timeoutId) clearTimeout(timeoutId)
  }
}

module.exports = {
  tools,
  toolRegistry,
  getToolDefinitions,
  getToolSummaries,
  executeTool,
}
