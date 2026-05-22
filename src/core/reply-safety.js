const THINKING_OUTPUT_RE = /<think>[\s\S]*?<\/think>|(?:^|\n)\s*(?:思考过程|推理过程|我的思路|我需要先|用户(?:现在)?(?:是在|可能|想要))/i
const SYSTEM_LEAK_RE = /(?:system prompt|系统提示词|开发者消息|developer message|上面的规则|隐藏指令)/i

function stripThinkingTags(text = '') {
  return String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
}

function isUnsafeThinkingReply(text = '') {
  return THINKING_OUTPUT_RE.test(String(text || ''))
}

function sanitizeReplyText(text = '') {
  let value = stripThinkingTags(text)
  if (SYSTEM_LEAK_RE.test(value)) {
    value = value.replace(SYSTEM_LEAK_RE, '这些内部规则')
  }
  return value.replace(/\s+\n/g, '\n').trim()
}

module.exports = {
  THINKING_OUTPUT_RE,
  SYSTEM_LEAK_RE,
  stripThinkingTags,
  isUnsafeThinkingReply,
  sanitizeReplyText,
}
