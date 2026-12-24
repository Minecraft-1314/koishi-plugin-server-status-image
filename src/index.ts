import { Schema, Context, segment, Logger } from 'koishi'
import { } from 'koishi-plugin-puppeteer'
import fs from 'fs'
import os from 'os'
import path from 'path'
import type { PluginConfig } from './types'
import { formatUptime, fetchAvatar } from './utils'
import { getCPUUsage, getCPUInfo, getDiskInfo, getNetworkTotal, getNetworkInterface } from './collect'
import { generateStatusImage } from './render'

export const name = 'server-status-image'
export const inject = {
  required: ['puppeteer'],
  optional: [],
}

const logger = new Logger(name)

export const Config: Schema<PluginConfig> = Schema.object({
  enableCPU: Schema.boolean().default(true).description('显示 CPU 使用率及详细信息'),
  enableRAM: Schema.boolean().default(true).description('显示内存使用率'),
  enableDisk: Schema.boolean().default(true).description('显示硬盘使用率'),
  enableUptime: Schema.boolean().default(true).description('显示运行时间'),
  enableNetworkUpSpeed: Schema.boolean().default(true).description('显示网络上行速度（5秒采样）'),
  enableNetworkDownSpeed: Schema.boolean().default(true).description('显示网络下行速度（5秒采样）'),
  enableNetworkStatus: Schema.boolean().default(false).description('显示网络接口详情'),
  screenshotQuality: Schema.number().min(1).max(100).default(80).description('截图质量 (1-100)'),
}).description('服务器状态图配置')

export async function apply(ctx: Context, config: PluginConfig) {
  const pluginRoot = __dirname
  const sourceDir = path.resolve(pluginRoot, '../source')
  const fontPath = path.resolve(sourceDir, '荆南麦圆体.otf')
  const bgPath = path.resolve(sourceDir, 'qzbknd.png')

  ctx.command('status', '生成服务器状态图')
    .action(async ({ session }) => {
      if (!session) return

      try {
        let botName = os.hostname()
        let botId = ''
        let avatarUrl = ''
        if (session.bot) {
          const bot: any = session.bot
          botName = bot.username || bot.name || (bot.user && bot.user.name) || bot.selfId || os.hostname()
          botId = bot.selfId || ''
          // QQ 官方机器人 selfId 为 appid，不是 QQ 号，headimg_dl 不可用；优先使用 bot.avatar，
          // 仅 OneBot 等以 QQ 号作为 selfId 的平台才回退到 headimg_dl。
          if (bot.avatar) {
            avatarUrl = bot.avatar
          } else if (bot.selfId && /^\d+$/.test(String(bot.selfId)) && session.platform !== 'qq') {
            avatarUrl = `https://q.qlogo.cn/headimg_dl?dst_uin=${bot.selfId}&spec=100`
          }
        }

        const uptime = os.uptime()
        const nodeVer = process.version
        const v8Ver = process.versions.v8 || 'unknown'
        const totalMem = os.totalmem()
        const freeMem = os.freemem()
        const usedMem = totalMem - freeMem
        const ramPercent = Math.round((usedMem / totalMem) * 100)

        let osPretty = ''
        try {
          const rel = fs.readFileSync('/etc/os-release', 'utf-8')
          const m = rel.match(/PRETTY_NAME="(.+)"/)
          if (m) osPretty = m[1]
        } catch {}
        if (!osPretty) osPretty = `${os.type()} ${os.release()}`

        const cpuInfo = getCPUInfo()
        const netBefore = getNetworkTotal()
        const t0 = Date.now()

        const cpuUsagePromise = getCPUUsage()
        const avatarPromise = avatarUrl ? fetchAvatar(avatarUrl) : Promise.resolve('')
        const [cpuPercent, avatarDataUrl] = await Promise.all([cpuUsagePromise, avatarPromise])

        let elapsed = Date.now() - t0
        const minWindow = 3000
        if (elapsed < minWindow) {
          await new Promise(r => setTimeout(r, minWindow - elapsed))
          elapsed = Date.now() - t0
        }

        const netAfter = getNetworkTotal()
        const elapsedSeconds = Math.max(1, elapsed / 1000)
        const rxSpeed = Math.max(0, (netAfter.rx - netBefore.rx) / elapsedSeconds)
        const txSpeed = Math.max(0, (netAfter.tx - netBefore.tx) / elapsedSeconds)

        const diskInfo = config.enableDisk ? getDiskInfo() : null
        const networkInterface = config.enableNetworkStatus ? getNetworkInterface() : undefined

        const imageBuffer = await generateStatusImage(
          ctx, config, fontPath, bgPath,
          {
            botName, botId, avatarDataUrl, osPretty, uptime, nodeVer, v8Ver,
            cpuPercent, cpuInfo, ramPercent, usedMem, totalMem,
            diskInfo, netRxSpeed: rxSpeed, netTxSpeed: txSpeed, networkInterface,
          }
        )
        await session.send(segment.image(imageBuffer, 'image/jpeg'))
      } catch (e) {
        logger.error('生成状态图失败', e)
        const errMsg = e instanceof Error ? e.message : String(e)
        await session.send(`❌ 状态图生成失败\n原因：${errMsg}\n\n回退信息：\n主机: ${os.hostname()}\n${os.type()} ${os.release()}\n运行: ${formatUptime(os.uptime())}\nNode: ${process.version}`)
      }
    })
}