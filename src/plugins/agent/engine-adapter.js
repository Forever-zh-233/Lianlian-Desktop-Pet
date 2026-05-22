const crypto = require('crypto')
const { getAgentConfig, getDangerousPolicy, isChannelEnabled } = require('./config')
const { getBotAgentDir } = require('../../core/bot-discovery')
const registry = require('./tool-registry')
const logs = require('./logs')
const { isDangerousTool, summarizeArgs, riskSummary } = require('./tool-metadata')

let adapterCache = null
const pendingTools = new Map()

function loadBotAgent() {
  if (adapterCache) return adapterCache

  const agentInfo = getBotAgentDir()
  const botAgentDir = agentInfo.path
  adapterCache = {
    available: true,
    local: true,
    botAvailable: !!(agentInfo.available && botAgentDir),
    botAgentDir: botAgentDir || '',
    source: agentInfo.available ? agentInfo.source || 'bot' : 'local-desktop-registry',
    error: '',
  }

  return adapterCache
}

function resetAdapterCache() {
  adapterCache = null
  pendingTools.clear()
}

const MAX_ROUNDS = 5
const MAX_TOOLS_PER_ROUND = 3
const CHANNEL_ALIASES = {
  pet: ['pet', 'desktop', 'dashboard'],
  desktop: ['desktop', 'pet', 'dashboard'],
}

function buildSystemPrompt(tools) {
  return [
    '你是莲莲，一个桌面宠物 Agent。',
    '你可以使用工具辅助完成任务，如查询时间、计算、搜索、读取网页、文件操作、计划和记忆。',
    '保持你的人格风格：简短、有态度、不要长篇大论。',
    '文件写入、命令执行、JS 执行等危险动作必须等待用户确认。',
    '当工具返回失败或视觉/网页读取不可用时，明确说没有读到，不要假装成功。',
    '不要在回复中输出思考过程。',
    tools.length > 0 ? `你有 ${tools.length} 个可用工具。优先使用工具获取准确信息。` : '',
  ].filter(Boolean).join('\n')
}

function sanitizeHistory(history = []) {
  if (!Array.isArray(history)) return []
  return history.slice(-12).map(msg => {
    const role = ['system', 'user', 'assistant', 'tool'].includes(msg.role) ? msg.role : 'user'
    const content = typeof msg.content === 'string' ? msg.content.slice(0, 4000) : ''
    const item = { role, content }
    if (msg.tool_call_id) item.tool_call_id = String(msg.tool_call_id)
    return item
  }).filter(msg => msg.content || msg.role === 'assistant')
}

function getToolDefinitions(channel = 'pet') {
  const config = getAgentConfig()
  const channelConfig = config.channels[channel]
  if (!channelConfig || !channelConfig.enabled) return []
  const aliases = CHANNEL_ALIASES[channel] || [channel]
  const seen = new Set()
  const tools = []
  for (const alias of aliases) {
    for (const tool of registry.getToolDefinitions(alias, config)) {
      const name = tool.function.name
      if (seen.has(name)) continue
      seen.add(name)
      tools.push(tool)
    }
  }
  return tools
}

function getToolSummaries(channel = 'pet') {
  const config = getAgentConfig()
  const aliases = CHANNEL_ALIASES[channel] || [channel]
  const merged = new Map()
  for (const alias of aliases) {
    for (const item of registry.getToolSummaries(alias, config)) {
      const prev = merged.get(item.name)
      merged.set(item.name, prev ? { ...prev, enabled: prev.enabled || item.enabled } : item)
    }
  }
  return Array.from(merged.values()).sort((a, b) => String(a.group).localeCompare(String(b.group)) || a.name.localeCompare(b.name))
}

function checkToolSafety(toolName) {
  const tool = registry.toolRegistry[toolName]
  if (!tool) return { allowed: false, action: 'block', error: `未知工具：${toolName}` }
  if (!tool.dangerous && !isDangerousTool(toolName)) return { allowed: true, action: 'auto' }
  const policy = getDangerousPolicy()
  if (policy === 'block') return { allowed: false, action: 'block', error: `工具 '${toolName}' 已被禁用（block 模式）` }
  if (policy === 'confirm') return { allowed: false, action: 'confirm', error: `工具 '${toolName}' 需要确认` }
  return { allowed: true, action: 'auto' }
}

