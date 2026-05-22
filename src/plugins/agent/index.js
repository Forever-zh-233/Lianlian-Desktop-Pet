/**
 * Agent 插件 — 在桌宠内嵌入完整的 Agent 能力
 * 依赖：Bot 的 agent/tools/ 模块（通过相对路径 require）
 */
const {
  runAgent,
  confirmAgentTool,
  rejectAgentTool,
  getPendingTools,
  getToolDefinitions,
  getToolSummaries,
  getAgentAvailability,
} = require('./engine-adapter')
const { initConfig, getAgentConfig, saveAgentConfig, patchAgentConfig, setToolEnabled } = require('./config')
const { initAgentLogs, readAgentLogs, clearAgentLogs } = require('./logs')
const plans = require('./plans')

class AgentPlugin {
  constructor() {
    this.name = 'agent'
    this.version = '1.0.0'
    this.description = 'Agent 能力'
    this.dependencies = []
    this.hasUI = true
    this._enabled = false
    this.app = null
  }

  async onLoad(app) {
    this.app = app
    this._enabled = true

    initConfig(app.dataPath)
    initAgentLogs(app.dataPath)
    plans.initAgentPlans(app.dataPath)

    this._setupIPC()
  }

  async onUnload() {
    this._enabled = false
    this.app = null
  }

