const SW_PROVIDERS = {
  opencode: { name: 'OpenCode Go', models: ['deepseek-v4-flash', 'deepseek-v4-pro', 'glm-5', 'glm-5.1', 'kimi-k2.5', 'qwen3.5-plus', 'qwen3.6-plus'] },
  deepseek: { name: 'DeepSeek 官方', models: ['deepseek-chat', 'deepseek-v4-flash', 'deepseek-v4-pro'] },
  dashscope: { name: '阿里云', models: ['qwen3.5-plus', 'qwen3.6-plus', 'qwen-turbo'] },
  glm: { name: '智谱GLM', models: ['glm-4.6v-flash'] },
}

const SetupWizard = {
  el: null, isOpen: false, step: 0, api: null,
  _pendingKey: '',
  botDataAvailable: false, botImportPreview: null, cleanupFns: [],

  init() {
    this.api = window.deskPetAPI
  },

  _buildHTML() {
    const el = document.createElement('div')
    el.id = 'setup-wizard'
    el.innerHTML = `
      <div id="sw-header">
        <span class="title">🪷 欢迎使用莲莲桌宠</span>
        <span class="skip-btn" id="sw-skip">以后再说</span>
      </div>
      <div id="sw-steps">
        <span class="sw-step-dot active" data-s="0"></span>
        <span class="sw-step-dot" data-s="1"></span>
        <span class="sw-step-dot" data-s="2"></span>
      </div>
      <div id="sw-body">
        <div class="sw-page active" id="sw-page-0">
          <div class="sw-title">第一步：配置 API Key</div>
          <div class="sw-desc">输入你的 AI 供应商 API Key。桌宠需要这个才能和你聊天。</div>
          <input class="sw-input" id="sw-api-key" type="password" placeholder="输入 API Key" />
          <div id="sw-import-area" style="display:none">
            <div class="sw-desc" id="sw-import-desc" style="margin-top:8px">检测到莲莲Bot的数据目录，可先复制人格、配置和语音资产。</div>
            <div class="sw-import-list" id="sw-import-list"></div>
            <button class="sw-import-btn" id="sw-import-bot">从莲莲Bot导入所选项目</button>
          </div>
        </div>
        <div class="sw-page" id="sw-page-1">
          <div class="sw-title">第二步：选择模型</div>
          <div class="sw-desc">选择默认的 AI 供应商和模型。</div>
          <select class="sw-select" id="sw-provider"></select>
          <div style="height:8px"></div>
          <select class="sw-select" id="sw-model"></select>
        </div>
        <div class="sw-page" id="sw-page-2">
          <div class="sw-title">🎉 配置完成！</div>
          <div class="sw-desc">你已经完成了基本配置，现在可以开始和莲莲聊天了。<br/>其他设置可以在控制面板里随时调整。</div>
          <div style="color:#39C5BB;font-size:13px;margin-top:8px">点击「开始使用」打开聊天浮层</div>
        </div>
      </div>
      <div id="sw-footer">
        <button class="sw-btn back" id="sw-prev" style="visibility:hidden">上一步</button>
        <span id="sw-error" style="color:#EF4444;font-size:12px;flex:1;text-align:center"></span>
        <button class="sw-btn primary" id="sw-next">下一步</button>
      </div>
    `
    document.body.appendChild(el)
    this._cacheDOM()
    this._setupEvents()
    this._buildProviders()
  },

  _cacheDOM() {
    this.el = document.getElementById('setup-wizard')
    this.pages = [0, 1, 2].map(i => document.getElementById('sw-page-' + i))
    this.dots = this.el.querySelectorAll('.sw-step-dot')
    this.keyInput = document.getElementById('sw-api-key')
    this.importArea = document.getElementById('sw-import-area')
    this.importDesc = document.getElementById('sw-import-desc')
    this.importList = document.getElementById('sw-import-list')
    this.importBtn = document.getElementById('sw-import-bot')
    this.providerSelect = document.getElementById('sw-provider')
    this.modelSelect = document.getElementById('sw-model')
    this.prevBtn = document.getElementById('sw-prev')
    this.nextBtn = document.getElementById('sw-next')
    this.errorEl = document.getElementById('sw-error')
  },

  _setupEvents() {
    document.getElementById('sw-skip').addEventListener('click', () => this.close())
    this.importBtn.addEventListener('click', () => this._importFromBot())
    this.prevBtn.addEventListener('click', () => this._goTo(this.step - 1))
    this.nextBtn.addEventListener('click', () => this._onNext())
    this.providerSelect.addEventListener('change', () => this._buildModels())
  },

  _buildProviders() {
    this.providerSelect.innerHTML = ''
    for (const [k, v] of Object.entries(SW_PROVIDERS)) {
      const o = document.createElement('option'); o.value = k; o.textContent = v.name
      this.providerSelect.appendChild(o)
    }
    this._buildModels()
  },

  _buildModels() {
    const provider = this.providerSelect.value
    const models = SW_PROVIDERS[provider]?.models || []
    this.modelSelect.innerHTML = ''
    for (const m of models) {
      const o = document.createElement('option'); o.value = m; o.textContent = m
      this.modelSelect.appendChild(o)
    }
  },

  _goTo(step) {
    this.step = step
    this.errorEl.textContent = ''
    this.pages.forEach((p, i) => p.classList.toggle('active', i === step))
    this.dots.forEach((d, i) => {
      d.classList.toggle('active', i === step)
      d.classList.toggle('done', i < step)
    })
    this.prevBtn.style.visibility = step === 0 ? 'hidden' : 'visible'
    this.nextBtn.textContent = step === 2 ? '开始使用 🎉' : '下一步'
  },

  async _onNext() {
    this.errorEl.textContent = ''

    if (this.step === 0) {
      const key = this.keyInput.value.trim()
      if (!key) { this.errorEl.textContent = '请输入 API Key，或点击「以后再说」跳过'; return }
      this._pendingKey = key
      this._goTo(1)
    } else if (this.step === 1) {
      const provider = this.providerSelect.value
      if (this.api && this._pendingKey) {
        await this.api.saveApiKey(provider, this._pendingKey)
        await this.api.setConfig('ai.model', this.modelSelect.value)
        this._pendingKey = ''
      }
      this._goTo(2)
    } else if (this.step === 2) {
      this.close()
      if (typeof ChatOverlay !== 'undefined') ChatOverlay.open()
    }
  },

  async _importFromBot() {
    if (!this.api) return
    const include = {}
    if (this.importList) {
      this.importList.querySelectorAll('input[type="checkbox"]').forEach(input => {
        include[input.dataset.category] = input.checked
      })
    }
    if ((include.apiKeys || include.memory) && !confirm('你勾选了敏感项目。确认复制 API Key 或记忆到桌宠本地 data？')) return
    this.importBtn.textContent = '导入中...'
    this.importBtn.disabled = true
    try {
      const result = this.api.importBotDataWithOptions
        ? await this.api.importBotDataWithOptions({ include })
        : await this.api.importBotData()
      if (result && result.success) {
        this.importBtn.textContent = '导入成功'
        this._goTo(1)
      } else {
        this.importBtn.textContent = '导入失败，请手动复制 data/ 目录'
        this.importBtn.disabled = false
      }
    } catch {
      this.importBtn.textContent = '导入失败，请手动复制 data/ 目录'
      this.importBtn.disabled = false
    }
  },

  _renderBotImportPreview(preview) {
    if (!this.importArea || !this.importList) return
    if (!preview?.available) {
      this.importArea.style.display = 'none'
      return
    }
    this.importArea.style.display = 'block'
    this.importList.innerHTML = ''
    const categories = preview.categories || []
    const active = categories.filter(c => c.available).length
    this.importDesc.textContent = `检测到 ${active} 类可导入项目，敏感项默认不会复制。`
    categories.forEach(cat => {
      const row = document.createElement('label')
      row.className = `sw-import-row ${cat.available ? '' : 'disabled'}`
      const checked = cat.available && cat.defaultSelected ? 'checked' : ''
      const disabled = cat.available ? '' : 'disabled'
      row.innerHTML = `
        <input type="checkbox" data-category="${cat.id}" ${checked} ${disabled}>
        <span>${cat.label}</span>
        <em>${cat.count || 0}</em>
        ${cat.sensitive ? '<strong>敏感</strong>' : ''}`
      this.importList.appendChild(row)
    })
  },

  open() {
    if (this.isOpen) return
    this._buildHTML()
    this.isOpen = true
    this.el.classList.add('open')
    if (this.api) this.api.resizePet(460, 360)
    this._goTo(0)
    if (this.botDataAvailable) {
      if (this.api && this.api.previewBotImport) {
        this.api.previewBotImport().then(preview => this._renderBotImportPreview(preview)).catch(() => {})
      } else {
        document.getElementById('sw-import-area').style.display = 'block'
      }
    }
  },

  close() {
    if (this.api && this.isOpen) this.api.resizePet(140, 160)
    if (this.el && this.el.parentNode) {
      this.el.parentNode.removeChild(this.el)
      this.el = null
    }
    this.isOpen = false
  },

  destroy() {
    this.cleanupFns.forEach(fn => fn()); this.cleanupFns = []
  },
}
