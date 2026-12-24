"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.Config = exports.inject = exports.name = void 0;
exports.apply = apply;
const koishi_1 = require("koishi");
const fs_1 = __importDefault(require("fs"));
const os_1 = __importDefault(require("os"));
const path_1 = __importDefault(require("path"));
const utils_1 = require("./utils");
const collect_1 = require("./collect");
const render_1 = require("./render");
exports.name = 'server-status-image';
exports.inject = {
    required: ['puppeteer'],
    optional: [],
};
const logger = new koishi_1.Logger(exports.name);
exports.Config = koishi_1.Schema.object({
    enableCPU: koishi_1.Schema.boolean().default(true).description('显示 CPU 使用率及详细信息'),
    enableRAM: koishi_1.Schema.boolean().default(true).description('显示内存使用率'),
    enableDisk: koishi_1.Schema.boolean().default(true).description('显示硬盘使用率'),
    enableUptime: koishi_1.Schema.boolean().default(true).description('显示运行时间'),
    enableNetworkUpSpeed: koishi_1.Schema.boolean().default(true).description('显示网络上行速度（5秒采样）'),
    enableNetworkDownSpeed: koishi_1.Schema.boolean().default(true).description('显示网络下行速度（5秒采样）'),
    enableNetworkStatus: koishi_1.Schema.boolean().default(false).description('显示网络接口详情'),
    screenshotQuality: koishi_1.Schema.number().min(1).max(100).default(80).description('截图质量 (1-100)'),
}).description('服务器状态图配置');
async function apply(ctx, config) {
    const pluginRoot = __dirname;
    const sourceDir = path_1.default.resolve(pluginRoot, '../source');
    const fontPath = path_1.default.resolve(sourceDir, '荆南麦圆体.otf');
    const bgPath = path_1.default.resolve(sourceDir, 'qzbknd.png');
    ctx.command('status', '生成服务器状态图')
        .action(async ({ session }) => {
        if (!session)
            return;
        try {
            let botName = os_1.default.hostname();
            let botId = '';
            let avatarUrl = '';
            if (session.bot) {
                const bot = session.bot;
                botName = bot.username || bot.name || (bot.user && bot.user.name) || bot.selfId || os_1.default.hostname();
                botId = bot.selfId || '';
                // QQ 官方机器人 selfId 为 appid，不是 QQ 号，headimg_dl 不可用；优先使用 bot.avatar，
                // 仅 OneBot 等以 QQ 号作为 selfId 的平台才回退到 headimg_dl。
                if (bot.avatar) {
                    avatarUrl = bot.avatar;
                }
                else if (bot.selfId && /^\d+$/.test(String(bot.selfId)) && session.platform !== 'qq') {
                    avatarUrl = `https://q.qlogo.cn/headimg_dl?dst_uin=${bot.selfId}&spec=100`;
                }
            }
            const uptime = os_1.default.uptime();
            const nodeVer = process.version;
            const v8Ver = process.versions.v8 || 'unknown';
            const totalMem = os_1.default.totalmem();
            const freeMem = os_1.default.freemem();
            const usedMem = totalMem - freeMem;
            const ramPercent = Math.round((usedMem / totalMem) * 100);
            let osPretty = '';
            try {
                const rel = fs_1.default.readFileSync('/etc/os-release', 'utf-8');
                const m = rel.match(/PRETTY_NAME="(.+)"/);
                if (m)
                    osPretty = m[1];
            }
            catch { }
            if (!osPretty)
                osPretty = `${os_1.default.type()} ${os_1.default.release()}`;
            const cpuInfo = (0, collect_1.getCPUInfo)();
            const netBefore = (0, collect_1.getNetworkTotal)();
            const t0 = Date.now();
            const cpuUsagePromise = (0, collect_1.getCPUUsage)();
            const avatarPromise = avatarUrl ? (0, utils_1.fetchAvatar)(avatarUrl) : Promise.resolve('');
            const [cpuPercent, avatarDataUrl] = await Promise.all([cpuUsagePromise, avatarPromise]);
            let elapsed = Date.now() - t0;
            const minWindow = 3000;
            if (elapsed < minWindow) {
                await new Promise(r => setTimeout(r, minWindow - elapsed));
                elapsed = Date.now() - t0;
            }
            const netAfter = (0, collect_1.getNetworkTotal)();
            const elapsedSeconds = Math.max(1, elapsed / 1000);
            const rxSpeed = Math.max(0, (netAfter.rx - netBefore.rx) / elapsedSeconds);
            const txSpeed = Math.max(0, (netAfter.tx - netBefore.tx) / elapsedSeconds);
            const diskInfo = config.enableDisk ? (0, collect_1.getDiskInfo)() : null;
            const networkInterface = config.enableNetworkStatus ? (0, collect_1.getNetworkInterface)() : undefined;
            const imageBuffer = await (0, render_1.generateStatusImage)(ctx, config, fontPath, bgPath, {
                botName, botId, avatarDataUrl, osPretty, uptime, nodeVer, v8Ver,
                cpuPercent, cpuInfo, ramPercent, usedMem, totalMem,
                diskInfo, netRxSpeed: rxSpeed, netTxSpeed: txSpeed, networkInterface,
            });
            await session.send(koishi_1.segment.image(imageBuffer, 'image/jpeg'));
        }
        catch (e) {
            logger.error('生成状态图失败', e);
            const errMsg = e instanceof Error ? e.message : String(e);
            await session.send(`❌ 状态图生成失败\n原因：${errMsg}\n\n回退信息：\n主机: ${os_1.default.hostname()}\n${os_1.default.type()} ${os_1.default.release()}\n运行: ${(0, utils_1.formatUptime)(os_1.default.uptime())}\nNode: ${process.version}`);
        }
    });
}
