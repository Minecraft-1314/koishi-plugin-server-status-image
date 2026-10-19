import fs from 'fs'
import http from 'http'
import https from 'https'
import path from 'path'

const base64Cache = new Map<string, string>()
const avatarCache = new Map<string, string>()

function fetchBuffer(url: string, timeoutMs = 5000, redirects = 0): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https:') ? https : http
    const req = mod.get(url, res => {
      const status = res.statusCode ?? 0
      if (status >= 300 && status < 400 && res.headers.location && redirects < 3) {
        res.resume()
        const next = new URL(res.headers.location, url).toString()
        resolve(fetchBuffer(next, timeoutMs, redirects + 1))
        return
      }
      if (status !== 200) {
        res.resume()
        reject(new Error(`HTTP ${status}`))
        return
      }
      const chunks: Buffer[] = []
      let size = 0
      res.on('data', c => {
        size += c.length
        if (size > 2 * 1024 * 1024) {
          req.destroy(new Error('size limit'))
          return
        }
        chunks.push(c)
      })
      res.on('end', () => resolve(Buffer.concat(chunks)))
    })
    req.setTimeout(timeoutMs, () => req.destroy(new Error('timeout')))
    req.on('error', reject)
  })
}

export async function fetchAvatar(url: string): Promise<string> {
  if (!url) return ''
  const cached = avatarCache.get(url)
  if (cached) return cached
  try {
    const buffer = await fetchBuffer(url)
    if (!buffer.length) return ''
    const mime = url.includes('.gif') ? 'image/gif' : 'image/jpeg'
    const result = `data:${mime};base64,${buffer.toString('base64')}`
    avatarCache.set(url, result)
    return result
  } catch {
    return ''
  }
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B'
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1)
  const v = bytes / Math.pow(k, i)
  return v.toFixed(1) + ' ' + sizes[i]
}

export function formatUptime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0分钟'
  const d = Math.floor(seconds / 86400)
  const h = Math.floor((seconds % 86400) / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const parts: string[] = []
  if (d > 0) parts.push(`${d}天`)
  if (h > 0) parts.push(`${h}小时`)
  parts.push(`${m}分钟`)
  return parts.join('')
}

export async function toBase64(filePath: string): Promise<string> {
  const cached = base64Cache.get(filePath)
  if (cached) return cached
  try {
    const buffer = await fs.promises.readFile(filePath)
    const ext = path.extname(filePath).toLowerCase()
    const mimeMap: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.bmp': 'image/bmp',
      '.otf': 'font/otf',
      '.ttf': 'font/ttf',
      '.woff': 'font/woff',
      '.woff2': 'font/woff2',
    }
    const mime = mimeMap[ext] || 'application/octet-stream'
    const result = `data:${mime};base64,${buffer.toString('base64')}`
    base64Cache.set(filePath, result)
    return result
  } catch {
    return ''
  }
}

export function getRingColor(percent: number): string {
  if (percent > 70) return '#3b82f6'
  if (percent > 30) return '#60a5fa'
  return '#93c5fd'
}

export function createRingSVG(percent: number, size = 100): string {
  const strokeWidth = 7
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (Math.min(Math.max(percent, 0), 100) / 100) * circumference
  const color = getRingColor(percent)
  const cx = size / 2
  const cy = size / 2
  return [
    `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="display:block; margin:0 auto;">`,
    `  <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="rgba(0,0,0,0.08)" stroke-width="${strokeWidth}"/>`,
    `  <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round"`,
    `    stroke-dasharray="${circumference}" stroke-dashoffset="${offset}" transform="rotate(-90 ${cx} ${cy})"`,
    `    style="filter: drop-shadow(0 0 6px ${color}88);"/>`,
    `  <text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="#111827" font-size="22" font-weight="bold">${percent}%</text>`,
    `</svg>`,
  ].join('\n')
}