import { Context } from 'koishi';
import type { PluginConfig, StatusData } from './types';
export declare function generateStatusImage(ctx: Context, config: PluginConfig, fontFilePath: string, backgroundImagePath: string, data: StatusData): Promise<Buffer>;
