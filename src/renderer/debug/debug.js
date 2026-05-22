const DEBUG_WIDTH = 340
const DEBUG_HEIGHT = 360

const DebugPanel = {
  el: null,
  logEl: null,
  isOpen: false,
  _origConsole: {},
  _logs: [],
  _maxLogs: 200,
  cleanupFns: [],

  init() {
    this._buildHTML()
    this._cacheDOM()
    this._interceptConsole()
    this._setupEvents()
  },

  _buildHTML() {
    const el = document.createElement('div')
    el.id = 'debug-panel'
    el.innerHTML = `
      <div id="debug-header">
        <span class="title">⊞ 日志</span>
        <span class="close-btn" id="debug-close">✕</span>
      </div>
      <div id="debug-logs"></div>
    `
    document.body.appendChild(el)
  },

  _cacheDOM() {
    this.el = document.getElementById('debug-panel')
    this.logEl = document.getElementById('debug-logs')
  },

  _interceptConsole() {
    const types = ['log', 'warn', 'error']
    for (const type of types) {
      this._origConsole[type] = console[type]
      console[type] = (...args) => {
        this._origConsole[type].apply(console, args)
        this._addLog(type, args.map(a => {
          try { return typeof a === 'object' ? JSON.stringify(a, null, 1) : String(a) } catch { return String(a) }
        }).join(' '))
      }
    }
  },

  _addLog(level, text) {
    this._logs.push({ level, text, time: Date.now() })
    if (this._logs.length > this._maxLogs) this._logs.shift()
    if (!this.isOpen) return

    const div = document.createElement('div')
    div.className = `debug-line ${level}`
    div.textContent = `[${new Date().toLocaleTimeString()}] ${text}`
    this.logEl.appendChild(div)
    this.logEl.scrollTop = this.logEl.scrollHeight
  },

  _setupEvents() {
    document.getElementById('debug-close').addEventListener('click', () => this.close())

    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.shiftKey && e.key === 'D') {
        e.preventDefault()
        this.toggle()
      }
    })
  },

  _replay() {
    this.logEl.innerHTML = ''
    for (const log of this._logs) {
      const div = document.createElement('div')
      div.className = `debug-line ${log.level}`
      div.textContent = `[${new Date(log.time).toLocaleTimeString()}] ${log.text}`
      this.logEl.appendChild(div)
    }
    this.logEl.scrollTop = this.logEl.scrollHeight
  },

  open() {
    if (this.isOpen) return
    ChatOverlay.close()
    this.isOpen = true
    this.el.classList.add('open')
    if (window.deskPetAPI) window.deskPetAPI.resizePet(DEBUG_WIDTH, DEBUG_HEIGHT)
    this._replay()
  },

  close() {
    if (!this.isOpen) return
    this.isOpen = false
    this.el.classList.remove('open')
    if (window.deskPetAPI) window.deskPetAPI.resizePet(140, 160)
  },

  toggle() {
    if (this.isOpen) this.close()
    else this.open()
  },

  destroy() {
    for (const type of ['log', 'warn', 'error']) {
      console[type] = this._origConsole[type] || console[type]
    }
    if (this.el && this.el.parentNode) this.el.parentNode.removeChild(this.el)
  },
}