function createPendingTool({ toolName, args, channel, channelKey, userId, context }) {
  const id = 'pnd' + crypto.randomBytes(8).toString('hex')
  const item = {
    id,
    toolName,
    args,
    channel,
    channelKey,
    userId,
    context,
    argsSummary: summarizeArgs(toolName, args),
    risk: riskSummary(toolName, args),
    expireAt: Date.now() + 90 * 1000,
  }
  pendingTools.set(id, item)
  return item
}

function trimPendingTools(now = Date.now()) {
  for (const [id, item] of pendingTools) {
    if (now > item.expireAt) pendingTools.delete(id)
  }
}

async function executeTool(toolName, params = {}, context = {}) {
  return registry.executeTool(toolName, params, context)
}

async function runAgent({ userMessage, userName = '主人', userId = 'desktop-user', channelKey = 'desktop', channel = 'pet', systemExtra = [], history = [], onProgress, apiClient, getImageHistory, analyzeImage }) {
  const adapter = loadBotAgent()
  if (!adapter.available) {
    return { reply: `Agent 当前不可用：${adapter.error || '缺少 Bot agent 模块'}`, toolCalls: 0, pendingId: null, error: adapter.error || 'Agent unavailable' }
  }

  if (!isChannelEnabled(channel)) return { reply: '(Agent 已关闭)', toolCalls: 0, pendingId: null }
  const tools = getToolDefinitions(channel)
  const allowedToolNames = new Set(tools.map(t => t.function.name))
  const toolNames = tools.length ? tools.map(t => t.function.name).join(', ') : '无'

  const systemPrompt = buildSystemPrompt(tools)
  const contextBase = { channel, channelKey, userId, userName, apiClient, getImageHistory, analyzeImage }

  const messages = [
    { role: 'system', content: systemPrompt },
    ...systemExtra,
    ...sanitizeHistory(history),
    { role: 'user', content: `<user>昵称：${userName}\n${userMessage}\n</user>` },
  ]

  let reply = ''
  let toolCount = 0
  let pendingId = null

  for (let round = 0; round < MAX_ROUNDS; round++) {
    let response
    try {
      const chatOptions = { maxTokens: 1000 }
      if (tools.length > 0) {
        chatOptions.tools = tools
        chatOptions.tool_choice = 'auto'
      }
      response = await apiClient.chat(messages, chatOptions)
    } catch (error) {
      reply = `Agent 调用模型失败：${error.message || error}`
      break
    }

    if (response.error) {
      reply = `Agent 调用模型失败：${response.error}`
      break
    }

    if (typeof response === 'string') { reply = response; break }

    const tool_calls = response.tool_calls
    const assistantMsg = response.message

    if (!tool_calls || tool_calls.length === 0) {
      reply = response.text || assistantMsg?.content || ''
      if (typeof reply !== 'string') reply = String(reply || '')
      break
    }

    const limitedCalls = tool_calls.slice(0, MAX_TOOLS_PER_ROUND)
    messages.push({
      role: 'assistant',
      content: assistantMsg?.content || null,
      tool_calls: limitedCalls.map(tc => ({
        id: tc.id, type: 'function',
        function: { name: tc.function?.name || tc.function_name || '', arguments: typeof tc.function?.arguments === 'string' ? tc.function.arguments : JSON.stringify(tc.function?.arguments || {}) },
      })),
    })

    for (const tc of limitedCalls) {
      const toolName = tc.function?.name || tc.function_name || ''
      let args = {}
      try { args = JSON.parse(typeof tc.function?.arguments === 'string' ? tc.function.arguments : JSON.stringify(tc.function?.arguments || {})) } catch {}

      let result
      if (!allowedToolNames.has(toolName)) {
        result = `工具 '${toolName}' 当前渠道未启用。`
        messages.push({ role: 'tool', tool_call_id: tc.id, content: result })
        if (onProgress) onProgress({ type: 'tool_result', toolName, status: 'blocked', reason: 'channel_disabled', result })
        continue
      }

      const safeResult = checkToolSafety(toolName)
      if (!safeResult.allowed) {
        if (safeResult.action === 'confirm' && userId && channelKey) {
          const pending = createPendingTool({ toolName, args, channel, channelKey, userId, context: contextBase })
          pendingId = pending.id
          result = `工具 '${toolName}' 需要确认（ID: ${pendingId}）。`
          await logs.appendAgentLog({ type: 'tool_confirm', toolName, status: 'pending', argsSummary: pending.argsSummary, risk: pending.risk, pendingId, round }).catch(() => {})
          if (onProgress) onProgress({ type: 'tool_confirm', toolName, args, argsSummary: pending.argsSummary, risk: pending.risk, pendingId, round })
          break
        } else {
          result = safeResult.error
          await logs.appendAgentLog({ type: 'tool_result', toolName, status: 'blocked', summary: result, argsSummary: summarizeArgs(toolName, args), risk: riskSummary(toolName, args), round }).catch(() => {})
        }
      } else {
        try {
          const execResult = await executeTool(toolName, args, contextBase)
          result = execResult.text
          if (execResult.ok) {
            toolCount++
            await logs.appendAgentLog({ type: 'tool_result', toolName, status: 'ok', summary: result, argsSummary: summarizeArgs(toolName, args), risk: riskSummary(toolName, args), round }).catch(() => {})
            if (onProgress) onProgress({ type: 'tool_result', toolName, status: 'ok', result: result.slice(0, 200) })
          } else {
            await logs.appendAgentLog({ type: 'tool_result', toolName, status: 'error', summary: result, argsSummary: summarizeArgs(toolName, args), risk: riskSummary(toolName, args), round }).catch(() => {})
            if (onProgress) onProgress({ type: 'tool_result', toolName, status: 'error', result })
          }
        } catch (error) {
          result = `工具 '${toolName}' 执行失败: ${error.message}`
          await logs.appendAgentLog({ type: 'tool_result', toolName, status: 'error', summary: result, argsSummary: summarizeArgs(toolName, args), risk: riskSummary(toolName, args), round }).catch(() => {})
          if (onProgress) onProgress({ type: 'tool_result', toolName, status: 'error', result })
        }
      }

      messages.push({ role: 'tool', tool_call_id: tc.id, content: result })
    }

    if (pendingId) break
  }

  if (!reply) reply = '(Agent 未获取到有效回复)'

  await logs.appendAgentLog({ type: 'agent_done', status: pendingId ? 'pending' : 'done', summary: reply, pendingId }).catch(() => {})

  return { reply, toolCalls: toolCount, pendingId: pendingId || null }
}

