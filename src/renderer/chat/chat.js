const CHAT_WIDTH = 340
const CHAT_HEIGHT = 400
const PET_WIDTH = 140
const PET_HEIGHT = 160

const QUICK_COMMANDS = [
  { label: '帮我选', text: '莲莲帮我选 A 还是 B' },
  { label: '吐槽我', text: '莲莲吐槽我' },
  { label: '帮我说话', text: '莲莲帮我说话 这件事也太离谱了' },
  { label: '联网查看', text: '莲莲联网查看' },
  { label: 'AI状态', text: 'AI状态' },
  { label: 'AI诊断', text: 'AI诊断' },
  { label: '记忆列表', text: '莲莲记忆列表' },
  { label: '这张图', text: '这张图是什么？' },
  { label: '看屏幕', text: '刚才屏幕上是什么？' },
  { label: '/agent 搜', text: '/agent 联网搜索今天的热点新闻' },
]

const AGENT_PREFIX = '/agent '

const ChatOverlay = {
  el: null,
  messagesEl: null,
  inputEl: null,
  sendEl: null,
  micEl: null,
  audioEl: null,
  imageEl: null,
  screenEl: null,
  attachmentEl: null,
  waitingEl: null,
  headerEl: null,
  qcEl: null,
  personaBadge: null,
  isOpen: false,
  isWaiting: false,
  history: [],
  currentPersona: 'default',
  attachments: [],
  cleanupFns: [],

  init() {
    this._buildHTML()
    this._cacheDOM()
    this._setupEvents()
    this._setupIPC()
  },

  _buildHTML() {
    const container = document.createElement('div')
    container.id = 'chat-overlay'
    container.innerHTML = `
      <div id="chat-header">
        <span class="title">💬 莲莲</span>
        <span class="persona-badge" id="chat-persona-badge">${this.currentPersona}</span>
        <span class="close-btn" id="chat-close">✕</span>
      </div>
      <div id="chat-messages"></div>
      <div id="quick-commands"></div>
      <div id="chat-attachments"></div>
      <div id="chat-input-area">
        <button id="chat-mic" title="语音输入">🎙</button>
        <button id="chat-audio-file" title="转写音频">▣</button>
        <button id="chat-image-file" title="选择图片">▧</button>
        <button id="chat-screen-now" title="分析屏幕">⌗</button>
        <input id="chat-input" type="text" placeholder="和莲莲说话..." />
        <button id="chat-send">发送</button>
      </div>
    `
    document.body.appendChild(container)
  },

  _cacheDOM() {
    this.el = document.getElementById('chat-overlay')
    this.messagesEl = document.getElementById('chat-messages')
    this.inputEl = document.getElementById('chat-input')
    this.sendEl = document.getElementById('chat-send')
    this.micEl = document.getElementById('chat-mic')
    this.audioEl = document.getElementById('chat-audio-file')
    this.imageEl = document.getElementById('chat-image-file')
    this.screenEl = document.getElementById('chat-screen-now')
    this.attachmentEl = document.getElementById('chat-attachments')
    this.qcEl = document.getElementById('quick-commands')
    this.personaBadge = document.getElementById('chat-persona-badge')

    // 构建快捷指令按钮
    QUICK_COMMANDS.forEach(cmd => {
      const btn = document.createElement('button')
      btn.className = 'qc-btn'
      btn.textContent = cmd.label
      btn.addEventListener('click', () => this._send(cmd.text))
      this.qcEl.appendChild(btn)
    })
  },

  _setupEvents() {
    // 发送
    this.sendEl.addEventListener('click', () => this._send())
    this.micEl.addEventListener('click', () => this._toggleMicInput())
    this.audioEl.addEventListener('click', () => this._pickAudioFile())
    this.imageEl.addEventListener('click', () => this._pickImageFile())
    this.screenEl.addEventListener('click', () => this._captureScreenNow())
    this.inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        this._send()
      }
    })

    // 关闭
    document.getElementById('chat-close').addEventListener('click', () => this.close())

    // 点击外部关闭
    document.addEventListener('mousedown', (e) => {
      if (this.isOpen && !this.el.contains(e.target) && e.target.id !== 'pet') {
        this.close()
      }
    })

    // ESC 关闭
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) this.close()
    })

    this.el.addEventListener('dragover', (e) => {
      if (!this.isOpen) return
      e.preventDefault()
      this.el.classList.add('drag-over')
    })
    this.el.addEventListener('dragleave', () => this.el.classList.remove('drag-over'))
    this.el.addEventListener('drop', (e) => {
      e.preventDefault()
      this.el.classList.remove('drag-over')
      this._handleDroppedFiles(e.dataTransfer?.files)
    })
    document.addEventListener('paste', (e) => {
      if (!this.isOpen) return
      const items = Array.from(e.clipboardData?.items || [])
      const imageItem = items.find(item => /^image\//i.test(item.type))
      if (imageItem) {
        const file = imageItem.getAsFile()
        if (file) this._saveImageBlob(file, { source: 'paste', name: file.name || 'pasted-image' })
      }
    })
  },

  _setupIPC() {
    if (!window.deskPetAPI) return

    const cleanup1 = window.deskPetAPI.onPetEvent((event, data) => {
      if (event === 'open-chat') this.open()

      if (event === 'chat-stream-chunk' && data?.chunk) {
        this._appendStreamChunk(data.chunk)
      }

      if (event === 'chat-response' && data) {
        this._finalizeStream(data.text)
        this.isWaiting = false
        this._updateWaiting()
      }

      if (event === 'image-analysis' && data?.text) {
        this._addMessage('ai', `图片分析：${data.text}`)
      }
    })
    this.cleanupFns.push(cleanup1)

    const cleanup2 = window.deskPetAPI.onAgentEvent((data) => {
      this._handleAgentEvent(data)
    })
    this.cleanupFns.push(cleanup2)
  },

  _handleAgentEvent(data) {
    switch (data.type) {
      case 'tool_result':
        if (data.status === 'ok' && data.result) {
          this._addAgentCard(data.toolName, data.result, data.status)
        }
        break
      case 'tool_confirm':
        this._addConfirmCard(data)
        break
      case 'done':
        this.isWaiting = false
        this._updateWaiting()
        if (data.reply) {
          this._addMessage('ai', data.reply)
        }
        if (data.error) {
          this._addMessage('error', data.error)
        }
        this._currentPendingId = null
        break
    }
  },

  _addAgentCard(toolName, result, status) {
    const div = document.createElement('div')
    div.className = 'msg agent-tool'
    const icon = status === 'ok' ? '✓' : status === 'error' ? '✗' : '⊞'
    div.innerHTML = `<span class="tool-label">${icon} ${Utils.htmlEscape(toolName)}</span><span class="tool-result">${Utils.htmlEscape(result.slice(0, 200))}</span>`
    this.messagesEl.appendChild(div)
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight
  },

  _addConfirmCard(data) {
    this._currentPendingId = data.pendingId
    const div = document.createElement('div')
    div.className = 'msg agent-confirm'
    div.innerHTML = `
      <span class="tool-label">⚠ 确认工具</span>
      <span class="tool-name">${Utils.htmlEscape(data.toolName || '')}</span>
      <span class="tool-risk">${Utils.htmlEscape(data.risk || '该工具需要确认后执行。')}</span>
      <span class="tool-args">${Utils.htmlEscape(data.argsSummary || '')}</span>
      <div class="confirm-actions">
        <button class="confirm-btn ok" id="agent-confirm-ok">允许</button>
        <button class="confirm-btn no" id="agent-confirm-no">拒绝</button>
      </div>`
    this.messagesEl.appendChild(div)

    div.querySelector('#agent-confirm-ok').addEventListener('click', () => {
      this._respondConfirm(true, data.pendingId)
      div.querySelector('.confirm-actions').innerHTML = '<span class="confirm-done">已允许，执行中...</span>'
    })
    div.querySelector('#agent-confirm-no').addEventListener('click', () => {
      this._respondConfirm(false, data.pendingId)
      div.querySelector('.confirm-actions').innerHTML = '<span class="confirm-done">已拒绝</span>'
    })

    this.messagesEl.scrollTop = this.messagesEl.scrollHeight
  },

  _respondConfirm(approve, pendingId) {
    if (!window.deskPetAPI) return
    if (approve) {
      window.deskPetAPI.confirmAgentTool(pendingId)
    } else if (window.deskPetAPI.rejectAgentTool) {
      window.deskPetAPI.rejectAgentTool(pendingId)
    }
  },

  _appendStreamChunk(chunk) {
    if (!this._streamMsg) {
      this._streamMsg = document.createElement('div')
      this._streamMsg.className = 'msg ai'
      const textSpan = document.createElement('span')
      this._streamSpan = textSpan
      this._streamMsg.appendChild(textSpan)
      this.messagesEl.appendChild(this._streamMsg)
      this.messagesEl.scrollTop = this.messagesEl.scrollHeight
    }
    if (this._streamSpan) this._streamSpan.textContent += chunk
  },

  _finalizeStream(fullText) {
    if (this._streamSpan) this._streamSpan.textContent = fullText
    this._streamMsg = null
    this._streamSpan = null
  },

  _send(text) {
    if (this.isWaiting) return

    const content = text || this.inputEl.value.trim()
    const imageIds = this.attachments.map(item => item.id).filter(Boolean)
    if (!content && imageIds.length) this.inputEl.value = '这张图是什么？'
    const finalContent = content || this.inputEl.value.trim()
    if (!finalContent) return

    this.inputEl.value = ''
    this._streamMsg = null
    this._streamSpan = null

    const isAgent = finalContent.startsWith(AGENT_PREFIX)
    const agentText = isAgent ? finalContent.slice(AGENT_PREFIX.length).trim() : finalContent
    const userText = isAgent ? finalContent : finalContent
    const sendOptions = imageIds.length ? { imageIds, includeRecentImage: true } : {}
    const sentAttachments = this.attachments.slice()
    this.attachments = []
    this._renderAttachments()

    this._addMessage('user', userText)
    this.isWaiting = true
    this._updateWaiting()

    if (isAgent && window.deskPetAPI) {
      if (window.Pet) window.Pet.setState('working')
      window.deskPetAPI.sendAgentTask(agentText, sendOptions).then(result => {
        if (result && result.error) {
          this._addMessage('error', result.error)
          this.isWaiting = false
          if (window.Pet) window.Pet.setState('error', { duration: 2500 })
          this._updateWaiting()
        } else if (result && result.pendingId) {
          this._addMessage('ai', `需要确认工具操作（ID: ${result.pendingId.slice(0, 8)}）`)
        }
      }).catch(err => {
        this._addMessage('error', err.message)
        this.isWaiting = false
        if (window.Pet) window.Pet.setState('error', { duration: 2500 })
        this._updateWaiting()
      })
    } else if (window.deskPetAPI) {
      if (window.Pet) window.Pet.setState(finalContent.includes('联网') ? 'searching' : 'thinking')
      window.deskPetAPI.sendChat(finalContent, sendOptions).then(result => {
        if (result && result.error) {
          this._addMessage('error', result.error)
          this.isWaiting = false
          if (window.Pet) window.Pet.setState('error', { duration: 2500 })
          this._updateWaiting()
        }
      }).catch(err => {
        this._addMessage('error', err.message)
        this.isWaiting = false
        if (window.Pet) window.Pet.setState('error', { duration: 2500 })
        this._updateWaiting()
      })
    }
  },

  _pickImageFile() {
    if (!window.deskPetAPI || !window.deskPetAPI.pickImageFile) return
    window.deskPetAPI.pickImageFile().then(result => {
      const file = result?.files?.[0]
      if (!file) return
      return window.deskPetAPI.saveImageFile(file, { source: 'file' }).then(saved => {
        if (!saved?.success) {
          this._addMessage('error', saved?.error || '图片保存失败')
          return
        }
        this._addAttachment(saved.item)
      })
    }).catch(err => this._addMessage('error', err.message))
  },

  _handleDroppedFiles(files) {
    const list = Array.from(files || [])
    const image = list.find(file => /^image\//i.test(file.type || '') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name || ''))
    if (!image) return
    if (image.path && window.deskPetAPI?.saveImageFile) {
      window.deskPetAPI.saveImageFile(image.path, { source: 'drop', name: image.name }).then(saved => {
        if (saved?.success) this._addAttachment(saved.item)
        else this._addMessage('error', saved?.error || '图片保存失败')
      }).catch(err => this._addMessage('error', err.message))
      return
    }
    this._saveImageBlob(image, { source: 'drop', name: image.name })
  },

  _saveImageBlob(blob, meta = {}) {
    if (!window.deskPetAPI || !window.deskPetAPI.saveImageDataUrl) return
    const reader = new FileReader()
    reader.onload = () => {
      window.deskPetAPI.saveImageDataUrl(reader.result, meta).then(saved => {
        if (saved?.success) this._addAttachment(saved.item)
        else this._addMessage('error', saved?.error || '图片保存失败')
      }).catch(err => this._addMessage('error', err.message))
    }
    reader.onerror = () => this._addMessage('error', '读取图片失败')
    reader.readAsDataURL(blob)
  },

  _addAttachment(item) {
    if (!item || !item.id) return
    this.attachments = [item, ...this.attachments.filter(x => x.id !== item.id)].slice(0, 4)
    this._renderAttachments()
    if (!this.inputEl.value.trim()) this.inputEl.value = '这张图是什么？'
    this.inputEl.focus()
  },

  _renderAttachments() {
    if (!this.attachmentEl) return
    this.attachmentEl.innerHTML = ''
    if (!this.attachments.length) {
      this.attachmentEl.classList.remove('show')
      return
    }
    this.attachmentEl.classList.add('show')
    this.attachments.forEach(item => {
      const chip = document.createElement('div')
      chip.className = 'chat-attachment'
      chip.innerHTML = `<span>▧ ${Utils.htmlEscape(item.name || item.filename || item.id)}</span><button title="移除">×</button>`
      chip.querySelector('button').addEventListener('click', () => {
        this.attachments = this.attachments.filter(x => x.id !== item.id)
        this._renderAttachments()
      })
      this.attachmentEl.appendChild(chip)
    })
  },

  _ensureImagesAnalyzed(items, question) {
    if (!window.deskPetAPI || !window.deskPetAPI.analyzeImage) return
    items.forEach(item => {
      if (!item?.id || item.analysis) return
      window.deskPetAPI.analyzeImage(item.id, question || '这张图是什么？').then(result => {
        if (result?.success && result.text) return
        if (result?.error) this._addMessage('error', `图片未能分析：${result.error}`)
      }).catch(err => this._addMessage('error', `图片未能分析：${err.message}`))
    })
  },

  _captureScreenNow() {
    if (!window.deskPetAPI || !window.deskPetAPI.captureScreenNow) return
    const question = this.inputEl.value.trim() || '刚才屏幕上是什么？'
    this._addMessage('user', '分析当前屏幕')
    this.isWaiting = true
    this._updateWaiting()
    window.deskPetAPI.captureScreenNow(question).then(result => {
      this.isWaiting = false
      this._updateWaiting()
      if (result?.success) {
        this._addMessage('ai', result.text || '屏幕分析完成。')
        if (result.item) this._addAttachment(result.item)
      } else {
        this._addMessage('error', result?.error || '屏幕分析失败')
      }
    }).catch(err => {
      this.isWaiting = false
      this._updateWaiting()
      this._addMessage('error', err.message)
    })
  },

  _toggleMicInput() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      this._addMessage('error', '当前环境不支持麦克风语音识别。')
      return
    }
    if (this._recognition) {
      try { this._recognition.stop() } catch {}
      this._recognition = null
      this.micEl.classList.remove('active')
      return
    }
    const rec = new SpeechRecognition()
    rec.lang = 'zh-CN'
    rec.interimResults = true
    rec.continuous = false
    rec.onstart = () => {
      this.micEl.classList.add('active')
      this.inputEl.placeholder = '正在听...'
      if (window.Pet) window.Pet.setState('listening')
    }
    rec.onresult = (event) => {
      let text = ''
      for (let i = event.resultIndex; i < event.results.length; i++) text += event.results[i][0].transcript
      this.inputEl.value = text.trim()
    }
    rec.onerror = (event) => {
      this._addMessage('error', `语音识别失败：${event.error || 'unknown'}`)
    }
    rec.onend = () => {
      this.micEl.classList.remove('active')
      this.inputEl.placeholder = '和莲莲说话...'
      this._recognition = null
      if (window.Pet) window.Pet.setState('idle')
    }
    this._recognition = rec
    rec.start()
  },

  _pickAudioFile() {
    if (!window.deskPetAPI || !window.deskPetAPI.pickAudioFile) return
    window.deskPetAPI.pickAudioFile().then(result => {
      const file = result?.files?.[0]
      if (!file) return
      this._addMessage('user', '转写音频文件')
      this.isWaiting = true
      this._updateWaiting()
      return window.deskPetAPI.transcribeAudioFile(file).then(stt => {
        this.isWaiting = false
        this._updateWaiting()
        if (stt?.success && stt.text) {
          this.inputEl.value = stt.text
          this.inputEl.focus()
        } else {
          this._addMessage('error', stt?.error || '音频转写失败')
        }
      })
    }).catch(err => {
      this.isWaiting = false
      this._updateWaiting()
      this._addMessage('error', err.message)
    })
  },

  _addMessage(role, content) {
    const div = document.createElement('div')
    div.className = `msg ${role}`

    if (role === 'error') {
      div.textContent = content
    } else {
      const text = `${role === 'user' ? '你' : '莲莲'}: ${content}`
      const textSpan = document.createElement('span')
      textSpan.textContent = text
      div.appendChild(textSpan)

      if (role === 'ai') {
        const speakBtn = document.createElement('span')
        speakBtn.className = 'speak-btn'
        speakBtn.textContent = ' 🔊'
        speakBtn.title = '朗读'
        speakBtn.addEventListener('click', (e) => {
          e.stopPropagation()
          if (window.Pet) window.Pet.setState('speaking', { duration: 4000 })
          if (window.deskPetAPI) window.deskPetAPI.speakTTS(content).finally(() => {
            if (window.Pet) window.Pet.setState('idle')
          })
        })
        div.appendChild(speakBtn)
      }
    }

    const time = document.createElement('div')
    time.className = 'time'
    time.textContent = Utils.formatTime(Date.now())
    div.appendChild(time)

    this.messagesEl.appendChild(div)
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight
  },

  _updateWaiting() {
    let el = document.getElementById('chat-waiting')
    if (this.isWaiting) {
      if (!el) {
        el = document.createElement('div')
        el.id = 'chat-waiting'
        el.textContent = '莲莲正在思考...'
        this.messagesEl.appendChild(el)
      }
    } else {
      if (el) el.remove()
      if (window.Pet && !['sleeping', 'offline', 'error', 'proud'].includes(window.Pet.state)) window.Pet.setState('idle')
    }
    this.sendEl.disabled = this.isWaiting
  },

  open() {
    if (this.isOpen) return
    DebugPanel.close()
    this.isOpen = true
    this.el.classList.add('open')
    if (window.deskPetAPI) {
      window.deskPetAPI.resizePet(CHAT_WIDTH, CHAT_HEIGHT)
    }
    this.inputEl.focus()
  },

  close() {
    if (!this.isOpen) return
    this.isOpen = false
    this.el.classList.remove('open')
    if (window.deskPetAPI) window.deskPetAPI.resizePet(PET_WIDTH, PET_HEIGHT)
  },

  toggle() {
    if (this.isOpen) this.close()
    else this.open()
  },

  destroy() {
    this.cleanupFns.forEach(fn => fn())
    this.cleanupFns = []
    if (this.el && this.el.parentNode) this.el.parentNode.removeChild(this.el)
  },
}
