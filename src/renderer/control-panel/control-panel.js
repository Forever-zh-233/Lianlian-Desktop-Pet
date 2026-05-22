const CP_PRESETS = { small: [680, 520], medium: [820, 620], large: [960, 700] }

const PROVIDERS = {
  opencode: { name: 'OpenCode Go', models: [
    { id: 'deepseek-v4-flash', name: 'DSv4' }, { id: 'deepseek-v4-pro', name: 'DSv4pro' },
    { id: 'glm-5', name: 'GLM-5' }, { id: 'glm-5.1', name: 'GLM-5.1' },
    { id: 'kimi-k2.5', name: 'Kimi K2.5' }, { id: 'kimi-k2.6', name: 'Kimi K2.6' },
    { id: 'mimo-v2-pro', name: 'MiMo-V2-Pro' }, { id: 'mimo-v2-omni', name: 'MiMo-V2-Omni' },
    { id: 'mimo-v2.5-pro', name: 'MiMo-V2.5-Pro' }, { id: 'mimo-v2.5', name: 'MiMo-V2.5' },
    { id: 'minimax-m2.7', name: 'MiniMax M2.7' }, { id: 'minimax-m2.5', name: 'MiniMax M2.5' },
    { id: 'qwen3.5-plus', name: '千问3.5' }, { id: 'qwen3.6-plus', name: '千问3.6' },
  ]},
  deepseek: { name: 'DeepSeek 官方', models: [
    { id: 'deepseek-chat', name: 'deepseek-chat' }, { id: 'deepseek-v4-flash', name: 'DSv4' }, { id: 'deepseek-v4-pro', name: 'DSv4pro' },
  ]},
  dashscope: { name: '阿里云', models: [
    { id: 'qwen3.5-plus', name: 'qwen3.5' }, { id: 'qwen3.6-plus', name: 'qwen3.6' }, { id: 'qwen-turbo', name: 'Qwen Turbo' },
  ]},
  glm: { name: '智谱GLM', models: [
    { id: 'glm-4.6v-flash', name: 'GLM 4.6' },
  ]},
  mimorium: { name: '小米 MiMo', models: [
    { id: 'mimo-v2.5', name: 'MiMo 2.5' }, { id: 'mimo-v2.5-pro', name: 'MiMo 2.5 Pro' },
  ]},
}

