const Pet = {
  el: null,
  indicator: null,
  bubble: null,
  state: 'idle',
  actionTimer: null,
  phraseTimer: null,
  bubbleTimer: null,
  stateTimer: null,
  sleepTimer: null,
  walkTimer: null,
  isDragging: false,
  bubbleEnabled: true,
  walkEnabled: true,
  edgeSnap: true,
  sleepAfterMinutes: 20,
  lastActivityAt: Date.now(),
  assetPack: null,

  phrases: [
    '盯——', '嗯？', '好无聊啊……', '你终于来了',
    '看我干嘛', '戳我干嘛', 'zzZZ', '今天天气不错',
    '不想上班……', '喂——', '有事吗', '……',
    '哈？', '(´･_･`)', '(｀∀´)Ψ', '干嘛啦',
    '我要睡觉了', '你忙完了？', '别戳了喂！', '哼！',
    '嘿嘿', '唔…', '？？？', '好困…',
    '你再戳我我就生气了', '(:3 」∠)', '_(:3」∠)_',
    '(￣▽￣)~*', '（＞д＜）',
  ],

  init() {
    try {
      this.el = document.getElementById('pet')
      this.indicator = document.getElementById('indicator')
      this.bubble = document.getElementById('bubble')

      if (!this.el) { throw new Error('#pet not found') }
      if (!this.indicator) { throw new Error('#indicator not found') }
      if (!this.bubble) { throw new Error('#bubble not found') }

      this._setupDrag()
      this._setupContextMenu()
      this._setupConfigListener()
      this._setupWakeListeners()
      this.startAutoAnimations()
    } catch (err) {
      console.error('Pet.init failed:', err.message)
    }
  },

  // ===== 拖拽 =====

  _setupDrag() {
    let isDragging = false
    let dragStartX = 0, dragStartY = 0
    let winX = 0, winY = 0

    this.el.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return
      isDragging = true
      dragStartX = e.screenX
      dragStartY = e.screenY
      this.el.classList.add('dragging')

      if (window.deskPetAPI) {
        window.deskPetAPI.getPosition().then((pos) => {
          winX = pos.x
          winY = pos.y
        })
      }
    })

    document.addEventListener('mousemove', (e) => {
      if (!isDragging) return
      const dx = e.screenX - dragStartX
      const dy = e.screenY - dragStartY
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
        if (window.deskPetAPI) {
          window.deskPetAPI.movePet(winX + dx, winY + dy)
        }
      }
    })

    document.addEventListener('mouseup', () => {
      if (isDragging) {
        isDragging = false
        this.el.classList.remove('dragging')
        this.doAction('drop')
        this.touch()
        if (this.edgeSnap && window.deskPetAPI?.snapPetToEdge) {
          window.deskPetAPI.snapPetToEdge()
        }
      }
    })
  },

  _setupContextMenu() {
    document.addEventListener('contextmenu', (e) => {
      e.preventDefault()
      try {
        if (window.deskPetAPI) {
          window.deskPetAPI.petMenu()
        } else {
          this.speak('IPC 未就绪')
        }
      } catch (err) {
        this.speak('右键错误: ' + err.message)
      }
    })
  },

  // ===== 核心方法 =====

  speak(text, duration) {
    this.touch()
    if (this.bubbleTimer) clearTimeout(this.bubbleTimer)
    this.bubble.textContent = text
    this.bubble.classList.add('show')
    this.bubbleTimer = setTimeout(() => {
      this.bubble.classList.remove('show')
      this.bubbleTimer = null
    }, duration || 3000)
  },

  doAction(action) {
    const classes = ['do-shake', 'do-emphasize', 'do-tilt', 'do-blink', 'do-walk', 'do-sleep', 'do-surprise', 'do-proud', 'do-snap', 'do-drop']
    this.el.classList.remove(...classes)
    void this.el.offsetWidth
    this.el.classList.add('do-' + action)
    const durations = { shake: 350, emphasize: 350, tilt: 400, blink: 150, walk: 900, sleep: 900, surprise: 450, proud: 700, snap: 420, drop: 450 }
    setTimeout(() => this.el.classList.remove('do-' + action), durations[action] || 300)
  },

  setState(state, options = {}) {
    this.state = state || 'idle'
    const validStates = ['idle', 'thinking', 'listening', 'speaking', 'searching', 'working', 'sleeping', 'error', 'newmsg', 'offline', 'proud']
    const stateClasses = validStates.map(s => 'state-' + s)
    this.el.classList.remove(...stateClasses)
    this.indicator.className = ''
    const stateAsset = this._resolveStateAsset(this.state)
    if (stateAsset) this.el.style.backgroundImage = `url("${stateAsset}")`
    if (this.stateTimer) {
      clearTimeout(this.stateTimer)
      this.stateTimer = null
    }

    if (state === 'thinking') {
      this.el.classList.add('state-thinking')
      this.indicator.classList.add('thinking')
    } else if (state === 'listening') {
      this.el.classList.add('state-listening')
      this.indicator.classList.add('listening')
    } else if (state === 'speaking') {
      this.el.classList.add('state-speaking')
      this.indicator.classList.add('speaking')
    } else if (state === 'searching') {
      this.el.classList.add('state-searching')
      this.indicator.classList.add('searching')
    } else if (state === 'working') {
      this.el.classList.add('state-working')
      this.indicator.classList.add('working')
    } else if (state === 'sleeping') {
      this.el.classList.add('state-sleeping')
      this.indicator.classList.add('sleeping')
    } else if (state === 'newmsg') {
      this.el.classList.add('state-newmsg')
      this.indicator.classList.add('newmsg')
      this.speak('有新消息')
    } else if (state === 'offline') {
      this.el.classList.add('state-offline')
      this.indicator.classList.add('offline')
    } else if (state === 'error') {
      this.el.classList.add('state-error')
      this.indicator.classList.add('error')
    } else if (state === 'proud') {
      this.el.classList.add('state-proud')
      this.indicator.classList.add('proud')
    } else {
      this.el.classList.add('state-idle')
      this.indicator.classList.add('idle')
    }

    if (!['sleeping', 'offline'].includes(state)) this.touch({ silent: true })
    if (options.duration) {
      this.stateTimer = setTimeout(() => this.setState('idle'), options.duration)
    }
  },

  touch(options = {}) {
    this.lastActivityAt = Date.now()
    if (!options.silent && this.state === 'sleeping') {
      this.setState('idle')
      this.doAction('surprise')
      this.speak('醒了醒了', 1800)
    }
  },

  // ===== 随机动作 =====

  randomAction() {
    if (this.state === 'sleeping') {
      this.doAction('sleep')
      return
    }
    const actions = this.walkEnabled
      ? ['blink', 'tilt', 'shake', 'walk', 'tilt', 'blink', 'emphasize', 'blink']
      : ['blink', 'tilt', 'shake', 'blink', 'tilt', 'blink', 'emphasize', 'blink']
    this.doAction(Utils.randomItem(actions))
  },

  randomSpeak() {
    if (!this.bubbleEnabled) return
    if (Math.random() < 0.35) {
      this.speak(Utils.randomItem(this.phrases), 2500)
    }
  },

  // ===== 配置监听（接收 IPC 配置更新） =====

  _setupConfigListener() {
    if (!window.deskPetAPI) return

    window.deskPetAPI.getConfig('behavior.bubbleEnabled').then(v => {
      this.bubbleEnabled = v !== false
    }).catch(() => {})
    window.deskPetAPI.getDesktopExperience?.().then(config => this.applyExperienceConfig(config)).catch(() => {})

    const cleanup = window.deskPetAPI.onPetEvent((event, data) => {
      if (event === 'config-update' && data?.key === 'behavior.bubbleEnabled') {
        this.bubbleEnabled = data.value !== false
      }
      if (event === 'desktop-experience') {
        this.applyExperienceConfig(data)
      }
    })
    this._configCleanup = cleanup
  },

  applyExperienceConfig(config = {}) {
    this.bubbleEnabled = config.bubbleEnabled !== false
    this.walkEnabled = config.walkEnabled !== false
    this.edgeSnap = config.edgeSnap !== false
    this.sleepAfterMinutes = Math.max(1, parseInt(config.sleepAfterMinutes, 10) || 20)
    this.assetPack = config.assetPackResolved || null
    const assetUrl = this._resolveStateAsset(this.state) || config.assetUrl
    if (assetUrl) this.el.style.backgroundImage = `url("${assetUrl}")`
  },

  _resolveStateAsset(state) {
    if (!this.assetPack) return ''
    return this.assetPack.states?.[state] || this.assetPack.idleUrl || ''
  },

  _setupWakeListeners() {
    document.addEventListener('mousemove', () => this.touch({ silent: true }))
    document.addEventListener('keydown', () => this.touch({ silent: true }))
  },

  // ===== 自动定时器 =====

  startAutoAnimations() {
    this.actionTimer = setInterval(() => {
      if (this.state !== 'offline') this.randomAction()
    }, 8000 + Math.random() * 12000)

    this.phraseTimer = setInterval(() => {
      if (this.state !== 'offline') this.randomSpeak()
    }, 25000 + Math.random() * 35000)

    this.sleepTimer = setInterval(() => {
      if (['offline', 'thinking', 'working', 'speaking', 'listening', 'searching'].includes(this.state)) return
      const idleMs = Date.now() - this.lastActivityAt
      if (idleMs > this.sleepAfterMinutes * 60000 && this.state !== 'sleeping') {
        this.setState('sleeping')
        this.doAction('sleep')
      }
    }, 30000)
  },

  // ===== 清理 =====

  destroy() {
    if (this.actionTimer) clearInterval(this.actionTimer)
    if (this.phraseTimer) clearInterval(this.phraseTimer)
    if (this.sleepTimer) clearInterval(this.sleepTimer)
    if (this.walkTimer) clearInterval(this.walkTimer)
    if (this.bubbleTimer) clearTimeout(this.bubbleTimer)
    if (this.stateTimer) clearTimeout(this.stateTimer)
    if (this._configCleanup) this._configCleanup()
  },
}

if (typeof window !== 'undefined') {
  window.Pet = Pet
}
