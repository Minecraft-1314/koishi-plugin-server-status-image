export interface PluginConfig {
    enableCPU: boolean;
    enableRAM: boolean;
    enableDisk: boolean;
    enableUptime: boolean;
    enableNetworkUpSpeed: boolean;
    enableNetworkDownSpeed: boolean;
    enableNetworkStatus: boolean;
    screenshotQuality: number;
}
export interface CpuInfo {
    name: string;
    cores: {
        physical: number;
        logical: number;
    };
    maxFreq: string;
    curFreq: string;
}
export interface DiskInfo {
    total: number;
    used: number;
    percent: number;
}
export interface NetworkTotal {
    rx: number;
    tx: number;
    iface: string;
}
export interface StatusData {
    botName: string;
    botId: string;
    avatarDataUrl: string;
    osPretty: string;
    uptime: number;
    nodeVer: string;
    v8Ver: string;
    cpuPercent: number;
    cpuInfo: CpuInfo;
    ramPercent: number;
    usedMem: number;
    totalMem: number;
    diskInfo: DiskInfo | null;
    netRxSpeed: number;
    netTxSpeed: number;
    networkInterface?: string;
}