const ControlPanel = {
  el: null, isOpen: false, api: null, currentNav: 'model',
  connected: false, currentPersona: null, personaEdit: false,
  cleanupFns: [],

  init() {
    this.api = window.deskPetAPI
    this._buildHTML()
    this._cacheDOM()
    this._setupEvents()
    this._setupIPC()
  },

  _buildHTML() {
    const el = document.createElement('div')
    el.id = 'control-panel'
    el.innerHTML = `
      <div id="cp-nav">
        <div class="cp-title">控制面板</div>
        <div class="cp-nav-item active" data-nav="model">◈ 模型配置</div>
        <div class="cp-nav-item" data-nav="keys">◈ API Keys</div>
        <div class="cp-nav-item" data-nav="persona">◈ 人格</div>
        <div class="cp-nav-item" data-nav="agent">◈ Agent</div>
        <div class="cp-nav-item" data-nav="voice">◈ 语音</div>
        <div class="cp-nav-item" data-nav="vision">◈ 视觉</div>
        <div class="cp-nav-item" data-nav="pet">◈ 桌宠</div>
        <div class="cp-nav-item" data-nav="plugins">◈ 插件</div>
        <div class="cp-nav-item" data-nav="bot">◈ Bot 连接</div>
        <div class="cp-bottom" style="padding:0 16px"><select id="cp-size-select"><option value="small">小</option><option value="medium">中</option><option value="large" selected>大</option></select></div>
      </div>
      <div id="cp-main">
        <div id="cp-topbar">
          <span class="cp-tag" id="cp-current-tag">模型配置</span>
          <span id="cp-close">✕</span>
        </div>
        <div id="cp-body">
          <div class="cp-page active" id="cp-page-model">
            <div class="cp-card"><div class="cp-card-title">供应商 / 模型</div>
              <div class="cp-row"><span class="cp-label">供应商</span><select class="cp-select" id="cp-provider"></select></div>
              <div class="cp-row"><span class="cp-label">模型</span><select class="cp-select" id="cp-model"></select></div>
            </div>
            <div class="cp-card"><div class="cp-card-title">功能</div>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <div style="display:flex;align-items:center;gap:6px"><label class="cp-switch"><input type="checkbox" id="cp-sw-s"/><span class="sl"></span></label><span style="color:var(--text2);font-size:12px">联网搜索</span></div>
                <div style="display:flex;align-items:center;gap:6px"><label class="cp-switch"><input type="checkbox" id="cp-sw-t"/><span class="sl"></span></label><span style="color:var(--text2);font-size:12px">思考模式</span></div>
                <div style="display:flex;align-items:center;gap:6px"><label class="cp-switch"><input type="checkbox" id="cp-sw-m"/><span class="sl"></span></label><span style="color:var(--text2);font-size:12px">维护模式</span></div>
              </div>
            </div>
          </div>
          <div class="cp-page" id="cp-page-keys" style="display:none">
            <div class="cp-card"><div class="cp-card-title">API Key 列表</div><div id="cp-key-list"></div></div>
          </div>
          <div class="cp-page" id="cp-page-persona" style="display:none">
            <div class="cp-card"><div class="cp-card-title">自定义人格</div>
              <div id="cp-persona-list"></div>
              <div id="cp-persona-empty" style="color:var(--text3);font-size:13px;display:none">无自定义人格</div>
              <div id="cp-persona-edit-area" style="display:none;margin-top:12px;border-top:1px solid var(--border);padding-top:12px">
                <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px">
                  <span id="cp-persona-edit-title" style="font-size:14px;font-weight:600;color:var(--text);flex:1"></span>
                  <button class="cp-btn sm" id="cp-persona-edit-save">保存</button>
                  <button class="cp-btn sm danger" id="cp-persona-edit-delete">删除</button>
                  <button class="cp-btn sm gray" id="cp-persona-edit-cancel">取消</button>
                </div>
                <div>
                  <div style="font-size:12px;color:var(--text2);margin-bottom:4px">描述</div>
                  <input class="cp-input" id="cp-persona-edit-desc" style="max-width:none" />
                </div>
                <div style="margin-top:6px">
                  <div style="font-size:12px;color:var(--text2);margin-bottom:4px">世界观绑定</div>
                  <select class="cp-select" id="cp-persona-edit-lore" style="max-width:none"><option value="none">不绑定任何世界观</option></select>
                </div>
                <div style="margin-top:6px">
                  <div style="font-size:12px;color:var(--text2);margin-bottom:4px">内容</div>
                  <textarea id="cp-persona-edit-content" rows="8" style="width:100%;background:var(--input);border:1px solid var(--border);border-radius:8px;padding:10px;color:var(--text);font-size:13px;font-family:monospace;resize:vertical"></textarea>
                </div>
                <div class="cp-diagnostic-box" id="cp-persona-diagnostics" style="display:none"></div>
              </div>
            </div>
            <div class="cp-card">
              <div class="cp-card-title">创建新人格</div>
              <div style="display:grid;gap:12px">
                <div><div style="font-size:13px;color:var(--text2);margin-bottom:4px">名称</div><input class="cp-input" id="cp-p-new-name" placeholder="人格名称，如：新角色" style="max-width:none" /></div>
                <div><div style="font-size:13px;color:var(--text2);margin-bottom:4px">描述</div><input class="cp-input" id="cp-p-new-desc" placeholder="一句话描述" style="max-width:none" /></div>
                <div><div style="font-size:13px;color:var(--text2);margin-bottom:4px">世界观绑定</div><select class="cp-select" id="cp-p-new-lore" style="max-width:none"><option value="none">不绑定任何世界观</option></select></div>
                <div><div style="font-size:13px;color:var(--text2);margin-bottom:4px">人格内容（提示词）</div><textarea id="cp-p-new-content" rows="8" placeholder="在此编写人格的提示词..." style="width:100%;background:var(--input);border:1px solid var(--border);border-radius:8px;padding:10px 14px;color:var(--text);font-size:13px;font-family:monospace;resize:vertical"></textarea></div>
                <div><button class="cp-btn" id="cp-p-create-btn">创建人格</button><span id="cp-p-create-msg" style="margin-left:10px;font-size:13px"></span></div>
              </div>
            </div>
            <div class="cp-card">
              <div class="cp-card-title">世界观管理</div>
              <div id="cp-lore-list"></div>
              <div id="cp-lore-empty" style="color:var(--text3);font-size:13px;display:none;margin-bottom:10px">无世界观定义</div>
              <div style="border-top:1px solid var(--border);padding-top:12px;margin-top:8px">
                <div style="font-size:13px;color:var(--text2);margin-bottom:8px" id="cp-lore-form-title">创建世界观</div>
                <div style="display:grid;gap:8px">
                  <input class="cp-input" id="cp-lore-name" placeholder="世界观标识（如：my-lore）" style="max-width:none" />
                  <input class="cp-input" id="cp-lore-desc" placeholder="一句话描述" style="max-width:none" />
                  <textarea id="cp-lore-content" rows="6" placeholder="世界观设定内容..." style="width:100%;background:var(--input);border:1px solid var(--border);border-radius:8px;padding:10px;color:var(--text);font-size:13px;font-family:monospace;resize:vertical"></textarea>
                  <div style="display:flex;gap:8px"><button class="cp-btn" id="cp-lore-save">创建</button><button class="cp-btn gray" id="cp-lore-cancel" style="display:none">取消</button></div>
                  <div id="cp-lore-msg" style="font-size:13px"></div>
                </div>
              </div>
            </div>
          </div>
          <div class="cp-page" id="cp-page-plugins" style="display:none">
            <div class="cp-card"><div class="cp-card-title">插件列表</div><div id="cp-pl-list"></div></div>
          </div>
          <div class="cp-page" id="cp-page-vision" style="display:none">
            <div class="cp-card">
              <div class="cp-card-title">屏幕感知</div>
              <div class="cp-agent-status" id="cp-screen-status">读取中...</div>
              <div class="cp-row" style="margin-top:12px"><span class="cp-label">启用</span><label class="cp-switch"><input type="checkbox" id="cp-screen-enabled"><span class="sl"></span></label></div>
              <div class="cp-row"><span class="cp-label">频率</span><select class="cp-select" id="cp-screen-frequency"><option value="off">off</option><option value="low">low / 5min</option><option value="medium">medium / 2min</option><option value="high">high / 30s</option></select></div>
              <div class="cp-row"><span class="cp-label">超时ms</span><input class="cp-input" id="cp-screen-timeout" type="number" min="3000" max="60000" step="1000"></div>
              <div class="cp-import-actions">
                <button class="cp-btn sm" id="cp-screen-save">保存配置</button>
                <button class="cp-btn sm gray" id="cp-screen-now">分析当前屏幕</button>
                <span class="cp-import-msg" id="cp-screen-msg"></span>
              </div>
              <div class="cp-agent-empty" id="cp-screen-privacy" style="margin-top:10px"></div>
            </div>
            <div class="cp-card">
              <div class="cp-card-title">最近视觉记忆</div>
              <div class="cp-agent-toolbar"><button class="cp-btn sm gray" id="cp-image-refresh">刷新</button></div>
              <div id="cp-image-history" class="cp-image-history"></div>
            </div>
          </div>
          <div class="cp-page" id="cp-page-pet" style="display:none">
            <div class="cp-card">
              <div class="cp-card-title">行为</div>
              <div class="cp-agent-switches">
                <label><input type="checkbox" id="cp-pet-bubble"> 随机气泡</label>
                <label><input type="checkbox" id="cp-pet-walk"> 闲逛动作</label>
                <label><input type="checkbox" id="cp-pet-edge"> 松手贴边</label>
              </div>
              <div class="cp-agent-queue" style="grid-template-columns:repeat(3,minmax(0,1fr))">
                <label>入睡分钟 <input class="cp-input" id="cp-pet-sleep" type="number" min="1" max="240"></label>
                <label>聊天快捷键 <input class="cp-input" id="cp-pet-chat-shortcut" placeholder="CommandOrControl+Shift+L"></label>
                <label>Agent 快捷键 <input class="cp-input" id="cp-pet-agent-shortcut" placeholder="CommandOrControl+Shift+A"></label>
              </div>
              <div class="cp-row"><span class="cp-label">资产包</span><input class="cp-input" id="cp-pet-asset-dir" placeholder="可选：包含 idle.png/pet.png 的本地目录" style="max-width:none"></div>
              <div class="cp-import-actions">
                <button class="cp-btn sm" id="cp-pet-save">保存桌宠配置</button>
                <button class="cp-btn sm gray" id="cp-pet-snap">贴边</button>
                <span class="cp-import-msg" id="cp-pet-msg"></span>
              </div>
            </div>
            <div class="cp-card">
              <div class="cp-card-title">番茄钟 / 提醒</div>
              <div class="cp-agent-queue" style="grid-template-columns:repeat(3,minmax(0,1fr))">
                <label>番茄分钟 <input class="cp-input" id="cp-pomo-min" type="number" min="1" max="180"></label>
                <label>休息分钟 <input class="cp-input" id="cp-break-min" type="number" min="1" max="60"></label>
                <label>提醒分钟 <input class="cp-input" id="cp-reminder-min" type="number" min="1" max="1440" value="10"></label>
              </div>
              <div class="cp-row">
                <input class="cp-input" id="cp-reminder-text" placeholder="提醒我做什么" style="max-width:none">
                <button class="cp-btn sm" id="cp-reminder-add">添加提醒</button>
                <button class="cp-btn sm gray" id="cp-pomo-start">开始番茄钟</button>
              </div>
              <div id="cp-reminders" class="cp-reminders"></div>
            </div>
          </div>
          <div class="cp-page" id="cp-page-agent" style="display:none">
            <div class="cp-card">
              <div class="cp-card-title">Agent 状态</div>
              <div class="cp-agent-status" id="cp-agent-status">读取中...</div>
            </div>
            <div class="cp-card">
              <div class="cp-card-title">工具策略</div>
              <div class="cp-row"><span class="cp-label">危险工具</span><select class="cp-select" id="cp-agent-policy"><option value="confirm">确认</option><option value="block">禁用</option><option value="auto">自动</option></select></div>
              <div class="cp-agent-queue">
                <label>全局 <input class="cp-input" id="cp-agent-q-global" type="number" min="1" max="8"></label>
                <label>每频道 <input class="cp-input" id="cp-agent-q-channel" type="number" min="1" max="8"></label>
                <label>超时ms <input class="cp-input" id="cp-agent-q-timeout" type="number" min="5000" max="600000"></label>
              </div>
              <div class="cp-agent-switches">
                <label><input type="checkbox" id="cp-agent-plan-enabled"> 计划模式</label>
                <label><input type="checkbox" id="cp-agent-memory-enabled"> Agent 记忆</label>
              </div>
              <div class="cp-import-actions">
                <button class="cp-btn sm" id="cp-agent-save-policy">保存策略</button>
                <span class="cp-import-msg" id="cp-agent-policy-msg"></span>
              </div>
            </div>
            <div class="cp-card">
              <div class="cp-card-title">读取根目录</div>
              <div id="cp-agent-roots" class="cp-agent-roots"></div>
              <div class="cp-row">
                <input class="cp-input" id="cp-agent-root-input" placeholder="允许 Agent 读取/写入的本地目录" style="max-width:none">
                <button class="cp-btn sm" id="cp-agent-root-add">添加</button>
              </div>
            </div>
            <div class="cp-card">
              <div class="cp-card-title">工具列表</div>
              <div class="cp-agent-toolbar"><button class="cp-btn sm gray" id="cp-agent-refresh">刷新</button><span id="cp-agent-tool-count"></span></div>
              <div id="cp-agent-tools" class="cp-agent-tools"></div>
            </div>
            <div class="cp-card">
              <div class="cp-card-title">执行日志</div>
              <div class="cp-agent-toolbar"><button class="cp-btn sm gray" id="cp-agent-log-refresh">刷新</button><button class="cp-btn sm gray" id="cp-agent-log-clear">清空</button></div>
              <div id="cp-agent-logs" class="cp-agent-logs"></div>
            </div>
            <div class="cp-card">
              <div class="cp-card-title">计划</div>
              <div class="cp-agent-plan-form">
                <input class="cp-input" id="cp-agent-plan-title" placeholder="计划标题" style="max-width:none">
                <textarea id="cp-agent-plan-tasks" rows="3" placeholder="每行一个任务" style="width:100%;background:var(--input);border:1px solid var(--border);border-radius:8px;padding:8px 10px;color:var(--text);font-size:12px;resize:vertical"></textarea>
                <button class="cp-btn sm" id="cp-agent-plan-create">创建计划</button>
              </div>
              <div class="cp-agent-toolbar"><button class="cp-btn sm gray" id="cp-agent-plan-refresh">刷新</button></div>
              <div id="cp-agent-plans" class="cp-agent-plans"></div>
            </div>
          </div>
          <div class="cp-page" id="cp-page-voice" style="display:none">
            <div class="cp-card">
              <div class="cp-card-title">语音状态</div>
              <div class="cp-agent-status" id="cp-voice-status">读取中...</div>
            </div>
            <div class="cp-card">
              <div class="cp-card-title">朗读</div>
              <div class="cp-row"><span class="cp-label">Provider</span><select class="cp-select" id="cp-voice-provider"><option value="edge-tts">edge-tts</option><option value="mimo-tts">MiMo TTS</option><option value="mimo-voiceclone">MiMo 克隆</option></select></div>
              <div class="cp-row"><span class="cp-label">音色</span><input class="cp-input" id="cp-voice-id" placeholder="冰糖 / 茉莉 / zh-CN-XiaoxiaoNeural" style="max-width:none"></div>
              <div class="cp-row"><span class="cp-label">风格</span><input class="cp-input" id="cp-voice-style" placeholder="自然清晰，语气稳定" style="max-width:none"></div>
              <div class="cp-agent-switches">
                <label><input type="checkbox" id="cp-voice-enabled"> 启用朗读</label>
                <label><input type="checkbox" id="cp-voice-auto"> 自动朗读回复</label>
              </div>
              <div class="cp-import-actions">
                <button class="cp-btn sm" id="cp-voice-save">保存语音配置</button>
                <button class="cp-btn sm gray" id="cp-voice-test">测试朗读</button>
                <span class="cp-import-msg" id="cp-voice-msg"></span>
              </div>
            </div>
            <div class="cp-card">
              <div class="cp-card-title">语音资产</div>
              <div class="cp-agent-empty" style="margin-bottom:8px">样本文件放在桌宠 data 的 ai-voices 目录；人格 frontmatter 使用 voice_id: __cloned__ 和 voice_asset_id 绑定。</div>
              <div id="cp-voice-assets" class="cp-voice-assets"></div>
            </div>
          </div>
          <div class="cp-page" id="cp-page-bot" style="display:none">
            <div class="cp-card">
              <div class="cp-card-title">桌宠模式</div>
              <div class="cp-mode-head">
                <span class="cp-mode-badge" id="cp-mode-badge">检测中</span>
                <span class="cp-mode-text" id="cp-mode-text">正在读取本地与 Bot 能力</span>
                <button class="cp-btn sm gray" id="cp-cap-refresh">刷新</button>
              </div>
              <div class="cp-cap-grid" id="cp-cap-grid"></div>
            </div>
            <div class="cp-card">
              <div class="cp-card-title">从 Bot 复制</div>
              <div class="cp-import-summary" id="cp-import-summary">正在检测 Bot data...</div>
              <div class="cp-import-list" id="cp-import-list"></div>
              <div class="cp-import-actions">
                <button class="cp-btn sm" id="cp-import-run" disabled>导入所选项目</button>
                <span id="cp-import-msg" class="cp-import-msg"></span>
              </div>
            </div>
            <div class="cp-card"><div class="cp-card-title">连接状态</div>
              <div class="cp-status" style="margin-bottom:10px">
                <span class="cp-dot" id="cp-bot-dot"></span>
                <div class="cp-si"><div class="s1" id="cp-bot-status">未连接</div><div class="s2" id="cp-bot-model-status">—</div></div>
                <button class="cp-btn sm" id="cp-bot-connect">连接</button>
              </div>
              <div class="cp-bridge-grid" id="cp-bridge-grid"></div>
              <div class="cp-row"><span class="cp-label" style="width:40px">主机</span><input class="cp-input" id="cp-bot-host" value="127.0.0.1" style="max-width:160px"/></div>
              <div class="cp-row"><span class="cp-label" style="width:40px">端口</span><input class="cp-input" id="cp-bot-port" value="9600" style="max-width:100px"/></div>
            </div>
            <div class="cp-card"><div class="cp-card-title">模型</div>
              <div class="cp-row"><span class="cp-label">供应商</span><select class="cp-select" id="cp-bot-provider" disabled></select></div>
              <div class="cp-row"><span class="cp-label">模型</span><select class="cp-select" id="cp-bot-model" disabled></select></div>
            </div>
            <div class="cp-card"><div class="cp-card-title">功能</div>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <div style="display:flex;align-items:center;gap:6px;opacity:.35" id="cp-bot-sw-s"><label class="cp-switch"><input type="checkbox"/><span class="sl"></span></label><span style="color:var(--text2);font-size:12px">联网搜索</span></div>
                <div style="display:flex;align-items:center;gap:6px;opacity:.35" id="cp-bot-sw-t"><label class="cp-switch"><input type="checkbox"/><span class="sl"></span></label><span style="color:var(--text2);font-size:12px">思考模式</span></div>
                <div style="display:flex;align-items:center;gap:6px;opacity:.35" id="cp-bot-sw-m"><label class="cp-switch"><input type="checkbox"/><span class="sl"></span></label><span style="color:var(--text2);font-size:12px">维护模式</span></div>
              </div>
            </div>
            <div class="cp-card"><div class="cp-card-title">群聊</div>
              <div class="cp-row">
                <input class="cp-input" id="cp-bot-gid" placeholder="群号" style="max-width:120px" disabled />
                <input class="cp-input" id="cp-bot-gmsg" placeholder="消息内容" disabled />
                <button class="cp-btn sm" id="cp-bot-msg-send" disabled>发送</button>
              </div>
              <div style="display:flex;gap:8px;margin-top:6px">
                <button class="cp-btn sm" id="cp-bot-msg-refresh" disabled>刷新乐事</button>
                <button class="cp-btn sm" id="cp-bot-whitelist" disabled>白名单</button>
              </div>
              <div id="cp-bot-summary" style="background:var(--input);border-radius:8px;padding:10px;color:var(--text2);font-size:12px;line-height:1.6;margin-top:8px;max-height:120px;overflow-y:auto;display:none"></div>
            </div>
            <div class="cp-card"><div class="cp-card-title">人格 (Bot) <button class="cp-btn sm" id="cp-bot-persona-refresh" disabled style="float:right">刷新</button></div>
              <select class="cp-select" id="cp-bot-persona-sel" disabled style="max-width:none;margin-bottom:6px"><option>— 连接后刷新 —</option></select>
            </div>
            <div class="cp-card"><div class="cp-card-title">记忆</div>
              <button class="cp-btn sm" id="cp-bot-memory-refresh" disabled>查看记忆</button>
              <div id="cp-bot-memory" style="background:var(--input);border-radius:8px;padding:10px;color:var(--text2);font-size:12px;line-height:1.6;margin-top:8px;max-height:100px;overflow-y:auto;display:none"></div>
            </div>
            <div class="cp-card"><div class="cp-card-title">AI 对话</div>
              <div style="color:var(--text2);font-size:12px;line-height:1.6">
                已连接时，桌宠聊天默认走 Bot 的 AI 核心（复用人格/模型/Key）。<br>
                断开后自动切回本地 AI。
              </div>
            </div>
            <div class="cp-card"><div class="cp-card-title">远端协议</div>
              <div class="cp-agent-toolbar">
                <button class="cp-btn sm gray" id="cp-bot-agent-status" disabled>Agent 状态</button>
                <button class="cp-btn sm gray" id="cp-bot-tools" disabled>工具列表</button>
                <button class="cp-btn sm gray" id="cp-bot-voice" disabled>语音状态</button>
                <button class="cp-btn sm gray" id="cp-bot-config" disabled>远端配置</button>
              </div>
              <div id="cp-bot-protocol" class="cp-protocol-box">连接后可检查远端 pet-bridge 支持范围。</div>
            </div>
          </div>
        </div>
      </div>
    `
    document.body.appendChild(el)
  },

  _cacheDOM() {
    this.el = document.getElementById('control-panel')
    this.navItems = this.el.querySelectorAll('.cp-nav-item')
    this.pages = {
      model: document.getElementById('cp-page-model'), keys: document.getElementById('cp-page-keys'),
      persona: document.getElementById('cp-page-persona'), plugins: document.getElementById('cp-page-plugins'),
      agent: document.getElementById('cp-page-agent'), voice: document.getElementById('cp-page-voice'),
      vision: document.getElementById('cp-page-vision'), pet: document.getElementById('cp-page-pet'), bot: document.getElementById('cp-page-bot'),
    }
    this.tagLabel = document.getElementById('cp-current-tag')
    this.sizeSelect = document.getElementById('cp-size-select')
    this.provSel = document.getElementById('cp-provider'); this.modSel = document.getElementById('cp-model')
    this.swS = document.getElementById('cp-sw-s'); this.swT = document.getElementById('cp-sw-t'); this.swM = document.getElementById('cp-sw-m')
    this.keyList = document.getElementById('cp-key-list'); this.pList = document.getElementById('cp-p-list'); this.plList = document.getElementById('cp-pl-list')
    this.botDot = document.getElementById('cp-bot-dot'); this.botStatus = document.getElementById('cp-bot-status'); this.botModel = document.getElementById('cp-bot-model-status')
    this.botConnBtn = document.getElementById('cp-bot-connect'); this.botHost = document.getElementById('cp-bot-host'); this.botPort = document.getElementById('cp-bot-port')
    this.botProv = document.getElementById('cp-bot-provider'); this.botMod = document.getElementById('cp-bot-model')
    this.botSwS = document.getElementById('cp-bot-sw-s'); this.botSwT = document.getElementById('cp-bot-sw-t'); this.botSwM = document.getElementById('cp-bot-sw-m')
    this.botGid = document.getElementById('cp-bot-gid'); this.botGmsg = document.getElementById('cp-bot-gmsg')
    this.botMsgSend = document.getElementById('cp-bot-msg-send'); this.botMsgRefresh = document.getElementById('cp-bot-msg-refresh')
    this.botSummary = document.getElementById('cp-bot-summary'); this.botWhitelist = document.getElementById('cp-bot-whitelist')
    this.botPersonaSel = document.getElementById('cp-bot-persona-sel'); this.botPersonaRefresh = document.getElementById('cp-bot-persona-refresh')
    this.botMemoryRefresh = document.getElementById('cp-bot-memory-refresh'); this.botMemory = document.getElementById('cp-bot-memory')
    this.botAgentStatusBtn = document.getElementById('cp-bot-agent-status'); this.botToolsBtn = document.getElementById('cp-bot-tools')
    this.botVoiceBtn = document.getElementById('cp-bot-voice'); this.botConfigBtn = document.getElementById('cp-bot-config'); this.botProtocol = document.getElementById('cp-bot-protocol')
    this.modeBadge = document.getElementById('cp-mode-badge'); this.modeText = document.getElementById('cp-mode-text')
    this.capGrid = document.getElementById('cp-cap-grid'); this.capRefresh = document.getElementById('cp-cap-refresh')
    this.bridgeGrid = document.getElementById('cp-bridge-grid')
    this.importSummary = document.getElementById('cp-import-summary'); this.importList = document.getElementById('cp-import-list')
    this.importRun = document.getElementById('cp-import-run'); this.importMsg = document.getElementById('cp-import-msg')
    this.personaList = document.getElementById('cp-persona-list'); this.personaEmpty = document.getElementById('cp-persona-empty')
    this.pNewName = document.getElementById('cp-p-new-name'); this.pNewDesc = document.getElementById('cp-p-new-desc')
    this.pNewLore = document.getElementById('cp-p-new-lore'); this.pNewContent = document.getElementById('cp-p-new-content')
    this.pCreateMsg = document.getElementById('cp-p-create-msg')
    this.personaEditArea = document.getElementById('cp-persona-edit-area'); this.personaEditTitle = document.getElementById('cp-persona-edit-title')
    this.personaEditDesc = document.getElementById('cp-persona-edit-desc'); this.personaEditLore = document.getElementById('cp-persona-edit-lore'); this.personaEditContent = document.getElementById('cp-persona-edit-content')
    this.personaDiagnostics = document.getElementById('cp-persona-diagnostics')
    this.loreList = document.getElementById('cp-lore-list'); this.loreEmpty = document.getElementById('cp-lore-empty')
    this.loreFormTitle = document.getElementById('cp-lore-form-title'); this.loreName = document.getElementById('cp-lore-name')
    this.loreDesc = document.getElementById('cp-lore-desc'); this.loreContent = document.getElementById('cp-lore-content')
    this.loreSaveBtn = document.getElementById('cp-lore-save'); this.loreCancelBtn = document.getElementById('cp-lore-cancel')
    this.loreMsg = document.getElementById('cp-lore-msg'); this._loreEditing = null
    this.agentStatus = document.getElementById('cp-agent-status')
    this.agentPolicy = document.getElementById('cp-agent-policy'); this.agentPolicyMsg = document.getElementById('cp-agent-policy-msg')
    this.agentQGlobal = document.getElementById('cp-agent-q-global'); this.agentQChannel = document.getElementById('cp-agent-q-channel'); this.agentQTimeout = document.getElementById('cp-agent-q-timeout')
    this.agentPlanEnabled = document.getElementById('cp-agent-plan-enabled'); this.agentMemoryEnabled = document.getElementById('cp-agent-memory-enabled')
    this.agentSavePolicy = document.getElementById('cp-agent-save-policy'); this.agentRoots = document.getElementById('cp-agent-roots')
    this.agentRootInput = document.getElementById('cp-agent-root-input'); this.agentRootAdd = document.getElementById('cp-agent-root-add')
    this.agentRefresh = document.getElementById('cp-agent-refresh'); this.agentToolCount = document.getElementById('cp-agent-tool-count'); this.agentTools = document.getElementById('cp-agent-tools')
    this.agentLogRefresh = document.getElementById('cp-agent-log-refresh'); this.agentLogClear = document.getElementById('cp-agent-log-clear'); this.agentLogs = document.getElementById('cp-agent-logs')
    this.agentPlanRefresh = document.getElementById('cp-agent-plan-refresh'); this.agentPlans = document.getElementById('cp-agent-plans')
    this.agentPlanTitle = document.getElementById('cp-agent-plan-title'); this.agentPlanTasks = document.getElementById('cp-agent-plan-tasks'); this.agentPlanCreate = document.getElementById('cp-agent-plan-create')
    this.voiceStatus = document.getElementById('cp-voice-status'); this.voiceProvider = document.getElementById('cp-voice-provider'); this.voiceId = document.getElementById('cp-voice-id')
    this.voiceStyle = document.getElementById('cp-voice-style'); this.voiceEnabled = document.getElementById('cp-voice-enabled'); this.voiceAuto = document.getElementById('cp-voice-auto')
    this.voiceSave = document.getElementById('cp-voice-save'); this.voiceTest = document.getElementById('cp-voice-test'); this.voiceMsg = document.getElementById('cp-voice-msg'); this.voiceAssets = document.getElementById('cp-voice-assets')
    this.screenStatus = document.getElementById('cp-screen-status'); this.screenEnabled = document.getElementById('cp-screen-enabled'); this.screenFrequency = document.getElementById('cp-screen-frequency')
    this.screenTimeout = document.getElementById('cp-screen-timeout'); this.screenSave = document.getElementById('cp-screen-save'); this.screenNow = document.getElementById('cp-screen-now')
    this.screenMsg = document.getElementById('cp-screen-msg'); this.screenPrivacy = document.getElementById('cp-screen-privacy'); this.imageRefresh = document.getElementById('cp-image-refresh'); this.imageHistory = document.getElementById('cp-image-history')
    this.petBubble = document.getElementById('cp-pet-bubble'); this.petWalk = document.getElementById('cp-pet-walk'); this.petEdge = document.getElementById('cp-pet-edge')
    this.petSleep = document.getElementById('cp-pet-sleep'); this.petChatShortcut = document.getElementById('cp-pet-chat-shortcut'); this.petAgentShortcut = document.getElementById('cp-pet-agent-shortcut')
    this.petAssetDir = document.getElementById('cp-pet-asset-dir'); this.petSave = document.getElementById('cp-pet-save'); this.petSnap = document.getElementById('cp-pet-snap'); this.petMsg = document.getElementById('cp-pet-msg')
    this.pomoMin = document.getElementById('cp-pomo-min'); this.breakMin = document.getElementById('cp-break-min'); this.reminderMin = document.getElementById('cp-reminder-min')
    this.reminderText = document.getElementById('cp-reminder-text'); this.reminderAdd = document.getElementById('cp-reminder-add'); this.pomoStart = document.getElementById('cp-pomo-start'); this.reminders = document.getElementById('cp-reminders')
    this._agentConfig = null
  },

  _setupEvents() {
    document.getElementById('cp-close').addEventListener('click', () => this.close())
    this.navItems.forEach(i => i.addEventListener('click', () => this._switchNav(i.dataset.nav)))
    this.sizeSelect.addEventListener('change', () => { const s = CP_PRESETS[this.sizeSelect.value]; if (s && this.api) this.api.resizePet(s[0], s[1]) })
    this.provSel.addEventListener('change', () => {
      this._buildModels()
      if (this.api) {
        this.api.setConfig('ai.provider', this.provSel.value)
        this.api.setConfig('ai.model', this.modSel.value)
      }
    })
    this.modSel.addEventListener('change', () => {
      if (this.api) this.api.setConfig('ai.model', this.modSel.value)
    })
    this.swS.addEventListener('change', () => {
      if (this.api) this.api.setConfig('ai.searchEnabled', this.swS.checked)
    })
    this.swT.addEventListener('change', () => {
      if (this.api) this.api.setConfig('ai.thinkingEnabled', this.swT.checked)
    })
    this.swM.addEventListener('change', () => {
      if (this.api) this.api.setConfig('ai.maintenanceMode', this.swM.checked)
    })
    this.botConnBtn.addEventListener('click', () => this._toggleBot())
    this.botProv.addEventListener('change', () => {
      this._buildBotModelList()
      this._cmd('switchModel', { provider: this.botProv.value })
    })
    this.botMod.addEventListener('change', () => {
      this._cmd('switchModel', { model: this.botMod.value })
    })
    this.botSwS.querySelector('input').addEventListener('change', e => this._cmd('toggleSearch', e.target.checked))
    this.botSwT.querySelector('input').addEventListener('change', e => this._cmd('toggleThinking', e.target.checked))
    this.botSwM.querySelector('input').addEventListener('change', e => this._cmd('toggleMaintenance', e.target.checked))
    this.botMsgSend.addEventListener('click', () => {
      const g = this.botGid.value.trim(), m = this.botGmsg.value.trim()
      if (g && m) this._cmd('sendGroupMessage', { groupId: g, text: m }).then(() => { this.botGmsg.value = '' })
    })
    this.botMsgRefresh.addEventListener('click', () => {
      this._cmd('getSummaries').then(r => {
        const items = r?.payload?.summaries || r?.payload?.groups
        if (items && items.length > 0) {
          this.botSummary.style.display = 'block'
          this.botSummary.innerHTML = items.map(s => `<div style="padding:2px 0">${Utils.htmlEscape(typeof s === 'string' ? s : s.name || s)}</div>`).join('')
        } else {
          this.botSummary.style.display = 'block'
          this.botSummary.innerHTML = '<div style="color:var(--text3)">暂无数据</div>'
        }
      })
    })
    this.botWhitelist.addEventListener('click', () => this._cmd('manageWhitelist', { action: 'list' }).then(r => {
      const list = r?.payload?.whitelist || []
      this.botSummary.style.display = 'block'
      this.botSummary.innerHTML = '<div style="margin-bottom:4px;color:var(--text2)">白名单：</div>' + (list.length ? list.map(id => `<div>${Utils.htmlEscape(String(id))}</div>`).join('') : '<div style="color:var(--text3)">空</div>')
    }))
    this.botPersonaRefresh.addEventListener('click', () => this._refreshBotPersonas())
    this.botPersonaSel.addEventListener('change', () => {
      const name = this.botPersonaSel.value
      if (name) this._cmd('switchPersona', name).then(() => this._refreshBotPersonas())
    })
    this.botMemoryRefresh.addEventListener('click', () => {
      this._cmd('getMemory').then(r => {
        const mem = r?.payload?.summary || r?.payload?.memory
        this.botMemory.style.display = 'block'
        this.botMemory.innerHTML = mem ? `<div>${Utils.htmlEscape(String(mem))}</div>` : '<div style="color:var(--text3)">无记忆数据</div>'
      })
    })
    this.botAgentStatusBtn.addEventListener('click', () => this._showBridgeQuery('getAgentStatus', 'Agent 状态'))
    this.botToolsBtn.addEventListener('click', () => this._showBridgeQuery('getTools', '工具列表'))
    this.botVoiceBtn.addEventListener('click', () => this._showBridgeQuery('getVoiceStatus', '语音状态'))
    this.botConfigBtn.addEventListener('click', () => this._showBridgeQuery('getRemoteConfig', '远端配置'))
    this.capRefresh.addEventListener('click', () => this._refreshBotOverview())
    this.importRun.addEventListener('click', () => this._runBotImport())
    document.getElementById('cp-p-create-btn').addEventListener('click', () => this._createPersona())
    document.getElementById('cp-lore-save').addEventListener('click', () => this._saveLore())
    document.getElementById('cp-lore-cancel').addEventListener('click', () => this._cancelLoreEdit())
    document.getElementById('cp-persona-edit-save').addEventListener('click', () => this._saveCurrentPersona())
    document.getElementById('cp-persona-edit-delete').addEventListener('click', () => this._deleteCurrentPersona())
    document.getElementById('cp-persona-edit-cancel').addEventListener('click', () => { this.personaEditArea.style.display = 'none' })
    this.personaEditContent.addEventListener('input', () => this._updatePersonaDiagnostics())
    this.personaEditDesc.addEventListener('input', () => this._updatePersonaDiagnostics())
    this.personaEditLore.addEventListener('change', () => this._updatePersonaDiagnostics())
    this.agentRefresh.addEventListener('click', () => this._refreshAgentPanel())
    this.agentSavePolicy.addEventListener('click', () => this._saveAgentPolicy())
    this.agentRootAdd.addEventListener('click', () => this._addAgentRoot())
    this.agentLogRefresh.addEventListener('click', () => this._refreshAgentLogs())
    this.agentLogClear.addEventListener('click', () => this._clearAgentLogs())
    this.agentPlanRefresh.addEventListener('click', () => this._refreshAgentPlans())
    this.agentPlanCreate.addEventListener('click', () => this._createAgentPlan())
    this.voiceSave.addEventListener('click', () => this._saveVoiceConfig())
    this.voiceTest.addEventListener('click', () => this._testVoice())
    this.screenSave.addEventListener('click', () => this._saveScreenConfig())
    this.screenNow.addEventListener('click', () => this._captureScreenNow())
    this.imageRefresh.addEventListener('click', () => this._refreshImageHistory())
    this.petSave.addEventListener('click', () => this._savePetExperience())
    this.petSnap.addEventListener('click', () => { if (this.api?.snapPetToEdge) this.api.snapPetToEdge() })
    this.reminderAdd.addEventListener('click', () => this._addReminder())
    this.pomoStart.addEventListener('click', () => this._startPomodoro())
  },

  _setupIPC() {
    if (!this.api) return
    this.cleanupFns.push(this.api.onPetEvent((e, d) => {
      if (e === 'bot-status') {
        const c = d?.connected || false; this.connected = c
        this.botDot.className = 'cp-dot' + (c ? ' on' : '')
        this.botStatus.textContent = c ? '已连接' : '未连接'
        this.botConnBtn.textContent = c ? '断开' : '连接'
        this.botModel.textContent = c ? `${d.provider||''} / ${d.model||''}` : '—'
        const dis = !c
        ;[this.botProv, this.botMod, this.botGid, this.botGmsg, this.botMsgSend, this.botMsgRefresh,
          this.botWhitelist, this.botPersonaSel, this.botPersonaRefresh, this.botMemoryRefresh,
          this.botAgentStatusBtn, this.botToolsBtn, this.botVoiceBtn, this.botConfigBtn].forEach(e => e ? (e.disabled = dis) : null)
        this.botSwS.style.opacity = dis ? '.35' : '1'
        this.botSwT.style.opacity = dis ? '.35' : '1'
        this.botSwM.style.opacity = dis ? '.35' : '1'
        this._renderBridgeGrid(d)
        this._refreshBotOverview()
        if (c) this._refreshBotPersonas()
      }
    }))
  },

  _switchNav(nav) {
    this.currentNav = nav
    this.navItems.forEach(i => i.classList.toggle('active', i.dataset.nav === nav))
    Object.keys(this.pages).forEach(k => this.pages[k].style.display = k === nav ? 'flex' : 'none')
    const names = { model: '模型配置', keys: 'API Keys', persona: '人格', agent: 'Agent', voice: '语音', vision: '视觉', pet: '桌宠', plugins: '插件', bot: 'Bot 连接' }
    this.tagLabel.textContent = names[nav] || nav
    if (nav === 'model') { this._buildProviders(); this._loadProviderConfig() }
    if (nav === 'keys') this._refreshKeys()
    if (nav === 'persona') this._refreshPersonas()
    if (nav === 'agent') this._refreshAgentPanel()
    if (nav === 'voice') this._refreshVoicePanel()
    if (nav === 'vision') this._refreshVisionPanel()
    if (nav === 'pet') this._refreshPetPanel()
    if (nav === 'plugins') this._refreshPlugins()
    if (nav === 'bot') { this._loadBotConfig(); this._refreshBotOverview() }
  },

  _buildProviders() {
    this.provSel.innerHTML = ''
    for (const [k, p] of Object.entries(PROVIDERS)) { const o = document.createElement('option'); o.value = k; o.textContent = p.name; this.provSel.appendChild(o) }
    this._buildModels()
  },
  _buildModels() {
    const ms = PROVIDERS[this.provSel.value]?.models || []
    this.modSel.innerHTML = ''
    for (const m of ms) { const o = document.createElement('option'); o.value = m.id; o.textContent = m.name; this.modSel.appendChild(o) }
  },

  _loadProviderConfig() {
    if (!this.api) return
    this.api.getConfig('ai.provider').then(v => { if (v) { this.provSel.value = v; this._buildModels() } })
    this.api.getConfig('ai.model').then(v => { if (v) this.modSel.value = v })
    this.api.getConfig('ai.searchEnabled').then(v => { this.swS.checked = !!v })
    this.api.getConfig('ai.thinkingEnabled').then(v => { this.swT.checked = !!v })
    this.api.getConfig('ai.maintenanceMode').then(v => { this.swM.checked = !!v })
  },

  _refreshKeys() {
    if (!this.api) return
    this.api.getAllApiKeys().then(keys => {
      this.keyList.innerHTML = ''
      keys.forEach(k => {
        const r = document.createElement('div'); r.className = 'cp-key-row'
        r.innerHTML = `
          <span class="cp-key-provider">${Utils.htmlEscape(k.label)}</span>
          <span class="cp-key-status ${k.configured ? 'cp-key-ok' : 'cp-key-missing'}">${k.configured ? k.prefix+'...'+k.suffix : '未配置'}</span>
          <button class="cp-btn sm gray" data-provider="${k.provider}">编辑</button>`
        r.querySelector('button').addEventListener('click', () => {
          const newKey = prompt('输入 ' + k.label + ' 的 API Key：', '')
          if (newKey && newKey.trim()) {
            this.api.saveApiKey(k.provider, newKey.trim()).then(() => this._refreshKeys())
          }
        })
        this.keyList.appendChild(r)
      })
    })
  },

  _refreshPersonas() {
    if (!this.api) return
    this.api.getChatPersonas().then(list => {
      this.personaEmpty.style.display = list.length === 0 ? 'block' : 'none'
      this.personaList.innerHTML = ''
      list.forEach(p => {
        const r = document.createElement('div')
        if (p.name === 'default') {
          r.className = 'cp-p-row'
          r.innerHTML = `<span class="cp-p-name">默认 (友善)</span><span class="cp-p-type">default</span>`
          r.addEventListener('click', () => this._selectPersona('default'))
          this.personaList.appendChild(r)
          return
        }
        r.className = 'cp-p-row'; r.dataset.name = p.name
        r.innerHTML = `<span class="cp-p-name">${Utils.htmlEscape(p.name)}</span><span class="cp-p-type">persona</span>
          <button class="cp-btn sm gray" data-action="edit" style="margin-left:auto">编辑</button>
          <button class="cp-btn sm gray" data-action="delete">删除</button>`
        r.addEventListener('click', (e) => {
          if (e.target.dataset.action === 'edit') { this._openPersonaEdit(p.name, p.content || ''); return }
          if (e.target.dataset.action === 'delete') { this._deletePersona(p.name); return }
          this._selectPersona(p.name)
        })
        this.personaList.appendChild(r)
      })
    })
    this._refreshLoreSelect()
  },

  _selectPersona(name) {
    this.personaEditArea.style.display = 'none'
    this.personaList.querySelectorAll('.cp-p-row').forEach(x => x.classList.remove('active'))
    const target = name === 'default' ? this.personaList.firstChild : [...this.personaList.querySelectorAll('.cp-p-row')].find(x => x.dataset.name === name)
    if (target) target.classList.add('active')
    if (this.api) this.api.setChatPersona(name)
  },

  _openPersonaEdit(name, content) {
    this.personaEditArea.style.display = 'block'
    this.personaEditTitle.textContent = `编辑：${name}`
    this.personaEditArea.dataset.name = name
    this.personaEditArea.dataset.meta = '{}'

    // 解析 frontmatter
    const doc = this._parsePersonaDocument(content)
    const meta = doc.meta || {}
    let desc = meta.description || ''
    let lore = meta.lore || 'none'
    let body = doc.body || content
    this.personaEditArea.dataset.meta = JSON.stringify(meta)

    this.personaEditDesc.value = desc
    this.personaEditContent.value = body
    this._renderPersonaDiagnostics(doc)

    // 加载世界观下拉并设置当前值
    if (this.api) {
      this.api.getLoreList().then(list => {
        this.personaEditLore.innerHTML = '<option value="none">不绑定任何世界观</option>'
        list.forEach(l => {
          const o = document.createElement('option')
          o.value = l.name
          o.textContent = l.description || l.name
          if (l.name === lore) o.selected = true
          this.personaEditLore.appendChild(o)
        })
        if (!list.find(l => l.name === lore)) {
          // 如果当前 lore 不在列表中，也加进去
          if (lore && lore !== 'none') {
            const o = document.createElement('option')
            o.value = lore; o.textContent = lore; o.selected = true
            this.personaEditLore.appendChild(o)
          }
        }
        this._updatePersonaDiagnostics()
      })
    }
  },

  _parsePersonaDocument(content) {
    const fm = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n*/)
    const meta = {}
    if (fm) {
      fm[1].split(/\r?\n/).forEach(line => {
        const m = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
        if (m) meta[m[1]] = m[2].trim()
      })
    }
    return { meta, body: fm ? content.slice(fm[0].length).trim() : content, diagnostics: [] }
  },

  _composePersonaContent() {
    const name = this.personaEditArea.dataset.name
    let meta = {}
    try { meta = JSON.parse(this.personaEditArea.dataset.meta || '{}') } catch {}
    meta = { ...meta, name, description: this.personaEditDesc.value.trim(), lore: this.personaEditLore.value || 'none' }
    const keys = ['schema', 'name', 'description', 'lore', 'lore_refs', 'will', 'nsfw', 'voice', 'voice_id', 'voice_asset_id', 'voice_style', 'hostile_capable', 'examples', 'prompt_budget', 'style_fingerprint', 'memory_policy', 'keywords']
    const lines = []
    for (const key of keys) {
      if (meta[key] === undefined || meta[key] === null || meta[key] === '') continue
      lines.push(`${key}: ${String(meta[key]).replace(/[\r\n]/g, ' ')}`)
    }
    for (const key of Object.keys(meta)) {
      if (keys.includes(key) || meta[key] === undefined || meta[key] === null || meta[key] === '') continue
      lines.push(`${key}: ${String(meta[key]).replace(/[\r\n]/g, ' ')}`)
    }
    return `---\n${lines.join('\n')}\n---\n\n${this.personaEditContent.value.trim()}`
  },

  _renderPersonaDiagnostics(doc) {
    if (!this.personaDiagnostics) return
    const items = doc?.diagnostics || []
    const meta = doc?.meta || {}
    const metaItems = ['schema', 'name', 'lore', 'will', 'nsfw', 'voice_id', 'voice_asset_id']
      .filter(key => meta[key] !== undefined && meta[key] !== '')
      .map(key => `<span class="cp-diagnostic-field">${Utils.htmlEscape(key)}=${Utils.htmlEscape(String(meta[key]))}</span>`)
      .join('')
    if (!items.length && !metaItems) {
      this.personaDiagnostics.style.display = 'none'
      this.personaDiagnostics.innerHTML = ''
      return
    }
    const lines = items.map(item => `<div class="cp-diagnostic-line ${Utils.htmlEscape(item.level || 'info')}">${Utils.htmlEscape(item.message || item.code || '')}</div>`).join('')
    this.personaDiagnostics.style.display = 'block'
    this.personaDiagnostics.innerHTML = `${metaItems ? `<div class="cp-diagnostic-fields">${metaItems}</div>` : ''}${lines}`
  },

  _updatePersonaDiagnostics() {
    if (!this.api || !this.api.diagnosePersonaContent || !this.personaEditArea || this.personaEditArea.style.display === 'none') return
    const content = this._composePersonaContent()
    this.api.diagnosePersonaContent(content, { type: 'persona' }).then(doc => {
      if (doc?.meta) this.personaEditArea.dataset.meta = JSON.stringify(doc.meta)
      this._renderPersonaDiagnostics(doc)
    }).catch(() => {})
  },

  _saveCurrentPersona() {
    const name = this.personaEditArea.dataset.name
    const body = this.personaEditContent.value.trim()
    if (!name || !body || !this.api) return
    const content = this._composePersonaContent()
    this.api.savePersona(name, content).then(() => {
      this.personaEditArea.style.display = 'none'
      this._refreshPersonas()
    })
  },

  _deleteCurrentPersona() {
    const name = this.personaEditArea.dataset.name
    if (!name || !confirm(`删除人格「${name}」？`)) return
    this._deletePersona(name)
  },

  _deletePersona(name) {
    if (!this.api) return
    this.api.deletePersona(name).then(() => {
      this.personaEditArea.style.display = 'none'
      this._refreshPersonas()
    })
  },

  _createPersona() {
    const n = this.pNewName.value.trim(), d = this.pNewDesc.value.trim()
    const l = this.pNewLore.value, c = this.pNewContent.value.trim()
    if (!n || !c || !this.api) { this.pCreateMsg.textContent = '名称和内容不能为空'; return }
    const content = `---\nname: ${n}\ndescription: ${d || '新人格'}\nlore: ${l}\n---\n\n${c}`
    this.api.savePersona(n, content).then(() => {
      this.pCreateMsg.style.color = '#39C5BB'
      this.pCreateMsg.textContent = '创建成功'
      this.pNewName.value = ''; this.pNewDesc.value = ''; this.pNewContent.value = ''
      this._refreshPersonas()
    }).catch(() => { this.pCreateMsg.style.color = '#F472B6'; this.pCreateMsg.textContent = '创建失败' })
  },

  _refreshLoreSelect() {
    if (!this.api) return
    this.api.getLoreList().then(list => {
      this.pNewLore.innerHTML = '<option value="none">不绑定任何世界观</option>'
      list.forEach(l => {
        const o = document.createElement('option'); o.value = l.name; o.textContent = l.description || l.name
        this.pNewLore.appendChild(o)
      })
      this._refreshLoreList(list)
    })
  },

  _refreshLoreList(list) {
    if (!this.api) return
    const load = list
    this.loreEmpty.style.display = (!load || load.length === 0) ? 'block' : 'none'
    this.loreList.innerHTML = ''
    if (!load) return
    load.forEach(l => {
      const row = document.createElement('div'); row.className = 'cp-p-row'; row.style.cursor = 'default'
      row.innerHTML = `
        <div style="flex:1;min-width:0"><div style="font-weight:600;font-size:13px">${Utils.htmlEscape(l.name)}</div><div style="color:var(--text3);font-size:11px">${Utils.htmlEscape(l.description || '')}</div></div>
        <button class="cp-btn sm gray" data-action="edit">编辑</button>
        <button class="cp-btn sm danger" data-action="delete">删除</button>`
      row.querySelector('[data-action="edit"]').addEventListener('click', (e) => { e.stopPropagation(); this._startLoreEdit(l.name, l.description || '') })
      row.querySelector('[data-action="delete"]').addEventListener('click', (e) => { e.stopPropagation(); this._deleteLore(l.name) })
      this.loreList.appendChild(row)
    })
  },

  _startLoreEdit(name, description) {
    this._loreEditing = name
    this.loreFormTitle.textContent = `编辑世界观：${name}`
    this.loreName.value = name; this.loreName.disabled = true
    this.loreDesc.value = description || ''
    this.loreContent.value = ''
    this.loreSaveBtn.textContent = '保存'
    this.loreCancelBtn.style.display = 'inline-block'
    this.api.getLoreList().then(list => {
      const found = list.find(l => l.name === name)
      if (found) {
        this.loreDesc.value = found.description || ''
      }
    })
    if (this.api) {
      this.api.getLoreContent(name).then(content => {
        if (content) {
          const match = content.match(/^---\n[\s\S]*?\n---\n*/)
          this.loreContent.value = match ? content.slice(match[0].length).trim() : content
        }
      })
    }
  },

  _cancelLoreEdit() {
    this._loreEditing = null; this.loreName.disabled = false
    this.loreName.value = ''; this.loreDesc.value = ''; this.loreContent.value = ''
    this.loreSaveBtn.textContent = '创建'; this.loreCancelBtn.style.display = 'none'
    this.loreFormTitle.textContent = '创建世界观'
  },

  _saveLore() {
    const name = this.loreName.value.trim(), desc = this.loreDesc.value.trim(), content = this.loreContent.value.trim()
    if (!name || !content || !this.api) { this.loreMsg.textContent = '标识和内容不能为空'; return }
    this.api.saveLore(name, desc, content).then(() => {
      this.loreMsg.style.color = '#39C5BB'; this.loreMsg.textContent = '保存成功'
      if (!this._loreEditing) { this.loreName.value = ''; this.loreDesc.value = ''; this.loreContent.value = '' }
      this.loreSaveBtn.textContent = '创建'; this.loreCancelBtn.style.display = 'none'
      this._loreEditing = null; this.loreName.disabled = false
      this.loreFormTitle.textContent = '创建世界观'
      this._refreshLoreSelect()
    }).catch(() => { this.loreMsg.style.color = '#F472B6'; this.loreMsg.textContent = '保存失败' })
  },

  _deleteLore(name) {
    if (!this.api || !confirm(`删除世界观「${name}」？`)) return
    this.api.deleteLore(name).then(() => {
      this._refreshLoreSelect()
    })
  },

  _refreshAgentPanel() {
    if (!this.api) return
    Promise.all([
      this.api.getAgentStatus ? this.api.getAgentStatus() : Promise.resolve(null),
      this.api.getAgentConfig ? this.api.getAgentConfig() : Promise.resolve(null),
    ]).then(([status, config]) => {
      this._agentConfig = config || {}
      const available = status?.available ? '可用' : '不可用'
      const source = status?.source || 'local-desktop-registry'
      const bot = status?.botAvailable ? '检测到 Bot 工具目录' : '本地工具'
      this.agentStatus.innerHTML = `
        <span class="cp-agent-pill ${status?.available ? 'ok' : 'bad'}">${Utils.htmlEscape(available)}</span>
        <span>${Utils.htmlEscape(source)}</span>
        <span>${Utils.htmlEscape(bot)}</span>
        ${status?.error ? `<span class="cp-agent-error">${Utils.htmlEscape(status.error)}</span>` : ''}`
      this.agentPolicy.value = config?.dangerousPolicy || 'confirm'
      this.agentQGlobal.value = config?.queue?.maxGlobal || 2
      this.agentQChannel.value = config?.queue?.maxPerChannel || 1
      this.agentQTimeout.value = config?.queue?.timeoutMs || 90000
      this.agentPlanEnabled.checked = config?.planMode?.enabled !== false
      this.agentMemoryEnabled.checked = config?.memory?.enabled !== false
      this._renderAgentRoots(config?.readFileRoots || [])
      this._renderAgentTools(status?.summaries || [])
    }).catch(e => {
      this.agentStatus.textContent = 'Agent 状态读取失败：' + e.message
    })
    this._refreshAgentLogs()
    this._refreshAgentPlans()
  },

  _renderAgentRoots(roots) {
    this.agentRoots.innerHTML = ''
    if (!roots.length) {
      this.agentRoots.innerHTML = '<div class="cp-agent-empty">未额外配置根目录，默认只允许项目和桌宠 data。</div>'
      return
    }
    roots.forEach((root, index) => {
      const row = document.createElement('div')
      row.className = 'cp-agent-root'
      row.innerHTML = `<span>${Utils.htmlEscape(root)}</span><button class="cp-btn sm gray" data-index="${index}">移除</button>`
      row.querySelector('button').addEventListener('click', () => this._removeAgentRoot(index))
      this.agentRoots.appendChild(row)
    })
  },

  _addAgentRoot() {
    const value = this.agentRootInput.value.trim()
    if (!value || !this._agentConfig) return
    const roots = Array.from(new Set([...(this._agentConfig.readFileRoots || []), value]))
    this._agentConfig.readFileRoots = roots
    this.agentRootInput.value = ''
    this._saveAgentConfig({ quiet: true }).then(() => this._refreshAgentPanel())
  },

  _removeAgentRoot(index) {
    if (!this._agentConfig) return
    const roots = (this._agentConfig.readFileRoots || []).slice()
    roots.splice(index, 1)
    this._agentConfig.readFileRoots = roots
    this._saveAgentConfig({ quiet: true }).then(() => this._refreshAgentPanel())
  },

  _renderAgentTools(tools) {
    this.agentTools.innerHTML = ''
    this.agentToolCount.textContent = `${tools.filter(t => t.enabled).length}/${tools.length} 已启用`
    if (!tools.length) {
      this.agentTools.innerHTML = '<div class="cp-agent-empty">没有读取到工具。</div>'
      return
    }
    const groups = {}
    tools.forEach(tool => {
      const group = tool.group || '其他'
      groups[group] = groups[group] || []
      groups[group].push(tool)
    })
    Object.keys(groups).forEach(group => {
      const box = document.createElement('div')
      box.className = 'cp-agent-tool-group'
      box.innerHTML = `<div class="cp-agent-group-title">${Utils.htmlEscape(group)}</div>`
      groups[group].forEach(tool => {
        const row = document.createElement('label')
        row.className = `cp-agent-tool ${tool.dangerous ? 'dangerous' : ''}`
        row.innerHTML = `
          <input type="checkbox" ${tool.enabled ? 'checked' : ''}>
          <span class="cp-agent-tool-name">${Utils.htmlEscape(tool.name)}</span>
          ${tool.dangerous ? '<em>危险</em>' : ''}
          <small>${Utils.htmlEscape(tool.description || '')}</small>`
        row.querySelector('input').addEventListener('change', e => {
          this.api.setAgentToolEnabled('pet', tool.name, e.target.checked).then(() => this._refreshAgentPanel())
        })
        box.appendChild(row)
      })
      this.agentTools.appendChild(box)
    })
  },

  async _saveAgentConfig(options = {}) {
    if (!this.api || !this._agentConfig) return null
    const result = await this.api.saveAgentConfig(this._agentConfig)
    if (!options.quiet) {
      this.agentPolicyMsg.textContent = result?.error ? result.error : '已保存'
      this.agentPolicyMsg.style.color = result?.error ? 'var(--danger)' : 'var(--accent)'
    }
    return result
  },

  _saveAgentPolicy() {
    if (!this._agentConfig) this._agentConfig = {}
    this._agentConfig.dangerousPolicy = this.agentPolicy.value || 'confirm'
    this._agentConfig.queue = {
      ...(this._agentConfig.queue || {}),
      maxGlobal: parseInt(this.agentQGlobal.value) || 2,
      maxPerChannel: parseInt(this.agentQChannel.value) || 1,
      timeoutMs: parseInt(this.agentQTimeout.value) || 90000,
    }
    this._agentConfig.planMode = { ...(this._agentConfig.planMode || {}), enabled: this.agentPlanEnabled.checked }
    this._agentConfig.memory = { ...(this._agentConfig.memory || {}), enabled: this.agentMemoryEnabled.checked }
    this._saveAgentConfig().then(() => this._refreshAgentPanel())
  },

  _refreshAgentLogs() {
    if (!this.api || !this.api.getAgentLogs) return
    this.api.getAgentLogs(80).then(items => {
      this.agentLogs.innerHTML = ''
      if (!items || !items.length) {
        this.agentLogs.innerHTML = '<div class="cp-agent-empty">暂无执行日志。</div>'
        return
      }
      items.forEach(item => {
        const row = document.createElement('details')
        row.className = `cp-agent-log ${item.status || ''}`
        row.innerHTML = `
          <summary><span>${Utils.htmlEscape(item.toolName || item.type)}</span><em>${Utils.htmlEscape(item.status || '')}</em><time>${Utils.formatTime(item.time)}</time></summary>
          <pre>${Utils.htmlEscape([item.argsSummary, item.risk, item.summary].filter(Boolean).join('\n'))}</pre>`
        this.agentLogs.appendChild(row)
      })
    })
  },

  _clearAgentLogs() {
    if (!this.api || !this.api.clearAgentLogs) return
    this.api.clearAgentLogs().then(() => this._refreshAgentLogs())
  },

  _refreshAgentPlans() {
    if (!this.api || !this.api.getAgentPlans) return
    this.api.getAgentPlans(30).then(items => {
      this.agentPlans.innerHTML = ''
      if (!items || !items.length) {
        this.agentPlans.innerHTML = '<div class="cp-agent-empty">暂无计划。</div>'
        return
      }
      items.forEach(plan => {
        const row = document.createElement('details')
        row.className = `cp-agent-plan ${plan.state || ''}`
        const tasks = (plan.tasks || []).map(t => `- ${t.id} [${t.state}] ${t.desc}${t.outcome ? `：${t.outcome}` : ''}`).join('\n')
        row.innerHTML = `
          <summary><span>${Utils.htmlEscape(plan.title || plan.id)}</span><em>${Utils.htmlEscape(plan.state || '')}</em></summary>
          <pre>${Utils.htmlEscape(`${plan.id}\n${tasks}${plan.summary ? `\n总结：${plan.summary}` : ''}`)}</pre>
          <div class="cp-agent-plan-actions">
            <button class="cp-btn sm gray" data-action="continue">继续</button>
            <button class="cp-btn sm" data-action="finish">完成</button>
            <button class="cp-btn sm danger" data-action="abandon">放弃</button>
          </div>`
        row.querySelector('[data-action="continue"]').addEventListener('click', e => {
          e.preventDefault()
          ChatOverlay.open()
          ChatOverlay.inputEl.value = `/agent 继续执行计划 ${plan.id}`
          ChatOverlay.inputEl.focus()
        })
        row.querySelector('[data-action="finish"]').addEventListener('click', e => {
          e.preventDefault()
          this.api.finishAgentPlan({ planId: plan.id, summary: '用户在桌宠面板标记完成' }).then(() => this._refreshAgentPlans())
        })
        row.querySelector('[data-action="abandon"]').addEventListener('click', e => {
          e.preventDefault()
          this.api.abandonAgentPlan({ planId: plan.id, reason: '用户在桌宠面板放弃' }).then(() => this._refreshAgentPlans())
        })
        this.agentPlans.appendChild(row)
      })
    })
  },

  _createAgentPlan() {
    if (!this.api || !this.api.createAgentPlan) return
    const title = this.agentPlanTitle.value.trim()
    const tasksText = this.agentPlanTasks.value.trim()
    if (!title && !tasksText) return
    this.api.createAgentPlan({ title: title || '桌宠计划', tasksText }).then(result => {
      if (result?.success) {
        this.agentPlanTitle.value = ''
        this.agentPlanTasks.value = ''
        this._refreshAgentPlans()
      }
    })
  },

  _refreshVoicePanel() {
    if (!this.api) return
    Promise.all([
      this.api.getTtsStatus ? this.api.getTtsStatus() : Promise.resolve(null),
      this.api.getVoiceAssets ? this.api.getVoiceAssets() : Promise.resolve([]),
      this.api.getConfig('tts.enabled'),
      this.api.getConfig('tts.autoSpeak'),
      this.api.getConfig('tts.provider'),
      this.api.getConfig('tts.voice'),
      this.api.getConfig('tts.style'),
    ]).then(([status, assets, enabled, autoSpeak, provider, voice, style]) => {
      this.voiceStatus.innerHTML = `
        <span class="cp-agent-pill ${status?.available ? 'ok' : 'bad'}">${status?.available ? '可用' : '不可用'}</span>
        <span>${Utils.htmlEscape(status?.provider || provider || 'edge-tts')}</span>
        <span>${status?.mimoKeyConfigured ? 'MiMo Key 已配置' : 'MiMo Key 未配置'}</span>
        ${status?.voiceAssetId ? `<span>资产：${Utils.htmlEscape(status.voiceAssetId)}</span>` : ''}`
      this.voiceProvider.value = provider || 'edge-tts'
      this.voiceId.value = voice || status?.voice || status?.resolvedVoice || ''
      this.voiceStyle.value = style || status?.style || ''
      this.voiceEnabled.checked = !!enabled
      this.voiceAuto.checked = !!autoSpeak
      this._renderVoiceAssets(assets || [])
    }).catch(e => {
      this.voiceStatus.textContent = '语音状态读取失败：' + e.message
    })
  },

  _renderVoiceAssets(assets) {
    this.voiceAssets.innerHTML = ''
    if (!assets.length) {
      this.voiceAssets.innerHTML = '<div class="cp-agent-empty">暂无语音样本。导入 Bot 语音资产或把音频放入 ai-voices 后刷新。</div>'
      return
    }
    assets.forEach(asset => {
      const row = document.createElement('div')
      row.className = `cp-voice-asset ${asset.missing ? 'missing' : ''}`
      row.innerHTML = `
        <div>
          <strong>${Utils.htmlEscape(asset.displayName || asset.id)}</strong>
          <span>${Utils.htmlEscape(asset.id)} · ${Utils.htmlEscape(asset.filename || '')}</span>
        </div>
        <button class="cp-btn sm gray" data-action="test">测试</button>
        <button class="cp-btn sm danger" data-action="delete">删除</button>`
      row.querySelector('[data-action="test"]').addEventListener('click', () => this._testVoiceAsset(asset.id, asset.sampleText))
      row.querySelector('[data-action="delete"]').addEventListener('click', () => {
        if (!confirm(`删除音色「${asset.displayName || asset.id}」？`)) return
        this.api.deleteVoiceAsset(asset.id).then(() => this._refreshVoicePanel())
      })
      this.voiceAssets.appendChild(row)
    })
  },

  _saveVoiceConfig() {
    if (!this.api) return
    Promise.all([
      this.api.setConfig('tts.enabled', this.voiceEnabled.checked),
      this.api.setConfig('tts.autoSpeak', this.voiceAuto.checked),
      this.api.setConfig('tts.provider', this.voiceProvider.value),
      this.api.setConfig('tts.voice', this.voiceId.value.trim()),
      this.api.setConfig('tts.style', this.voiceStyle.value.trim()),
    ]).then(() => {
      this.voiceMsg.textContent = '已保存'
      this.voiceMsg.style.color = 'var(--accent)'
      this._refreshVoicePanel()
    }).catch(e => {
      this.voiceMsg.textContent = e.message
      this.voiceMsg.style.color = 'var(--danger)'
    })
  },

  _testVoice() {
    if (!this.api) return
    this.voiceMsg.textContent = '合成中...'
    this.api.speakTTS('你好，我是莲莲。语音测试一下，听得到吗？').then(url => {
      if (!url) {
        this.voiceMsg.textContent = '合成失败'
        this.voiceMsg.style.color = 'var(--danger)'
        return
      }
      const audio = new Audio(url)
      audio.play().catch(() => {})
      this.voiceMsg.textContent = '已播放测试语音'
      this.voiceMsg.style.color = 'var(--accent)'
    })
  },

  _testVoiceAsset(assetId, text) {
    if (!this.api || !this.api.testVoiceAsset) return
    this.voiceMsg.textContent = '克隆测试中...'
    this.api.testVoiceAsset(assetId, text || '你好，这是一段语音测试。').then(url => {
      if (!url) {
        this.voiceMsg.textContent = '克隆测试失败'
        this.voiceMsg.style.color = 'var(--danger)'
        return
      }
      const audio = new Audio(url)
      audio.play().catch(() => {})
      this.voiceMsg.textContent = '已播放克隆测试'
      this.voiceMsg.style.color = 'var(--accent)'
    })
  },

  _refreshVisionPanel() {
    if (!this.api) return
    Promise.all([
      this.api.getScreenConfig ? this.api.getScreenConfig() : Promise.resolve(null),
      this.api.getImageHistory ? this.api.getImageHistory(20) : Promise.resolve([]),
    ]).then(([config, history]) => {
      const enabled = !!config?.enabled
      this.screenStatus.innerHTML = `
        <span class="cp-agent-pill ${enabled ? 'ok' : 'bad'}">${enabled ? '已启用' : '未启用'}</span>
        <span>${Utils.htmlEscape(config?.frequency || 'off')}</span>
        <span>${config?.running ? '分析中' : '空闲'}</span>
        ${config?.lastError ? `<span class="cp-agent-error">${Utils.htmlEscape(config.lastError)}</span>` : ''}`
      this.screenEnabled.checked = enabled
      this.screenFrequency.value = config?.frequency || 'off'
      this.screenTimeout.value = config?.timeoutMs || 25000
      this.screenPrivacy.textContent = config?.privacy || ''
      if (config?.lastAnalysis) {
        this.screenPrivacy.textContent += `\n最近：${config.lastAnalysis}`
      }
      this._renderImageHistory(history || [])
    }).catch(e => {
      this.screenStatus.textContent = '视觉状态读取失败：' + e.message
    })
  },

  _saveScreenConfig() {
    if (!this.api || !this.api.setScreenConfig) return
    this.screenMsg.textContent = '保存中...'
    this.api.setScreenConfig({
      enabled: this.screenEnabled.checked,
      frequency: this.screenFrequency.value,
      timeoutMs: parseInt(this.screenTimeout.value, 10) || 25000,
    }).then(result => {
      this.screenMsg.textContent = result?.error ? result.error : '已保存'
      this.screenMsg.style.color = result?.error ? 'var(--danger)' : 'var(--accent)'
      this._refreshVisionPanel()
    }).catch(e => {
      this.screenMsg.textContent = e.message
      this.screenMsg.style.color = 'var(--danger)'
    })
  },

  _captureScreenNow() {
    if (!this.api || !this.api.captureScreenNow) return
    this.screenMsg.textContent = '分析中...'
    this.screenNow.disabled = true
    this.api.captureScreenNow('屏幕上现在在显示什么？').then(result => {
      this.screenMsg.textContent = result?.success ? '已分析当前屏幕' : (result?.error || '分析失败')
      this.screenMsg.style.color = result?.success ? 'var(--accent)' : 'var(--danger)'
      this._refreshVisionPanel()
    }).catch(e => {
      this.screenMsg.textContent = e.message
      this.screenMsg.style.color = 'var(--danger)'
    }).finally(() => {
      this.screenNow.disabled = false
    })
  },

  _refreshImageHistory() {
    if (!this.api || !this.api.getImageHistory) return
    this.api.getImageHistory(20).then(items => this._renderImageHistory(items || []))
  },

  _renderImageHistory(items) {
    this.imageHistory.innerHTML = ''
    if (!items.length) {
      this.imageHistory.innerHTML = '<div class="cp-agent-empty">暂无图片或屏幕截图历史。</div>'
      return
    }
    items.forEach(item => {
      const row = document.createElement('div')
      row.className = 'cp-image-item'
      row.innerHTML = `
        <div>
          <strong>${Utils.htmlEscape(item.name || item.filename || item.id)}</strong>
          <span>${Utils.htmlEscape(item.id)} · ${Utils.htmlEscape(item.source || 'local')} · ${Utils.formatTime(item.createdAt)}</span>
          <p>${Utils.htmlEscape(item.analysis || '未分析')}</p>
        </div>
        <button class="cp-btn sm gray" data-action="ask">追问</button>
        <button class="cp-btn sm" data-action="analyze">分析</button>`
      row.querySelector('[data-action="ask"]').addEventListener('click', () => {
        ChatOverlay.open()
        ChatOverlay.attachments = [item]
        ChatOverlay._renderAttachments()
        ChatOverlay.inputEl.value = '这张图是什么？'
        ChatOverlay.inputEl.focus()
      })
      row.querySelector('[data-action="analyze"]').addEventListener('click', () => {
        if (!this.api.analyzeImage) return
        this.screenMsg.textContent = '图片分析中...'
        this.api.analyzeImage(item.id, '这张图是什么？').then(result => {
          this.screenMsg.textContent = result?.success ? '图片已分析' : (result?.error || '图片分析失败')
          this.screenMsg.style.color = result?.success ? 'var(--accent)' : 'var(--danger)'
          this._refreshImageHistory()
        })
      })
      this.imageHistory.appendChild(row)
    })
  },

  _refreshPetPanel() {
    if (!this.api) return
    Promise.all([
      this.api.getDesktopExperience ? this.api.getDesktopExperience() : Promise.resolve({}),
      this.api.getReminders ? this.api.getReminders() : Promise.resolve([]),
    ]).then(([config, reminders]) => {
      this.petBubble.checked = config?.bubbleEnabled !== false
      this.petWalk.checked = config?.walkEnabled !== false
      this.petEdge.checked = config?.edgeSnap !== false
      this.petSleep.value = config?.sleepAfterMinutes || 20
      this.petChatShortcut.value = config?.chatShortcut || 'CommandOrControl+Shift+L'
      this.petAgentShortcut.value = config?.agentShortcut || 'CommandOrControl+Shift+A'
      this.petAssetDir.value = config?.assetPackDir || ''
      this.pomoMin.value = config?.reminders?.pomodoroMinutes || 25
      this.breakMin.value = config?.reminders?.breakMinutes || 5
      this._renderReminders(reminders || [])
    })
  },

  _savePetExperience() {
    if (!this.api || !this.api.saveDesktopExperience) return
    this.petMsg.textContent = '保存中...'
    this.api.saveDesktopExperience({
      bubbleEnabled: this.petBubble.checked,
      walkEnabled: this.petWalk.checked,
      edgeSnap: this.petEdge.checked,
      sleepAfterMinutes: parseInt(this.petSleep.value, 10) || 20,
      chatShortcut: this.petChatShortcut.value.trim(),
      agentShortcut: this.petAgentShortcut.value.trim(),
      assetPackDir: this.petAssetDir.value.trim(),
      reminders: {
        pomodoroMinutes: parseInt(this.pomoMin.value, 10) || 25,
        breakMinutes: parseInt(this.breakMin.value, 10) || 5,
      },
    }).then(result => {
      this.petMsg.textContent = result?.success ? '已保存' : (result?.error || '保存失败')
      this.petMsg.style.color = result?.success ? 'var(--accent)' : 'var(--danger)'
      this._refreshPetPanel()
    })
  },

  _addReminder() {
    if (!this.api || !this.api.addReminder) return
    const text = this.reminderText.value.trim()
    if (!text) return
    this.api.addReminder({ text, minutes: parseInt(this.reminderMin.value, 10) || 10 }).then(result => {
      this.petMsg.textContent = result?.success ? '提醒已添加' : (result?.error || '添加失败')
      this.petMsg.style.color = result?.success ? 'var(--accent)' : 'var(--danger)'
      if (result?.success) this.reminderText.value = ''
      this._refreshPetPanel()
    })
  },

  _startPomodoro() {
    if (!this.api || !this.api.startPomodoro) return
    const minutes = parseInt(this.pomoMin.value, 10) || 25
    this.api.startPomodoro({ minutes }).then(result => {
      this.petMsg.textContent = result?.success ? `番茄钟 ${minutes} 分钟已开始` : (result?.error || '启动失败')
      this.petMsg.style.color = result?.success ? 'var(--accent)' : 'var(--danger)'
      this._refreshPetPanel()
    })
  },

  _renderReminders(items) {
    this.reminders.innerHTML = ''
    if (!items.length) {
      this.reminders.innerHTML = '<div class="cp-agent-empty">暂无待提醒事项。</div>'
      return
    }
    items.forEach(item => {
      const row = document.createElement('div')
      row.className = 'cp-reminder-item'
      const due = item.dueAt ? new Date(item.dueAt).toLocaleString('zh-CN', { hour12: false }) : ''
      row.innerHTML = `
        <div><strong>${Utils.htmlEscape(item.text || '')}</strong><span>${Utils.htmlEscape(item.type || 'reminder')} · ${Utils.htmlEscape(due)}</span></div>
        <button class="cp-btn sm gray" data-action="delete">删除</button>`
      row.querySelector('[data-action="delete"]').addEventListener('click', () => {
        if (!this.api.deleteReminder) return
        this.api.deleteReminder(item.id).then(() => this._refreshPetPanel())
      })
      this.reminders.appendChild(row)
    })
  },

  _refreshPlugins() {
    if (!this.api) return
    this.api.getPlugins().then(list => {
      this.plList.innerHTML = ''
      list.forEach(p => {
        const r = document.createElement('div'); r.className = 'cp-pl-row'
        r.innerHTML = `<span class="cp-pl-icon ${p.enabled ? 'on' : ''}">${p.enabled ? '✓' : '○'}</span>
          <span class="cp-pl-name">${Utils.htmlEscape(p.description || p.name)}</span>
          <span class="cp-pl-ver">v${p.version}</span>`
        r.addEventListener('click', () => this.api.togglePlugin(p.name, !p.enabled).then(() => this._refreshPlugins()))
        this.plList.appendChild(r)
      })
    })
  },

  _loadBotConfig() {
    if (!this.api) return
    this.api.getConfig('bot.host').then(v => { if (v) this.botHost.value = v })
    this.api.getConfig('bot.port').then(v => { if (v) this.botPort.value = v })
    this._refreshBotStatus()
    this._buildBotModels()
  },

  _modeLabel(mode) {
    return {
      setup: '待配置',
      standalone: '独立模式',
      copyable: '可复制模式',
      bridge: '桥接模式',
    }[mode] || mode || '未知'
  },

  _modeText(matrix) {
    if (!matrix) return '未获取到能力信息'
    if (matrix.mode === 'bridge') return '已连接 Bot，聊天与部分能力可通过桥接复用。'
    if (matrix.mode === 'copyable') return '检测到 Bot data，可以复制人格、配置、Agent 和语音资产。'
    if (matrix.mode === 'standalone') return '本地 API Key 已配置，桌宠可独立运行。'
    return '需要配置 API Key，或从 Bot 复制本地数据。'
  },

  _statusLabel(status) {
    return {
      ready: '可用',
      partial: '部分',
      copyable: '可复制',
      needsSetup: '待配置',
      missing: '缺失',
    }[status] || status || '未知'
  },

  _refreshBotOverview() {
    if (!this.api) return
    this.api.getCapabilityMatrix().then(matrix => {
      this.modeBadge.textContent = this._modeLabel(matrix?.mode)
      this.modeBadge.dataset.mode = matrix?.mode || 'unknown'
      this.modeText.textContent = this._modeText(matrix)
      this.capGrid.innerHTML = ''
      const caps = (matrix?.capabilities || []).slice(0, 15)
      caps.forEach(cap => {
        const item = document.createElement('div')
        item.className = `cp-cap-item ${cap.status || 'missing'}`
        item.innerHTML = `<span>${Utils.htmlEscape(cap.label)}</span><em>${this._statusLabel(cap.status)}</em>`
        this.capGrid.appendChild(item)
      })
    }).catch(() => {
      this.modeBadge.textContent = '读取失败'
      this.modeText.textContent = '能力矩阵暂时不可用'
    })
    this._refreshBotImportPreview()
  },

  _refreshBotImportPreview() {
    if (!this.api || !this.api.previewBotImport) return
    this.importMsg.textContent = ''
    this.api.previewBotImport().then(preview => {
      this.importList.innerHTML = ''
      if (!preview?.available) {
        this.importSummary.textContent = '未检测到 Bot data。可通过 DESKPET_BOT_DATA_PATH 指定。'
        this.importRun.disabled = true
        return
      }
      const total = (preview.categories || []).filter(c => c.available).length
      this.importSummary.textContent = `检测到 ${total} 类可导入项目，来源：${preview.source || '自动探测'}`
      ;(preview.categories || []).forEach(cat => {
        const row = document.createElement('label')
        row.className = `cp-import-row ${cat.available ? '' : 'disabled'}`
        const checked = cat.available && cat.defaultSelected ? 'checked' : ''
        const disabled = cat.available ? '' : 'disabled'
        row.innerHTML = `
          <input type="checkbox" data-category="${Utils.htmlEscape(cat.id)}" ${checked} ${disabled}>
          <span class="cp-import-name">${Utils.htmlEscape(cat.label)}</span>
          <span class="cp-import-count">${cat.count || 0}</span>
          ${cat.sensitive ? '<span class="cp-import-sensitive">敏感</span>' : ''}`
        this.importList.appendChild(row)
      })
      this.importRun.disabled = !(preview.categories || []).some(c => c.available)
    }).catch(() => {
      this.importSummary.textContent = '导入预览读取失败'
      this.importRun.disabled = true
    })
  },

  _runBotImport() {
    if (!this.api || !this.api.importBotDataWithOptions) return
    const include = {}
    this.importList.querySelectorAll('input[type="checkbox"]').forEach(input => {
      include[input.dataset.category] = input.checked
    })
    if ((include.apiKeys || include.memory) && !confirm('你勾选了敏感项目。确认复制 API Key 或记忆到桌宠本地 data？')) return
    this.importRun.disabled = true
    this.importRun.textContent = '导入中...'
    this.importMsg.textContent = ''
    this.api.importBotDataWithOptions({ include }).then(result => {
      if (result?.success) {
        const count = Object.values(result.copied || {}).reduce((sum, value) => sum + Number(value || 0), 0)
        this.importMsg.textContent = `已导入 ${count} 项`
        this.importMsg.style.color = 'var(--accent)'
        this._refreshBotOverview()
        this._refreshKeys()
      } else {
        this.importMsg.textContent = result?.error || '导入失败'
        this.importMsg.style.color = 'var(--danger)'
      }
    }).catch(() => {
      this.importMsg.textContent = '导入失败'
      this.importMsg.style.color = 'var(--danger)'
    }).finally(() => {
      this.importRun.disabled = false
      this.importRun.textContent = '导入所选项目'
    })
  },

  _refreshBotPersonas() {
    if (!this.api) return
    this._cmd('getPersonas').then(r => {
      const personas = r?.payload?.personas || []
      this.botPersonaSel.innerHTML = '<option value="">— 选择人格 —</option>'
      personas.forEach(p => {
        const o = document.createElement('option')
        o.value = p.name; o.textContent = p.name + (p.description ? ' - ' + p.description : '')
        this.botPersonaSel.appendChild(o)
      })
    })
  },

  _buildBotModels() {
    const defaultProv = this.botProv.value || 'opencode'
    this.botProv.innerHTML = ''
    for (const [k, p] of Object.entries(PROVIDERS)) { const o = document.createElement('option'); o.value = k; o.textContent = p.name; this.botProv.appendChild(o) }
    this.botProv.value = defaultProv
    this._buildBotModelList()
  },

  _buildBotModelList() {
    const ms = PROVIDERS[this.botProv.value]?.models || []
    this.botMod.innerHTML = ''
    for (const m of ms) { const o = document.createElement('option'); o.value = m.id; o.textContent = m.name; this.botMod.appendChild(o) }
  },

  _refreshBotStatus() {
    if (!this.api) return
    this.api.getBotStatus().then(s => {
      const c = s?.connected || false
      this.connected = c
      this.botDot.className = 'cp-dot' + (c ? ' on' : '')
      this.botStatus.textContent = c ? '已连接' : '未连接'
      this.botConnBtn.textContent = c ? '断开' : '连接'
      this.botModel.textContent = c ? `${s?.provider||''} / ${s?.model||''}` : '—'
      const dis = !c
      ;[this.botProv, this.botMod, this.botGid, this.botGmsg, this.botMsgSend, this.botMsgRefresh,
        this.botWhitelist, this.botPersonaSel, this.botPersonaRefresh, this.botMemoryRefresh,
        this.botAgentStatusBtn, this.botToolsBtn, this.botVoiceBtn, this.botConfigBtn].forEach(e => e ? (e.disabled = dis) : null)
      this.botSwS.style.opacity = dis ? '.35' : '1'
      this.botSwT.style.opacity = dis ? '.35' : '1'
      this.botSwM.style.opacity = dis ? '.35' : '1'
      this._renderBridgeGrid(s)
    }).catch(() => {})
  },

  _renderBridgeGrid(status = {}) {
    if (!this.bridgeGrid) return
    const caps = ['status', 'chat', 'agent', 'persona', 'memory', 'summary', 'tool', 'voice', 'config']
    const remoteCaps = Array.isArray(status.permissions) ? status.permissions : (Array.isArray(status.remote?.capabilities) ? status.remote.capabilities : [])
    const remoteKnown = !!status.remoteSupported || remoteCaps.length > 0
    this.bridgeGrid.innerHTML = caps.map(cap => {
      const ok = cap === 'status' || cap === 'chat' || !remoteKnown ? (cap === 'status' || cap === 'chat') : remoteCaps.includes(cap)
      const label = ok ? '可用' : '未声明'
      return `<div class="cp-bridge-cap ${ok ? 'ok' : ''}"><span>${cap}</span><em>${label}</em></div>`
    }).join('')
    if (this.botProtocol) {
      this.botProtocol.textContent = status.error
        ? `桥接状态：${status.error}`
        : `本地协议 v${status.protocol?.version || 2}，远端：${remoteKnown ? '已返回能力信息' : '旧版/未声明能力'}`
    }
  },

  _showBridgeQuery(command, title) {
    if (!this.api || !this.botProtocol) return
    this.botProtocol.textContent = `${title} 读取中...`
    this._cmd(command).then(r => {
      const payload = r?.payload || r?.remote || r
      const error = r?.error || payload?.error
      if (error) {
        this.botProtocol.textContent = `${title} 不可用：${error}`
        return
      }
      this.botProtocol.textContent = `${title}：\n${JSON.stringify(payload, null, 2).slice(0, 4000)}`
    }).catch(e => {
      this.botProtocol.textContent = `${title} 读取失败：${e.message}`
    })
  },

  _toggleBot() {
    if (!this.api) return
    if (this.connected) {
      this.botConnBtn.textContent = '断开中...'
      this.api.sendBotCommand('disconnect', {}).then(() => { this._refreshBotStatus() })
    } else {
      this.botConnBtn.textContent = '连接中...'; this.botConnBtn.disabled = true
      this.api.setConfig('bot.host', this.botHost.value || '127.0.0.1')
      this.api.setConfig('bot.port', parseInt(this.botPort.value) || 9600)
      this.api.sendBotCommand('connect', { host: this.botHost.value || '127.0.0.1', port: parseInt(this.botPort.value) || 9600 }).then(r => {
        this.botConnBtn.disabled = false
        if (r && r.error) { this.botConnBtn.textContent = '连接失败'; this.botStatus.textContent = r.error }
        else setTimeout(() => this._refreshBotStatus(), 1500)
      })
    }
  },

  _cmd(command, payload) {
    return this.api ? this.api.sendBotCommand(command, payload).then(r => r || {}) : Promise.resolve({})
  },

  open() {
    if (this.isOpen) return
    ChatOverlay.close(); DebugPanel.close()
    this.isOpen = true; this.el.classList.add('open')
    const s = CP_PRESETS[this.sizeSelect.value] || CP_PRESETS.large
    if (this.api) this.api.resizePet(s[0], s[1])
    this._switchNav('model')
  },

  close() {
    if (!this.isOpen) return
    this.isOpen = false
    this.el.classList.remove('open')
    if (this.api) this.api.resizePet(140, 160)
  },

  toggle() { this.isOpen ? this.close() : this.open() },

  destroy() { this.cleanupFns.forEach(f => f()); this.cleanupFns = []; if (this.el && this.el.parentNode) this.el.parentNode.removeChild(this.el) },
}
