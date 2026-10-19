import { Context } from 'koishi'
import type { PluginConfig, StatusData } from './types'
import { escapeHtml, formatBytes, formatUptime, toBase64, createRingSVG } from './utils'

interface StatusPage {
  setViewport(options: { width: number; height: number; deviceScaleFactor?: number }): Promise<void>
  setContent(html: string, options?: { waitUntil?: string | string[]; timeout?: number }): Promise<void>
  screenshot(options: { type?: 'png' | 'jpeg' | 'webp'; quality?: number; encoding?: 'base64' | 'binary'; fullPage?: boolean }): Promise<Buffer>
  close(): Promise<void>
}

export async function generateStatusImage(
  ctx: Context,
  config: PluginConfig,
  fontFilePath: string,
  backgroundImagePath: string,
  data: StatusData
): Promise<Buffer> {
  if (!ctx.puppeteer) throw new Error('Puppeteer 服务未启用')

  const fontBase64 = await toBase64(fontFilePath)
  const bgBase64 = await toBase64(backgroundImagePath)
  if (!fontBase64 || !bgBase64) throw new Error('资源文件加载失败：字体或背景图缺失')

  const rings: { svg: string; label: string; detail: string; extra?: string }[] = []
  if (config.enableCPU) {
    const extra = `${escapeHtml(data.cpuInfo.name)}\n${data.cpuInfo.cores.physical}核/${data.cpuInfo.cores.logical}线程 最大${data.cpuInfo.maxFreq} 当前${data.cpuInfo.curFreq}`
    rings.push({ svg: createRingSVG(data.cpuPercent), label: 'CPU', detail: `${data.cpuPercent}%`, extra })
  }
  if (config.enableRAM) {
    rings.push({ svg: createRingSVG(data.ramPercent), label: 'RAM', detail: `${formatBytes(data.usedMem)} / ${formatBytes(data.totalMem)}` })
  }
  if (config.enableDisk && data.diskInfo) {
    rings.push({ svg: createRingSVG(data.diskInfo.percent), label: 'Disk', detail: `${formatBytes(data.diskInfo.used)} / ${formatBytes(data.diskInfo.total)}` })
  }

  const avatarHtml = data.avatarDataUrl
    ? `<img class="avatar" src="${escapeHtml(data.avatarDataUrl)}" />`
    : ''
  const nameWithId = `${escapeHtml(data.botName)} (${escapeHtml(data.botId)})`

  const netSpeedRow: string[] = []
  if (config.enableNetworkUpSpeed) netSpeedRow.push(`网络上行 ${formatBytes(data.netTxSpeed)}/s`)
  if (config.enableNetworkDownSpeed) netSpeedRow.push(`网络下行 ${formatBytes(data.netRxSpeed)}/s`)

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="UTF-8"><style>
  @font-face { font-family: 'JingNan'; src: url('${fontBase64}'); }
  * { margin:0; padding:0; box-sizing:border-box; }
  body {
    width: 680px;
    font-family: 'JingNan';
    background-image: url('${bgBase64}');
    background-size: cover; background-position: center;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    padding: 30px; gap: 24px;
  }
  .card {
    width: 100%; max-width: 580px;
    background: rgba(255, 255, 255, 0.25);
    backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
    border-radius: 24px; padding: 24px 28px;
    box-shadow: 0 6px 24px rgba(0,0,0,0.08);
    border: 1px solid rgba(255,255,255,0.4);
    color: #111827;
    display: flex; flex-direction: column;
  }
  .info-card { gap: 10px; }
  .stat-card { gap: 16px; }
  .header { display: flex; align-items: center; }
  .avatar { width: 38px; height: 38px; border-radius: 50%; margin-right: 12px; object-fit: cover; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
  .hostname { font-size: 24px; font-weight: 700; color: #111827; }
  .row { font-size: 14px; color: #111827; padding: 2px 0; }
  .row-tag { display: inline-block; background: rgba(255,255,255,0.3); backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px); border-radius: 6px; padding: 2px 10px; margin-right: 8px; }
  .row-flex { display: flex; flex-wrap: wrap; gap: 20px; }
  .rings-section { display: flex; justify-content: center; gap: 24px; flex-wrap: wrap; }
  .ring-item { text-align: center; flex: 1; min-width: 80px; max-width: 160px; display: flex; flex-direction: column; align-items: center; }
  .ring-label { font-size: 14px; font-weight: 600; color: #111827; margin-top: 8px; }
  .ring-detail { font-size: 11px; color: #374151; margin-top: 2px; }
  .ring-extra { font-size: 10px; color: #6b7280; margin-top: 2px; white-space: pre-line; }
  .footer { font-size: 12px; color: #111827; opacity: 0.7; }
</style></head>
<body>
<div class="card info-card">
  <div class="header">${avatarHtml}<span class="hostname">${nameWithId}</span></div>
  <div class="row">Running on ${escapeHtml(data.osPretty)}</div>
  ${config.enableUptime ? `<div class="row">已运行 ${formatUptime(data.uptime)}</div>` : ''}
</div>
<div class="card stat-card">
  ${netSpeedRow.length ? `<div class="row-flex">${netSpeedRow.map(r => `<span class="row-tag">${r}</span>`).join('')}</div>` : ''}
  ${config.enableNetworkStatus && data.networkInterface ? `<div class="row">${escapeHtml(data.networkInterface)}</div>` : ''}
  ${rings.length ? `<div class="rings-section">${rings.map(r => `<div class="ring-item">${r.svg}<div class="ring-label">${r.label}</div><div class="ring-detail">${r.detail}</div>${r.extra ? `<div class="ring-extra">${r.extra}</div>` : ''}</div>`).join('')}</div>` : ''}
  <div class="footer">Node ${data.nodeVer} &amp; V8 ${data.v8Ver}</div>
</div>
</body></html>`

  const page: StatusPage = await ctx.puppeteer.page()
  try {
    await page.setViewport({ width: 680, height: 480, deviceScaleFactor: 2 })
    await page.setContent(html, { waitUntil: 'load', timeout: 15000 })
    const image = await page.screenshot({ type: 'jpeg', quality: config.screenshotQuality, encoding: 'binary', fullPage: true })
    return image
  } finally {
    await page.close()
  }
}