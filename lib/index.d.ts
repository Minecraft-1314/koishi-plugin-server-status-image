import { Schema, Context } from 'koishi';
import type { PluginConfig } from './types';
export declare const name = "server-status-image";
export declare const inject: {
    required: string[];
    optional: never[];
};
export declare const Config: Schema<PluginConfig>;
export declare function apply(ctx: Context, config: PluginConfig): Promise<void>;