async function confirmAgentTool({ channelKey, userId, channel = 'pet', pendingId }) {
  trimPendingTools()
  const pending = pendingTools.get(pendingId)
  if (!pending) return { ok: false, status: 404, message: '没有匹配的待确认工具' }
  if (channelKey && pending.channelKey !== channelKey) return { ok: false, status: 403, message: '确认来源不匹配' }
  if (userId && pending.userId !== userId) return { ok: false, status: 403, message: '确认用户不匹配' }
  pendingTools.delete(pendingId)

  const safeResult = checkToolSafety(pending.toolName)
  if (safeResult.action === 'block') return { ok: false, status: 403, message: safeResult.error }
  const result = await executeTool(pending.toolName, pending.args, { ...pending.context, channel: channel || pending.channel })
  await logs.appendAgentLog({
    type: 'tool_confirmed',
    toolName: pending.toolName,
    status: result.ok ? 'ok' : 'error',
    summary: result.text,
    argsSummary: pending.argsSummary,
    risk: pending.risk,
    pendingId,
  }).catch(() => {})
  return { ok: result.ok, toolName: pending.toolName, result: result.text, error: result.error || '', message: result.ok ? '' : result.text }
}

async function rejectAgentTool({ pendingId }) {
  trimPendingTools()
  const pending = pendingTools.get(pendingId)
  if (!pending) return { ok: false, status: 404, message: '没有匹配的待确认工具' }
  pendingTools.delete(pendingId)
  await logs.appendAgentLog({ type: 'tool_rejected', toolName: pending.toolName, status: 'rejected', argsSummary: pending.argsSummary, risk: pending.risk, pendingId }).catch(() => {})
  return { ok: true, rejected: true, toolName: pending.toolName, message: '已拒绝工具执行' }
}

function getPendingTools() {
  trimPendingTools()
  return Array.from(pendingTools.values()).map(item => ({
    id: item.id,
    toolName: item.toolName,
    userId: item.userId,
    channelKey: item.channelKey,
    channel: item.channel,
    argsSummary: item.argsSummary,
    risk: item.risk,
    expireAt: item.expireAt,
  }))
}

function getAgentAvailability() {
  const adapter = loadBotAgent()
  return {
    available: adapter.available,
    error: adapter.error || '',
    source: adapter.source || 'local-desktop-registry',
    botAvailable: !!adapter.botAvailable,
    toolCount: Object.keys(registry.toolRegistry).length,
  }
}

module.exports = {
  runAgent,
  confirmAgentTool,
  rejectAgentTool,
  getPendingTools,
  getToolDefinitions,
  getToolSummaries,
  getAgentAvailability,
  executeTool,
  resetAdapterCache,
}
