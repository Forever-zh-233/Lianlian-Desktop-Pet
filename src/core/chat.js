const fs = require('fs')
const path = require('path')
const ApiClient = require('./api')
const Conversation = require('./conversation')
const PersonaManager = require('./persona')
const RuntimeConfig = require('./runtime-config')
const { DEFAULT_REPLY_LENGTH, REPLICATION_LENGTH, MAX_CONTEXT_TURNS } = require('./constants')
const memoryStore = require('./agent-memory')
const quickCommands = require('./quick-commands')
const { compilePersonaRuntimePlan } = require('./persona-runtime-plan')
const {
  createBaseMessages,
  createMemoryMessage,
  createSearchRuleMessage,
  createLoreMessage,
  createVisualContextMessage,
  createNsfwMessage,
  createUserMessage,
  buildDynamicTimePrompt,
} = require('./chat-prompt-builder')
const { sanitizeReplyText, isUnsafeThinkingReply } = require('./reply-safety')

class ChatEngine {
  constructor(dataDir) {
    this.config = new RuntimeConfig(dataDir)
    this.api = new ApiClient(this.config)
    this.conversation = new Conversation(dataDir)
    this.persona = new PersonaManager(dataDir)
    this.dataDir = dataDir
  }

  async chat(userId, userName, userText, options = {}) {
    const config = await this.config.loadConfig()
    const commandResult = await this._handleQuickCommand(userId, userName, userText, options, config)
    if (commandResult) return commandResult

    const replyLength = options.replyLength || DEFAULT_REPLY_LENGTH
    const maxTokens = REPLICATION_LENGTH[replyLength] || REPLICATION_LENGTH.medium

    const runtimePlan = await this._buildPersonaRuntimePlan(options.personaName)
    const systemPrompt = await this._buildSystemPrompt(runtimePlan)
    const history = await this.conversation.getHistory(userId, options.contextTurns || MAX_CONTEXT_TURNS)
    const memory = options.memory ? await this._getMemory(userId) : ''
    const loreText = await this._getLoreText(options.personaName, userText, runtimePlan)

    const messages = [
      ...createBaseMessages(systemPrompt, buildDynamicTimePrompt()),
      createNsfwMessage(runtimePlan),
      createSearchRuleMessage(config),
      createMemoryMessage(memory),
      createLoreMessage({ loreText }),
      createVisualContextMessage(options.visualContext),
      ...history,
      createUserMessage(userName, userText),
    ].filter(Boolean)

    const result = await this.api.chat(messages, {
      maxTokens,
      search: options.search !== undefined ? options.search : config.searchEnabled,
      thinking: options.thinking !== undefined ? options.thinking : this.config.getThinkingEnabled(),
      onChunk: options.onChunk,
    })

    if (result.text) {
      result.text = sanitizeReplyText(result.text)
      if (isUnsafeThinkingReply(result.text)) {
        result.text = sanitizeReplyText(result.text)
      }
    }

    if (result.text && !options.disableSave) {
      await this.conversation.append(userId, { role: 'user', content: userText })
      await this.conversation.append(userId, { role: 'assistant', content: result.text })
    }

    return result
  }

  async _buildPersonaRuntimePlan(personaName) {
    if (!personaName || personaName === 'default') {
      return compilePersonaRuntimePlan({ personaName: '', personaContent: '', type: 'default', source: 'default' })
    }
    const personaContent = await this.persona.getPersonaFull(personaName)
    return compilePersonaRuntimePlan({ personaName, personaContent, type: 'persona', source: 'local' })
  }

  async _buildSystemPrompt(runtimePlan) {
    let prompt = await this.persona.getCore()

    if (runtimePlan?.prompt?.hasBody) {
      prompt += '\n\n' + runtimePlan.prompt.body
    } else {
      const modeContent = await this.persona.getMode('friendly')
      if (modeContent) prompt += '\n\n' + modeContent
    }

    if (runtimePlan?.prompt?.styleFingerprint) {
      prompt += `\n\n[风格指纹]\n${runtimePlan.prompt.styleFingerprint}`
    }

    return prompt
  }

