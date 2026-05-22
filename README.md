# 莲莲桌宠

莲莲桌宠是莲莲Bot 的桌面扩展工具，也可以作为独立桌面 AI 伴侣运行。它现在承担三件事：

- 桌面陪伴：透明置顶宠物、气泡、状态动作、拖拽、贴边、睡眠、快捷键唤起。
- 本地副本：导入 Bot 的人格、lore、Agent 配置、语音资产，并在本机独立聊天。
- Bot 延伸：通过本地 WebSocket 桥接 Bot，复用远端人格、记忆、Agent、工具、语音和配置状态。

## 快速启动

双击：

```bat
启动桌宠.bat
```

开发命令：

```bash
npm install
npm start
```

打包便携版：

```bash
npm run pack:dist
```

默认数据目录是用户目录下的桌宠数据目录。需要覆盖时使用：

```bash
set DESKPET_DATA_DIR=<YOUR_DATA_DIR>
```

## 三种运行模式

| 模式 | 说明 | 适合场景 |
| --- | --- | --- |
| 独立模式 | 使用桌宠自己的配置、API key、人格、记忆和 Agent。 | 不开 Bot，只想要桌面 AI。 |
| 复制模式 | 从 Bot 项目导入非敏感配置、人设、lore、Agent 配置和语音资产。 | 想让桌宠变成 Bot 的本地副本。 |
| 桥接模式 | 通过 `127.0.0.1:9600` 连接 Bot 的 pet bridge。 | 想复用正在运行的 Bot 能力。 |

Bot 探测支持这些环境变量：

```bash
set DESKPET_BOT_PROJECT_DIR=<YOUR_BOT_PROJECT_DIR>
set DESKPET_BOT_DATA_PATH=<YOUR_BOT_DATA_DIR>
set DESKPET_BOT_AGENT_DIR=<YOUR_BOT_AGENT_DIR>
```

桥接默认只连本机地址。需要远程地址时，在控制面板中手动配置，并自行确认网络和权限边界。

## 主要功能

| 功能 | 当前能力 |
| --- | --- |
| AI 聊天 | 支持多供应商配置、上下文、长期记忆、人格 runtime plan、lore、思考/搜索开关和回复安全兜底。 |
| 快捷指令 | 支持“帮我选”“吐槽我”“帮我说话”“联网查看”“AI状态”“AI诊断”等桌面入口。 |
| 人格 | 可导入 Bot 人格/lore，诊断 frontmatter 字段，读取 `voice_id`、`voice_asset_id`、`voice_style`。 |
| Agent | 本地工具 registry、工具开关、危险操作确认、执行日志、计划模式、记忆工具、图片工具。 |
| 语音 | 支持 edge-tts、MiMo TTS、MiMo voiceclone；支持自动朗读、单条朗读、语音资产绑定和 STT 输入。 |
| 视觉 | 支持图片粘贴/拖拽/选择文件、图片历史、最近图片分析、屏幕截图分析和视觉上下文注入。 |
| 桌宠体验 | 支持 idle/thinking/listening/speaking/searching/working/sleeping/error/proud 状态和多种动作。 |
| 提醒 | 支持普通提醒、番茄钟、到点气泡和状态反馈。 |
| Bot 桥接 | 桌宠端协议覆盖 status/chat/agent/persona/memory/summary/tool/voice/config。Bot 侧旧协议缺项会显示不可用，不假装成功。 |

## 常用入口

- 双击桌宠：打开聊天。
- 右击桌宠：打开菜单、控制面板、点击穿透、贴边、隐藏或退出。
- `CommandOrControl+Shift+L`：唤起聊天。
- `CommandOrControl+Shift+A`：唤起 Agent 输入。
- 控制面板：管理 Bot、插件、人格、Agent、语音、视觉和宠物体验。

快捷键可在控制面板的桌宠体验页调整。

## 语音配置

语音能力默认关闭，需要在控制面板启用对应插件。

- `edge-tts`：适合本机快速朗读。
- `mimo-v2.5-tts`：普通 MiMo TTS。
- `mimo-v2.5-tts-voiceclone`：语音克隆，配合语音资产使用。

人格文件可声明：

```yaml
voice_id: <VOICE_ID>
voice_asset_id: <VOICE_ASSET_ID>
voice_style: <VOICE_STYLE>
```

API key 只写入本地数据目录，不写入仓库文档。

## 图片与屏幕感知

聊天支持：

- 粘贴图片。
- 拖拽图片。
- 从文件选择图片。
- 使用“这张图是什么”“刚才屏幕上是什么”等快捷入口。

屏幕感知有四档：

| 档位 | 说明 |
| --- | --- |
| off | 关闭。 |
| low | 低频分析，适合长期挂着。 |
| medium | 中频分析，适合工作陪伴。 |
| high | 高频分析，只建议临时使用。 |

如果没有图片或截图上下文，桌宠会明确提示“还没有可用图片或屏幕截图”，不会编造看见的内容。

## Agent

Agent 能力默认面向桌面渠道：

- web_search / web_fetch
- 文件读写、grep、shell
- 计划工具
- 长期记忆工具
- 图片历史和图片分析工具
- 工具执行日志
- 危险工具确认卡片

工具根目录、危险策略和启用状态都在控制面板配置。涉及危险操作时，桌宠会等待用户允许或拒绝。

## 宠物资产包

控制面板可以指定资产包目录。目录里可放 `pet-asset.json`：

```json
{
  "name": "example-pack",
  "type": "image-sequence",
  "states": {
    "idle": "idle.png",
    "thinking": "thinking.png",
    "sleeping": "sleeping.png"
  },
  "sequences": {
    "proud": ["proud-1.png", "proud-2.png"]
  }
}
```

支持的类型：

- `image`
- `image-sequence`
- `live2d`
- `three`

Live2D 和 3D 字段已预留，当前以安全解析和资源定位为主。

## Bot 桥接

桌宠端支持协议 v2：

- `status`
- `chat`
- `agent`
- `persona`
- `memory`
- `summary`
- `tool`
- `voice`
- `config`

如果 Bot 侧 pet bridge 仍是旧协议，控制面板会显示远端能力不可用或不支持。桌宠不会保存真实服务器信息；远程地址、端口和权限应由用户在本地环境配置。

## 故障排查

| 现象 | 处理 |
| --- | --- |
| 桌宠启动但不聊天 | 检查控制面板 API key、供应商、模型和维护模式。 |
| Bot 连接失败 | 确认 Bot bridge 是否启动、地址是否为本机或用户明确配置的地址、端口是否一致。 |
| TTS 没声音 | 检查 TTS 插件是否启用、provider 是否可用、人格语音资产是否存在。 |
| 图片分析失败 | 检查视觉模型/API key，确认图片历史里有有效图片。 |
| 屏幕分析失败 | 检查屏幕感知插件是否启用，Windows 权限和截图超时设置是否正常。 |
| Agent 工具不可用 | 检查工具开关、危险策略、工具根目录和执行日志。 |
| 打包失败 | 先运行 `npm install`，再运行 `npm run pack` 或 `npm run pack:dist`。 |

## 验证命令

```bash
node test-headless.js
node test\core-behavior.test.js
node test\core.test.js
npm audit --omit=optional
```

Electron 冒烟启动可直接运行：

```bash
npm start
```

本项目不会自动部署、重启 Bot 或推送仓库；这些操作必须由用户明确确认。
