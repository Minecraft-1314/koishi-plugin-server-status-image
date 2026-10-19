"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getCPUUsage = getCPUUsage;
exports.getCPUInfo = getCPUInfo;
exports.getDiskInfo = getDiskInfo;
exports.getNetworkTotal = getNetworkTotal;
exports.parseNetstatIB = parseNetstatIB;
exports.getNetworkInterface = getNetworkInterface;
const fs_1 = __importDefault(require("fs"));
const os_1 = __importDefault(require("os"));
const path_1 = __importDefault(require("path"));
const child_process_1 = require("child_process");
const koishi_1 = require("koishi");
const logger = new koishi_1.Logger('server-status-image');
let cpuCache = null;
let cpuSamplingPromise = null;
async function getCPUUsage() {
    const now = Date.now();
    if (cpuCache && now - cpuCache.timestamp < 5000) {
        return cpuCache.percent;
    }
    if (cpuSamplingPromise) {
        return cpuSamplingPromise;
    }
    cpuSamplingPromise = (async () => {
        const start = os_1.default.cpus();
        await new Promise(r => setTimeout(r, 5000));
        const end = os_1.default.cpus();
        let idle = 0;
        let total = 0;
        const len = Math.min(start.length, end.length);
        for (let i = 0; i < len; i++) {
            const s = start[i].times;
            const e = end[i].times;
            idle += e.idle - s.idle;
            total += (e.user + e.nice + e.sys + e.idle + e.irq) - (s.user + s.nice + s.sys + s.idle + s.irq);
        }
        const percent = total === 0 ? 0 : Math.round((1 - idle / total) * 100);
        cpuCache = { percent, timestamp: Date.now() };
        cpuSamplingPromise = null;
        return percent;
    })();
    return cpuSamplingPromise;
}
function getCPUInfo() {
    let cpuName = os_1.default.cpus()[0]?.model || 'Unknown';
    const logicalCores = os_1.default.cpus().length;
    let physicalCores = logicalCores;
    let maxFreq = 'N/A';
    let curFreq = 'N/A';
    const platform = os_1.default.platform();
    try {
        if (platform === 'linux') {
            try {
                const cpuinfo = fs_1.default.readFileSync('/proc/cpuinfo', 'utf-8');
                const mName = cpuinfo.match(/^model name\s*:\s*(.+)$/m);
                if (mName)
                    cpuName = mName[1].trim();
                const mFreq = cpuinfo.match(/^cpu MHz\s*:\s*([\d.]+)$/m);
                if (mFreq)
                    curFreq = parseFloat(mFreq[1]).toFixed(0) + ' MHz';
                const physIds = [...cpuinfo.matchAll(/^physical id\s*:\s*(\d+)$/gm)].map(m => m[1]);
                const coreIds = [...cpuinfo.matchAll(/^core id\s*:\s*(\d+)$/gm)].map(m => m[1]);
                if (physIds.length) {
                    const pairs = new Set(physIds.map((p, i) => `${p}:${coreIds[i] ?? ''}`));
                    if (pairs.size > 0)
                        physicalCores = pairs.size;
                }
            }
            catch { }
            try {
                const maxRaw = fs_1.default.readFileSync('/sys/devices/system/cpu/cpu0/cpufreq/cpuinfo_max_freq', 'utf-8').trim();
                const mf = parseInt(maxRaw);
                if (!isNaN(mf))
                    maxFreq = (mf / 1000).toFixed(0) + ' MHz';
            }
            catch { }
            try {
                const curRaw = fs_1.default.readFileSync('/sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq', 'utf-8').trim();
                const cf = parseInt(curRaw);
                if (!isNaN(cf))
                    curFreq = (cf / 1000).toFixed(0) + ' MHz';
            }
            catch { }
        }
        else if (platform === 'win32') {
            try {
                const out = (0, child_process_1.execSync)('powershell -NoProfile -Command "Get-CimInstance Win32_Processor | Select-Object Name,NumberOfCores,NumberOfLogicalProcessors,MaxClockSpeed,CurrentClockSpeed | ConvertTo-Json -Compress"', { encoding: 'utf8', timeout: 15000 }).trim();
                const data = JSON.parse(out);
                if (data.Name)
                    cpuName = data.Name;
                if (typeof data.NumberOfCores === 'number')
                    physicalCores = data.NumberOfCores;
                if (typeof data.MaxClockSpeed === 'number')
                    maxFreq = data.MaxClockSpeed + ' MHz';
                if (typeof data.CurrentClockSpeed === 'number' && data.CurrentClockSpeed > 0) {
                    curFreq = data.CurrentClockSpeed + ' MHz';
                }
            }
            catch (e) {
                logger.warn('CPU 信息获取失败 (PowerShell)', e);
            }
        }
        else if (platform === 'darwin') {
            try {
                const out = (0, child_process_1.execSync)('sysctl -n machdep.cpu.brand_string hw.cpufrequency_max hw.cpufrequency hw.physicalcpu hw.logicalcpu', { encoding: 'utf8', timeout: 5000 }).trim();
                const lines = out.split('\n');
                if (lines[0])
                    cpuName = lines[0];
                const maxFreqRaw = parseInt(lines[1], 10);
                if (!isNaN(maxFreqRaw))
                    maxFreq = (maxFreqRaw / 1000000).toFixed(0) + ' MHz';
                const curFreqRaw = parseInt(lines[2], 10);
                if (!isNaN(curFreqRaw))
                    curFreq = (curFreqRaw / 1000000).toFixed(0) + ' MHz';
                physicalCores = parseInt(lines[3], 10) || logicalCores;
            }
            catch (e) {
                logger.warn('CPU 信息获取失败 (sysctl)', e);
            }
        }
    }
    catch { }
    return { name: cpuName, cores: { physical: physicalCores, logical: logicalCores }, maxFreq, curFreq };
}
function getDiskInfo() {
    try {
        const rootPath = os_1.default.platform() === 'win32' ? path_1.default.parse(process.cwd()).root : '/';
        const s = fs_1.default.statfsSync(rootPath);
        const total = s.blocks * s.bsize;
        if (total <= 0)
            return null;
        const free = s.bavail * s.bsize;
        const used = total - free;
        return { total, used, percent: Math.round((used / total) * 100) };
    }
    catch (e) {
        logger.warn('statfsSync 失败，回退到系统命令', e);
    }
    try {
        const platform = os_1.default.platform();
        if (platform === 'linux' || platform === 'darwin') {
            const stdout = (0, child_process_1.execSync)('df -k /', { encoding: 'utf8', timeout: 5000 }).trim();
            const lines = stdout.split('\n').filter(l => l.trim());
            if (lines.length < 2)
                return null;
            const parts = lines[lines.length - 1].split(/\s+/);
            const totalKB = parseInt(parts[1], 10);
            const usedKB = parseInt(parts[2], 10);
            if (isNaN(totalKB) || isNaN(usedKB))
                return null;
            const total = totalKB * 1024;
            const used = usedKB * 1024;
            return { total, used, percent: Math.round((used / total) * 100) };
        }
        else if (platform === 'win32') {
            const out = (0, child_process_1.execSync)('powershell -NoProfile -Command "Get-CimInstance Win32_LogicalDisk -Filter \'DriveType=3\' | Select-Object Size,FreeSpace | ConvertTo-Json -Compress"', { encoding: 'utf8', timeout: 15000 }).trim();
            let disks = JSON.parse(out);
            if (!Array.isArray(disks))
                disks = [disks];
            let total = 0;
            let free = 0;
            for (const d of disks) {
                if (d.Size)
                    total += d.Size;
                if (d.FreeSpace)
                    free += d.FreeSpace;
            }
            if (total <= 0)
                return null;
            const used = total - free;
            return { total, used, percent: Math.round((used / total) * 100) };
        }
        return null;
    }
    catch (e) {
        logger.warn('磁盘信息获取失败', e);
        return null;
    }
}
function getNetworkTotal() {
    const platform = os_1.default.platform();
    if (platform === 'linux') {
        try {
            const data = fs_1.default.readFileSync('/proc/net/dev', 'utf-8');
            const lines = data.split('\n').slice(2);
            for (const line of lines) {
                const parts = line.trim().split(/\s+/);
                if (parts.length < 10)
                    continue;
                const iface = parts[0].replace(':', '');
                if (iface === 'lo')
                    continue;
                return { rx: parseInt(parts[1]) || 0, tx: parseInt(parts[9]) || 0, iface };
            }
        }
        catch { }
        const ifaces = os_1.default.networkInterfaces();
        const name = Object.keys(ifaces).find(k => k !== 'lo') || 'unknown';
        return { rx: 0, tx: 0, iface: name };
    }
    if (platform === 'win32') {
        try {
            const out = (0, child_process_1.execSync)('powershell -NoProfile -Command "Get-NetAdapterStatistics | Where-Object { $_.Name -ne \'Loopback\' } | Select-Object Name,ReceivedBytes,SentBytes | ConvertTo-Json -Compress"', { encoding: 'utf8', timeout: 15000 }).trim();
            let adapters = JSON.parse(out);
            if (!Array.isArray(adapters))
                adapters = [adapters];
            let rx = 0;
            let tx = 0;
            let iface = 'unknown';
            for (const a of adapters) {
                if (a.Name !== 'Loopback' && a.Name.indexOf('Pseudo') === -1) {
                    rx += a.ReceivedBytes || 0;
                    tx += a.SentBytes || 0;
                    iface = a.Name;
                }
            }
            return { rx, tx, iface };
        }
        catch (e) {
            logger.debug('Windows 网络统计获取失败', e);
        }
    }
    if (platform === 'darwin') {
        try {
            const out = (0, child_process_1.execSync)('netstat -ib', { encoding: 'utf8', timeout: 5000 });
            return parseNetstatIB(out);
        }
        catch (e) {
            logger.debug('macOS 网络统计获取失败', e);
        }
    }
    const ifaces = os_1.default.networkInterfaces();
    const name = Object.keys(ifaces).find(k => k !== 'lo') || 'unknown';
    return { rx: 0, tx: 0, iface: name };
}
function parseNetstatIB(output) {
    const exclude = /^(lo0|awdl0|llw0|gif0|stf0|utun\d*|ipsec\d*|tap\d*|tun\d*)$/;
    let rx = 0;
    let tx = 0;
    let iface = 'unknown';
    for (const line of output.split('\n')) {
        const parts = line.trim().split(/\s+/);
        if (parts.length < 10)
            continue;
        if (!parts[2] || !parts[2].startsWith('<Link#'))
            continue;
        const name = parts[0];
        if (exclude.test(name))
            continue;
        const hasAddr = parts.length >= 11;
        const iBytes = parseInt(parts[hasAddr ? 6 : 5], 10);
        const oBytes = parseInt(parts[hasAddr ? 9 : 8], 10);
        if (!isNaN(iBytes))
            rx += iBytes;
        if (!isNaN(oBytes))
            tx += oBytes;
        iface = name;
    }
    return { rx, tx, iface };
}
function getNetworkInterface() {
    try {
        const ifaces = os_1.default.networkInterfaces();
        for (const [name, addrs] of Object.entries(ifaces)) {
            if (name === 'lo' || !addrs)
                continue;
            const ipv4 = addrs.find(a => a.family === 'IPv4' || String(a.family) === '4');
            if (ipv4)
                return `${name} : ${ipv4.address}`;
        }
        return undefined;
    }
    catch {
        return undefined;
    }
}
