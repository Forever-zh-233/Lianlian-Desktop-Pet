const Renderer = {
  cleanups: [],

  init() {
    try {
      Pet.init()
      ChatOverlay.init()
      DebugPanel.init()
      ControlPanel.init()
      SetupWizard.init()
      this._setupIPC()
      setTimeout(async () => {
        if (window.deskPetAPI) {
          const result = await window.deskPetAPI.checkFirstRun()
          if (result && result.firstRun) {
            SetupWizard.botDataAvailable = !!result.botDataAvailable
            SetupWizard.open()
          }
        }
        Pet.speak('盯——', 1500)
      }, 800)
    } catch (err) {
      console.error('Renderer.init failed:', err.message)
    }
  },

  _setupIPC() {
    if (!window.deskPetAPI) return

    const cleanup = window.deskPetAPI.onPetEvent((event, data) => {
      switch (event) {

        case 'state':
          Pet.setState(data?.state)
          break

        case 'bubble':
          Pet.speak(data?.text || '', data?.duration || 3000)
          break

        case 'action':
          Pet.doAction(data?.action || 'blink')
          break

        case 'phrase':
          Pet.speak(data?.text || '', data?.duration || 3000)
          Pet.doAction('emphasize')
          break

        case 'clickthrough':
          Pet.el.classList.toggle('passthrough', data === true)
          break

        case 'open-chat':
          DebugPanel.close()
          ControlPanel.close()
          ChatOverlay.open()
          break

        case 'open-agent-input':
          DebugPanel.close()
          ControlPanel.close()
          ChatOverlay.open()
          ChatOverlay.inputEl.value = '/agent '
          ChatOverlay.inputEl.focus()
          Pet.setState('working', { duration: 1200 })
          break

        case 'open-control-panel':
          DebugPanel.close()
          ChatOverlay.close()
          ControlPanel.toggle()
          break

        case 'chat-message':
          if (data?.text) {
            Pet.setState('newmsg')
            ChatOverlay.open()
            ChatOverlay._addMessage('ai', data.text)
          }
          break

        case 'bot-status':
          Pet.setState(data?.connected ? 'idle' : 'offline')
          break

        case 'reminder-fired':
          Pet.speak(data?.text || '提醒时间到', 8000)
          Pet.doAction(data?.type === 'pomodoro' ? 'proud' : 'surprise')
          break
      }
    })

    this.cleanups.push(cleanup)

    this._setupQuickDoubleClick()

    window.addEventListener('beforeunload', () => this.destroy())
  },

  _setupQuickDoubleClick() {
    let clickTimer = null
    Pet.el.addEventListener('click', () => {
      if (clickTimer) {
        clearTimeout(clickTimer)
        clickTimer = null
        DebugPanel.close()
        ControlPanel.close()
        ChatOverlay.toggle()
      } else {
        clickTimer = setTimeout(() => {
          clickTimer = null
          Pet.speak(Utils.randomItem(Pet.phrases))
          Pet.doAction('emphasize')
        }, 300)
      }
    })
  },

  destroy() {
    Pet.destroy()
    ChatOverlay.destroy()
    ControlPanel.destroy()
    DebugPanel.destroy()
    SetupWizard.destroy()
    for (const cleanup of this.cleanups) {
      if (typeof cleanup === 'function') cleanup()
    }
    this.cleanups = []
  },
}

document.addEventListener('DOMContentLoaded', () => Renderer.init())
