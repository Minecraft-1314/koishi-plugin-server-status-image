export declare function fetchAvatar(url: string): Promise<string>;
export declare function escapeHtml(text: string): string;
export declare function formatBytes(bytes: number): string;
export declare function formatUptime(seconds: number): string;
export declare function toBase64(filePath: string): Promise<string>;
export declare function getRingColor(percent: number): string;
export declare function createRingSVG(percent: number, size?: number): string;
