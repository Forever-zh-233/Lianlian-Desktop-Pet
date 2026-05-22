const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('deskPetAPI', {

  // ===== 窗口控制 =====
  movePet: (x, y) => ipcRenderer.send('move-pet', { x, y }),
  getPosition: () => ipcRenderer.invoke('get-position'),

  // ===== 显隐控制 =====
  show: () => ipcRenderer.send('show-pet'),
  hide: () => ipcRenderer.send('hide-pet'),
  toggle: () => ipcRenderer.send('toggle-pet'),

  // ===== 右键菜单 =====
  petMenu: () => ipcRenderer.send('pet-menu'),

  // ===== 宠物事件（主进程→渲染进程） =====
  onPetEvent: (callback) => {
    const handler = (_event, eventType, data) => callback(eventType, data)
    ipcRenderer.on('pet-event', handler)
    return () => ipcRenderer.removeListener('pet-event', handler)
  },

  // ===== 插件管理 =====
  getPlugins: () => ipcRenderer.invoke('get-plugins'),
  togglePlugin: (name, enabled) => ipcRenderer.invoke('toggle-plugin', name, enabled),

  // ===== 配置管理 =====
  getConfig: (key) => ipcRenderer.invoke('get-config', key),
  setConfig: (key, value) => ipcRenderer.invoke('set-config', key, value),

  // ===== AI 聊天（P3 实现） =====
  sendChat: (text, options) => ipcRenderer.invoke('chat', text, options || {}),
  onChatResponse: (callback) => {
    const handler = (_event, data) => callback(data)
    ipcRenderer.on('chat-response', handler)
    return () => ipcRenderer.removeListener('chat-response', handler)
  },
  speakTTS: (text) => ipcRenderer.invoke('speak-tts', text),
  getTtsStatus: () => ipcRenderer.invoke('get-tts-status'),
  getVoiceAssets: () => ipcRenderer.invoke('get-voice-assets'),
  saveVoiceAsset: (asset) => ipcRenderer.invoke('save-voice-asset', asset || {}),
  deleteVoiceAsset: (assetId) => ipcRenderer.invoke('delete-voice-asset', assetId),
  testVoiceAsset: (assetId, text) => ipcRenderer.invoke('test-voice-asset', assetId, text),
  pickAudioFile: () => ipcRenderer.invoke('pick-audio-file'),
  transcribeAudioFile: (filePath) => ipcRenderer.invoke('transcribe-audio-file', filePath),
  pickImageFile: () => ipcRenderer.invoke('pick-image-file'),
  saveImageFile: (filePath, meta) => ipcRenderer.invoke('save-image-file', filePath, meta || {}),
  saveImageDataUrl: (dataUrl, meta) => ipcRenderer.invoke('save-image-data-url', dataUrl, meta || {}),
  getImageHistory: (limit) => ipcRenderer.invoke('get-image-history', limit || 20),
  analyzeImage: (imageId, question) => ipcRenderer.invoke('analyze-image', imageId, question),
  analyzeRecentImage: (question) => ipcRenderer.invoke('analyze-recent-image', question),
  captureScreenNow: (question) => ipcRenderer.invoke('capture-screen-now', question),
  snapPetToEdge: () => ipcRenderer.invoke('snap-pet-to-edge'),
  getDesktopExperience: () => ipcRenderer.invoke('get-desktop-experience'),
  saveDesktopExperience: (config) => ipcRenderer.invoke('save-desktop-experience', config || {}),
  getReminders: () => ipcRenderer.invoke('get-reminders'),
  addReminder: (reminder) => ipcRenderer.invoke('add-reminder', reminder || {}),
  deleteReminder: (id) => ipcRenderer.invoke('delete-reminder', id),
  startPomodoro: (options) => ipcRenderer.invoke('start-pomodoro', options || {}),
  getChatHistory: () => ipcRenderer.invoke('get-chat-history'),
  clearChatHistory: () => ipcRenderer.invoke('clear-chat-history'),
  clearMemory: () => ipcRenderer.invoke('clear-memory'),
  resizePet: (w, h) => ipcRenderer.send('resize-pet', w, h),
  getChatPersonas: () => ipcRenderer.invoke('get-chat-personas'),
  setChatPersona: (name) => ipcRenderer.invoke('set-chat-persona', name),
  diagnosePersonaContent: (content, context) => ipcRenderer.invoke('diagnose-persona-content', content, context || {}),
  savePersona: (name, content) => ipcRenderer.invoke('save-persona', name, content),
  deletePersona: (name) => ipcRenderer.invoke('delete-persona', name),
  getLoreList: () => ipcRenderer.invoke('get-lore-list'),
  getLoreContent: (name) => ipcRenderer.invoke('get-lore-content', name),
  saveLore: (name, desc, content) => ipcRenderer.invoke('save-lore', name, desc, content),
  deleteLore: (name) => ipcRenderer.invoke('delete-lore', name),
  setAutoStart: (enabled) => ipcRenderer.invoke('set-auto-start', enabled),
  checkFirstRun: () => ipcRenderer.invoke('check-first-run'),
  importBotData: () => ipcRenderer.invoke('import-bot-data'),
  previewBotImport: () => ipcRenderer.invoke('preview-bot-import'),
  importBotDataWithOptions: (options) => ipcRenderer.invoke('import-bot-data-with-options', options || {}),
  getBotDiscovery: () => ipcRenderer.invoke('get-bot-discovery'),
  getCapabilityMatrix: () => ipcRenderer.invoke('get-capability-matrix'),
  saveApiKey: (provider, key) => ipcRenderer.invoke('save-api-key', provider, key),
  getApiKeyStatus: (provider) => ipcRenderer.invoke('get-api-key-status', provider),
  getAllApiKeys: () => ipcRenderer.invoke('get-all-api-keys'),

  // ===== Bot 桥接（P4 实现） =====
  getBotStatus: () => ipcRenderer.invoke('get-bot-status'),
  sendBotCommand: (command, payload) => ipcRenderer.invoke('bot-command', command, payload),

  // ===== 屏幕监控（P5 实现） =====
  getScreenConfig: () => ipcRenderer.invoke('get-screen-config'),
  setScreenConfig: (config) => ipcRenderer.invoke('set-screen-config', config),

  // ===== Agent =====
  sendAgentTask: (text, options) => ipcRenderer.invoke('agent-chat', { text, ...(options || {}) }),
  confirmAgentTool: (pendingId, channelKey, userId) => ipcRenderer.invoke('agent-confirm', { pendingId, channelKey, userId }),
  rejectAgentTool: (pendingId) => ipcRenderer.invoke('agent-reject', { pendingId }),
  getAgentStatus: () => ipcRenderer.invoke('get-agent-status'),
  getAgentConfig: () => ipcRenderer.invoke('get-agent-config'),
  saveAgentConfig: (config) => ipcRenderer.invoke('save-agent-config', config || {}),
  patchAgentConfig: (patch) => ipcRenderer.invoke('patch-agent-config', patch || {}),
  setAgentToolEnabled: (channel, toolName, enabled) => ipcRenderer.invoke('set-agent-tool-enabled', channel, toolName, enabled),
  getAgentLogs: (limit) => ipcRenderer.invoke('get-agent-logs', limit || 100),
  clearAgentLogs: () => ipcRenderer.invoke('clear-agent-logs'),
  getAgentPlans: (limit) => ipcRenderer.invoke('get-agent-plans', limit || 50),
  getAgentPlan: (planId) => ipcRenderer.invoke('get-agent-plan', planId),
  createAgentPlan: (options) => ipcRenderer.invoke('create-agent-plan', options || {}),
  updateAgentPlanTask: (options) => ipcRenderer.invoke('update-agent-plan-task', options || {}),
  finishAgentPlan: (options) => ipcRenderer.invoke('finish-agent-plan', options || {}),
  abandonAgentPlan: (options) => ipcRenderer.invoke('abandon-agent-plan', options || {}),
  onAgentEvent: (callback) => {
    const handler = (_event, data) => callback(data)
    ipcRenderer.on('agent-event', handler)
    return () => ipcRenderer.removeListener('agent-event', handler)
  },
})
