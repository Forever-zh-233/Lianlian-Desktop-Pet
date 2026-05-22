function createBaseMessages(systemPrompt, dynamicTimePrompt = '') {
  return [
    { role: 'system', content: systemPrompt },
    dynamicTimePrompt ? { role: 'system', content: dynamicTimePrompt } : null,
  ].filter(Boolean)
}

function createMemoryMessage(memorySummary) {
  if (!memorySummary) return null
  return {
    role: 'system',
    content: `[记住的信息-仅作背景]\n${memorySummary}\n\n除非用户主动问起，否则不要主动提及以上记住的内容。你只需要根据当前问题回答即可。`,
  }
}

function createSearchRuleMessage(config = {}) {
  if (!config.searchEnabled) return null
  return {
    role: 'system',
    content: '【联网搜索规则】你已开启联网搜索。当用户询问最新、最近、当前、版本更新、新闻、天气、价格、排行等会变化的信息时，应先搜索或明确说明无法确认，不要凭记忆编造。',
  }
}

function createLoreMessage({ loreText = '', label = '世界观设定' } = {}) {
  if (!loreText) return null
  return {
    role: 'system',
    content: `[${label}]\n用户提到了相关话题。以下为世界观设定，请消化后用你当前的角色风格自然回答，不要逐字复述，不要像念百科。\n${loreText}`,
  }
}

function createVisualContextMessage(visualContext) {
  if (!visualContext) return null
  const text = Array.isArray(visualContext)
    ? visualContext.filter(Boolean).join('\n\n')
    : String(visualContext || '').trim()
  if (!text) return null
  return {
    role: 'system',
    content: `[视觉上下文]\n以下内容来自桌宠刚刚保存或分析过的图片/屏幕截图。回答时只能基于这些视觉结果，不要假装看到了未分析的细节。\n${text}`,
  }
}

function createNsfwMessage(plan = {}) {
  if (plan?.safety?.nsfw !== 'reply') return null
  return {
    role: 'system',
    content: '【适度宽松】用户可以聊成人话题，可以自然接话，不要刻意回避，但也不要主动引导或深入描写。保持你的人格风格。',
  }
}

function createUserMessage(userName, userText) {
  return { role: 'user', content: `<${userName || '主人'}>\n${userText || ''}\n</${userName || '主人'}>` }
}

function buildDynamicTimePrompt(now = new Date()) {
  return `当前时间：${now.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}。`
}

module.exports = {
  createBaseMessages,
  createMemoryMessage,
  createSearchRuleMessage,
  createLoreMessage,
  createVisualContextMessage,
  createNsfwMessage,
  createUserMessage,
  buildDynamicTimePrompt,
}
