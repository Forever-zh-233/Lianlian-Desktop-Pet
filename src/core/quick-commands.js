function normalizeCommandText(text = '') {
  return String(text || '').trim().replace(/^东雪莲/, '').replace(/^莲莲/, '').trim()
}

function pickChoice(text = '') {
  const match = String(text || '').match(/帮我选\s*(.+?)\s*还是\s*(.+)/)
  if (!match) return null
  const left = match[1].trim()
  const right = match[2].trim()
  if (!left || !right) return null
  return Math.random() < 0.5 ? left : right
}

function formatAiStatus(config = {}, details = {}) {
  return [
    `主模型：${config.provider || 'opencode'} / ${config.model || '(未设置)'}`,
    `思考模式：${details.thinkingEnabled ? '开' : '关'}`,
    `联网：${config.searchEnabled ? '开' : '关'}`,
    `Base URL：${config.baseURL || '(未设置)'}`,
    `人格：${details.persona || 'default'}`,
    `Bot 桥接：${details.bridgeConnected ? '已连接' : '未连接'}`,
  ].join('\n')
}

function buildAiDiagnostic(config = {}, details = {}) {
  return [
    'AI诊断',
    '─────────────────',
    `API Key：${config.apiKey ? '已配置' : '未配置'}`,
    `搜索参数：${config.searchEnabled ? 'enable_search/search_options' : '关闭'}`,
    `Thinking：${details.thinkingEnabled ? '启用' : '禁用'}`,
    `人格诊断：${details.personaDiagnostics || '未检测到阻断项'}`,
    `能力模式：${details.mode || 'unknown'}`,
  ].join('\n')
}

function resolveQuickCommand(text = '') {
  const value = normalizeCommandText(text)
  if (/^联网查看$/.test(value)) return { type: 'searchStatus' }
  if (/^AI状态$/i.test(value) || /^AI\s*状态$/i.test(value)) return { type: 'aiStatus' }
  if (/^AI诊断$/i.test(value) || /^AI\s*诊断$/i.test(value)) return { type: 'aiDiagnostic' }
  if (/^帮我选/.test(value) && value.includes('还是')) return { type: 'pickChoice', choice: pickChoice(value) }
  if (/^吐槽我$/.test(value)) return { type: 'chatAsCommand', prompt: '根据你对用户的了解，用当前人格简短吐槽用户，30字以内。' }
  if (/^帮我说话/.test(value)) {
    const target = value.replace(/^帮我说话/, '').trim()
    return { type: 'chatAsCommand', prompt: `用当前人格帮用户吐槽这件事/这个人，简短一点：${target || '随便说点'}` }
  }
  return null
}

module.exports = {
  normalizeCommandText,
  pickChoice,
  formatAiStatus,
  buildAiDiagnostic,
  resolveQuickCommand,
}