  _setupIPC() {
    const { ipcMain } = require('electron')
    const app = this.app

    ipcMain.handle('agent-chat', async (_event, options) => {
      if (!app.chatEngine || !app.chatEngine.api) return { error: 'AI core not initialized' }

      const result = await runAgent({
        userMessage: options.text || '',
        userName: app.chatUserName || '主人',
        userId: options.userId || app.chatUserId,
        channelKey: options.channelKey || 'desktop',
        channel: 'pet',
        history: options.history || [],
        apiClient: app.chatEngine.api,
        getImageHistory: (limit) => app.getImageHistoryForAgent ? app.getImageHistoryForAgent(limit) : [],
        analyzeImage: (params) => app.analyzeImageForAgent ? app.analyzeImageForAgent(params) : '桌宠视觉分析尚未初始化。',
        onProgress: (progress) => {
          app._emitToRenderer('agent-event', {
            type: progress.type,
            toolName: progress.toolName,
            status: progress.status,
            result: progress.result,
            args: progress.args,
            argsSummary: progress.argsSummary,
            risk: progress.risk,
            pendingId: progress.pendingId,
            round: progress.round,
            reason: progress.reason,
          })
        },
      })

      app._emitToRenderer('agent-event', { type: 'done', reply: result.reply, toolCalls: result.toolCalls, pendingId: result.pendingId })
      return result
    })

    ipcMain.handle('agent-confirm', async (_event, options) => {
      if (!options.pendingId) return { ok: false, message: '缺少 pendingId' }

      const pending = getPendingTools().find(p => p.id === options.pendingId)
      let channelKey = options.channelKey || 'desktop'
      let userId = options.userId || app.chatUserId

      if (pending) {
        channelKey = pending.channelKey || channelKey
        userId = pending.userId || userId
      }

      const result = await confirmAgentTool({
        channelKey,
        userId,
        channel: 'pet',
        pendingId: options.pendingId,
      })

      if (result && result.ok) {
        app._emitToRenderer('agent-event', {
          type: 'tool_result',
          toolName: result.toolName,
          status: 'ok',
          result: (result.result || '').slice(0, 500),
        })

        try {
          const engine = require('./engine-adapter')
          if (app.chatEngine && app.chatEngine.api) {
            const apiClient = app.chatEngine.api
            const reResult = await engine.runAgent({
              userMessage: '确认工具执行，继续完成任务。',
              userName: app.chatUserName || '主人',
              userId,
              channelKey,
              channel: 'pet',
              history: [],
              apiClient,
              getImageHistory: (limit) => app.getImageHistoryForAgent ? app.getImageHistoryForAgent(limit) : [],
              analyzeImage: (params) => app.analyzeImageForAgent ? app.analyzeImageForAgent(params) : '桌宠视觉分析尚未初始化。',
              onProgress: (progress) => {
                app._emitToRenderer('agent-event', {
                  type: progress.type,
                  toolName: progress.toolName,
                  status: progress.status,
                  result: progress.result,
                  args: progress.args,
                  argsSummary: progress.argsSummary,
                  risk: progress.risk,
                  pendingId: progress.pendingId,
                  round: progress.round,
                  reason: progress.reason,
                })
              },
            })
            app._emitToRenderer('agent-event', { type: 'done', reply: reResult.reply, toolCalls: reResult.toolCalls, pendingId: reResult.pendingId })
            return reResult
          }
        } catch (e) {
          return { ok: false, message: e.message }
        }
      }

      return result
    })

    ipcMain.handle('agent-reject', async (_event, options = {}) => {
      if (!options.pendingId) return { ok: false, message: '缺少 pendingId' }
      return rejectAgentTool({ pendingId: options.pendingId })
    })

    ipcMain.handle('get-agent-status', async () => {
      const availability = getAgentAvailability()
      const config = getAgentConfig()
      return {
        available: availability.available && !!app.chatEngine && !!app.chatEngine.api,
        error: availability.error,
        source: availability.source,
        botAvailable: availability.botAvailable,
        toolCount: availability.toolCount,
        dangerousPolicy: config.dangerousPolicy,
        queue: config.queue,
        planMode: config.planMode,
        readFileRoots: config.readFileRoots,
        pending: getPendingTools(),
        summaries: getToolSummaries('pet'),
        tools: Object.keys(getToolDefinitions('pet').reduce((m, t) => { m[t.function.name] = true; return m }, {})),
      }
    })

    ipcMain.handle('get-agent-config', async () => getAgentConfig())

    ipcMain.handle('save-agent-config', async (_event, config) => {
      try { return await saveAgentConfig(config || {}) }
      catch (e) { return { error: e.message } }
    })

    ipcMain.handle('patch-agent-config', async (_event, patch) => {
      try { return await patchAgentConfig(patch || {}) }
      catch (e) { return { error: e.message } }
    })

    ipcMain.handle('set-agent-tool-enabled', async (_event, channel, toolName, enabled) => {
      try { return await setToolEnabled(channel || 'pet', toolName, enabled) }
      catch (e) { return { error: e.message } }
    })

    ipcMain.handle('get-agent-logs', async (_event, limit) => readAgentLogs(limit || 100))
    ipcMain.handle('clear-agent-logs', async () => clearAgentLogs())
    ipcMain.handle('get-agent-plans', async (_event, limit) => plans.listPlans(limit || 50))
    ipcMain.handle('get-agent-plan', async (_event, planId) => plans.getPlan(planId))
    ipcMain.handle('create-agent-plan', async (_event, options = {}) => {
      try {
        const tasks = String(options.tasksText || '')
          .split(/\r?\n/)
          .map(line => line.trim())
          .filter(Boolean)
          .map(desc => ({ desc }))
        const plan = await plans.createPlan({
          title: options.title || '桌宠计划',
          tasks: tasks.length ? tasks : [{ desc: '整理任务' }],
        }, {
          channel: 'pet',
          channelKey: 'desktop',
          userId: app.chatUserId || 'desktop-user',
          userName: app.chatUserName || '主人',
        })
        return { success: true, plan }
      } catch (e) { return { success: false, error: e.message } }
    })
    ipcMain.handle('update-agent-plan-task', async (_event, options = {}) => {
      try { return { success: true, plan: await plans.updateTaskStatus(options) } }
      catch (e) { return { success: false, error: e.message } }
    })
    ipcMain.handle('finish-agent-plan', async (_event, options = {}) => {
      try { return { success: true, plan: await plans.finishPlan(options) } }
      catch (e) { return { success: false, error: e.message } }
    })
    ipcMain.handle('abandon-agent-plan', async (_event, options = {}) => {
      try { return { success: true, plan: await plans.abandonPlan(options) } }
      catch (e) { return { success: false, error: e.message } }
    })
  }
}

module.exports = new AgentPlugin()
