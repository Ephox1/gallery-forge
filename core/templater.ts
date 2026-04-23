import { App, TFile } from "obsidian";
import { debug } from "./utils";

interface TemplaterPlugin {
	templater?: {
		overwrite_file_commands?: (file: TFile) => Promise<void>;
	};
}

export function getTemplaterPlugin(app: App): TemplaterPlugin | null {
	const plugins = (app as unknown as { plugins?: { plugins?: Record<string, unknown> } }).plugins;
	const plugin = plugins?.plugins?.["templater-obsidian"] as TemplaterPlugin | undefined;
	return plugin ?? null;
}

export function containsTemplaterSyntax(content: string): boolean {
	return content.includes("<%");
}

export async function runTemplaterOn(app: App, file: TFile): Promise<boolean> {
	const plugin = getTemplaterPlugin(app);
	if (!plugin?.templater?.overwrite_file_commands) return false;
	try {
		await plugin.templater.overwrite_file_commands(file);
		return true;
	} catch (err) {
		debug("Templater overwrite failed", err);
		return false;
	}
}

export interface TokenContext {
	name: string;
	thumbPath: string;
	originalPath: string;
	date: string;
	isoDate: string;
	category: string;
	status: string;
	tags: string[];
}

export function replaceTokens(content: string, ctx: TokenContext): string {
	let out = content;
	out = out.replace(/\{\{\s*name\s*\}\}/g, ctx.name);
	out = out.replace(/\{\{\s*thumb_path\s*\}\}/g, ctx.thumbPath);
	out = out.replace(/\{\{\s*original_path\s*\}\}/g, ctx.originalPath);
	out = out.replace(/\{\{\s*date\s*\}\}/g, ctx.date);
	out = out.replace(/\{\{\s*iso_date\s*\}\}/g, ctx.isoDate);
	out = out.replace(/\{\{\s*category\s*\}\}/g, ctx.category);
	out = out.replace(/\{\{\s*status\s*\}\}/g, ctx.status);
	out = out.replace(/\{\{\s*tags\s*\}\}/g, ctx.tags.join(", "));
	out = out.replace(/RENAME ME/g, ctx.name);
	out = out.replace(/Print Name Here/g, ctx.name);
	out = out.replace(/image-name\.png/g, ctx.thumbPath);
	return out;
}
