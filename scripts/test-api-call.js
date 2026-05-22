const path = require('path')
const projectRoot = path.resolve(__dirname, '..')
const { PROVIDERS, KEY_FILES } = require(path.join(projectRoot, 'src/core/constants'))
const os = require('os')
const fs = require('fs')

const dir = process.env.DESKPET_DATA_DIR || path.join(os.homedir(), '.lianlian-pet', 'data')
const provider = fs.readFileSync(path.join(dir, 'ai-provider.txt'), 'utf-8').trim()
const model = fs.readFileSync(path.join(dir, 'ai-model.txt'), 'utf-8').trim()
const keyFile = KEY_FILES[provider]
const apiKey = keyFile ? fs.readFileSync(keyFile, 'utf-8').trim() : ''
const baseURL = PROVIDERS[provider].baseURL

console.log('Provider:', provider, '| Model:', model)
console.log('BaseURL:', baseURL)
console.log('Key prefix:', apiKey ? apiKey.slice(0, 5) : 'NONE')

const body = { model, messages: [{ role: 'user', content: '回复"你好"两个字' }], max_tokens: 50 }

fetch(baseURL + '/chat/completions', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
  body: JSON.stringify(body),
}).then(async r => {
  console.log('Status:', r.status)
  const text = await r.text()
  console.log('Body:', text.slice(0, 500))
}).catch(e => console.error('Error:', e.message))
