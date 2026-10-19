import type { CpuInfo, DiskInfo, NetworkTotal } from './types';
export declare function getCPUUsage(): Promise<number>;
export declare function getCPUInfo(): CpuInfo;
export declare function getDiskInfo(): DiskInfo | null;
export declare function getNetworkTotal(): NetworkTotal;
export declare function parseNetstatIB(output: string): NetworkTotal;
export declare function getNetworkInterface(): string | undefined;
