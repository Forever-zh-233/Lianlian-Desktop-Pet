function normalizeFrontmatterSource(content = '') {
  return String(content || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
}

function normalizeFrontmatterValue(value = '') {
  const text = String(value ?? '').trim()
  if (!text) return ''
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
    return text.slice(1, -1)
  }
  if (/^(true|false)$/i.test(text)) return /^true$/i.test(text)
  if (/^null$/i.test(text)) return null
  return text
}

function parseFrontmatterLines(frontmatterText = '', options = {}) {
  const normalizeValue = options.normalizeValue || normalizeFrontmatterValue
  const firstWins = options.firstWins === true
  const meta = {}
  const rawMeta = {}
  for (const line of String(frontmatterText || '').split(/\n/)) {
    const match = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
    if (!match) continue
    const key = match[1]
    if (firstWins && Object.prototype.hasOwnProperty.call(meta, key)) continue
    rawMeta[key] = match[2]
    meta[key] = normalizeValue(match[2])
  }
  return { meta, rawMeta }
}

function parseFrontmatterDocument(content = '', options = {}) {
  const source = normalizeFrontmatterSource(content)
  if (!source.startsWith('---\n')) {
    return { meta: {}, rawMeta: {}, body: source, hasFrontmatter: false, frontmatterText: '', blocks: [] }
  }
  const end = source.indexOf('\n---', 4)
  if (end < 0) {
    return { meta: {}, rawMeta: {}, body: source, hasFrontmatter: false, frontmatterText: '', blocks: [] }
  }
  const afterEnd = source.slice(end + 4)
  if (afterEnd && !afterEnd.startsWith('\n')) {
    return { meta: {}, rawMeta: {}, body: source, hasFrontmatter: false, frontmatterText: '', blocks: [] }
  }
  const frontmatterText = source.slice(4, end)
  const parsed = parseFrontmatterLines(frontmatterText, options)
  const body = afterEnd.replace(/^\n+/, '')
  return {
    ...parsed,
    body,
    hasFrontmatter: true,
    frontmatterText,
    blocks: [frontmatterText],
  }
}

module.exports = {
  normalizeFrontmatterSource,
  normalizeFrontmatterValue,
  parseFrontmatterLines,
  parseFrontmatterDocument,
}