  async _getLoreText(personaName, userText, runtimePlan = null) {
    if (!personaName || personaName === 'default') return ''
    try {
      const lore = runtimePlan?.lore?.primary || this.persona.getLore(personaName)
      if (!lore || lore === 'none') return ''
      let loreContent = this.persona.getLoreByName(lore)
      if (!loreContent) loreContent = this.persona.getPersonaLore(personaName)
      if (!loreContent) return ''

      const { LORE_TRIGGER_SET, TERRA_LORE_TRIGGER_SET } = require('./constants')
      const trigger = lore === 'terra-lore' ? TERRA_LORE_TRIGGER_SET : LORE_TRIGGER_SET
      if (trigger && userText) {
        const planRefs = Array.isArray(runtimePlan?.lore?.refs) ? runtimePlan.lore.refs : []
        const explicitLoreHit = [lore, ...planRefs].filter(Boolean).some(kw => userText.includes(kw))
        const hasTrigger = explicitLoreHit || [...trigger].some(kw => userText.includes(kw))
        if (!hasTrigger) return ''
      }
      return loreContent
    } catch { return '' }
  }

  async _getMemory(userId) {
    const items = await memoryStore.searchMemory(this.dataDir, { userId, query: '', limit: 10 })
    if (items.length) return memoryStore.summarizeMemoryItems(items)
    try {
      const memoryFile = path.join(this.dataDir, 'memory', `${userId}.json`)
      const data = JSON.parse(fs.readFileSync(memoryFile, 'utf-8'))
      if (data.items && data.items.length > 0) return data.items.map(item => item.text).join('；')
    } catch {}
    return ''
  }

  async getHistory(userId) { return this.conversation.getHistory(userId) }
  async clearHistory(userId) { await this.conversation.clear(userId) }

  async clearMemory(userId) {
    try { await fs.promises.unlink(memoryStore.getMemoryFile(this.dataDir, userId)) } catch {}
    try { fs.unlinkSync(path.join(this.dataDir, 'memory', `${userId}.json`)) } catch {}
  }

  async getPersonaList() { return this.persona.getPersonaList() }

  async setPersona(name) {
    await this.persona.setCurrent(name)
    try { fs.writeFileSync(path.join(this.dataDir, 'current-persona.txt'), name, 'utf-8') } catch {}
  }

  async _handleQuickCommand(userId, userName, userText, options, config) {
    const text = String(userText || '').trim()
    let match = text.match(/^(?:莲莲记住|\/memory\s+remember)\s+(.+)/i)
    if (match) {
      const item = await memoryStore.remember(this.dataDir, { userId, channelKey: 'desktop', text: match[1].trim() })
      return { text: `已记住：${item.id}` }
    }
    match = text.match(/^(?:莲莲回忆|\/memory\s+search)\s*(.*)$/i)
    if (match) {
      const items = await memoryStore.searchMemory(this.dataDir, { userId, channelKey: 'desktop', query: match[1].trim(), limit: 8 })
      return { text: memoryStore.formatMemoryItems(items) }
    }
    match = text.match(/^(?:莲莲记忆列表|\/memory\s+list)(?:\s+(\d+))?$/i)
    if (match) {
      const items = await memoryStore.listMemory(this.dataDir, { userId, limit: match[1] || 20 })
      return { text: memoryStore.formatMemoryItems(items) }
    }
    match = text.match(/^(?:莲莲忘记|\/memory\s+forget)\s+(mem_[a-zA-Z0-9_-]+)/i)
    if (match) {
      const removed = await memoryStore.forgetMemory(this.dataDir, { userId, memoryId: match[1] })
      return { text: removed ? '已删除这条记忆。' : '没有找到这条记忆。' }
    }

    const command = quickCommands.resolveQuickCommand(text)
    if (!command) return null
    if (command.type === 'searchStatus') {
      return { text: `联网：${config.searchEnabled ? '开' : '关'}\n当前模型：${config.provider} / ${config.model}` }
    }
    if (command.type === 'aiStatus') {
      return { text: quickCommands.formatAiStatus(config, { thinkingEnabled: this.config.getThinkingEnabled(), persona: options.personaName || await this.persona.getCurrent(), bridgeConnected: false }) }
    }
    if (command.type === 'aiDiagnostic') {
      const runtimePlan = await this._buildPersonaRuntimePlan(options.personaName || await this.persona.getCurrent())
      return { text: quickCommands.buildAiDiagnostic(config, { thinkingEnabled: this.config.getThinkingEnabled(), personaDiagnostics: `${runtimePlan.diagnostics.length} 条`, mode: 'standalone' }) }
    }
    if (command.type === 'pickChoice') {
      return { text: command.choice ? `我投了个骰子……${command.choice}！` : '给我两个选项，我才好选。' }
    }
    if (command.type === 'chatAsCommand') {
      return this.chat(userId, userName, command.prompt, { ...options, disableSave: true })
    }
    return null
  }
}

module.exports = ChatEngine
