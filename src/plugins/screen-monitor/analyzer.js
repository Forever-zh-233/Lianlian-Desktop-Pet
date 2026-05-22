async function analyzeScreen(imageDataUrl, apiClient, question = '屏幕上现在在显示什么？') {
  if (!imageDataUrl || !apiClient) return null

  const messages = [
    { role: 'system', content: '你是一个桌面助手。描述用户屏幕上正在显示的内容，用一句话概括。只说内容，不要评价。' },
    { role: 'user', content: [
      { type: 'image_url', image_url: { url: imageDataUrl, detail: 'low' } },
      { type: 'text', text: question || '屏幕上现在在显示什么？' },
    ]},
  ]

  try {
    const result = await apiClient.chat(messages, { maxTokens: 100 })
    if (result && result.text) return result.text.trim()
  } catch {}

  return null
}

module.exports = { analyzeScreen }
