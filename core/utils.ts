import { App, TFile, TFolder, normalizePath } from "obsidian";

export const DEBUG = false;

export function debug(...args: unknown[]): void {
	if (DEBUG) {
		// eslint-disable-next-line no-console
		console.log("[gallery-forge]", ...args);
	}
}

export function todayIso(): string {
	return new Date().toISOString().slice(0, 10);
}

export function todayIsoFull(): string {
	return new Date().toISOString();
}

export function timestampSafe(): string {
	return new Date().toISOString().replace(/[:.]/g, "-");
}

export function joinPath(...parts: string[]): string {
	const joined = parts
		.filter((p) => p && p.length > 0)
		.map((p) => p.replace(/^\/+|\/+$/g, ""))
		.join("/");
	return normalizePath(joined);
}

export function cleanDisplayName(fileName: string): string {
	const withoutExt = fileName.replace(/\.[^.]+$/, "");
	const spaced = withoutExt.replace(/[_-]+/g, " ");
	const collapsed = spaced.replace(/\s+/g, " ").trim();
	return collapsed
		.split(" ")
		.map((word) => (word.length === 0 ? "" : word[0].toUpperCase() + word.slice(1)))
		.join(" ");
}

export function sanitizeFilename(name: string): string {
	const cleaned = name.replace(/[^a-zA-Z0-9\- ]/g, "").replace(/\s+/g, " ").trim();
	if (cleaned.length === 0) {
		return `untitled-${Date.now()}`;
	}
	return cleaned;
}

export function sanitizeSlug(name: string): string {
	const cleaned = name
		.toLowerCase()
		.replace(/[^a-z0-9\- ]/g, "")
		.replace(/\s+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^-+|-+$/g, "");
	if (cleaned.length === 0) {
		return `untitled-${Date.now()}`;
	}
	return cleaned;
}

export async function ensureFolder(app: App, folderPath: string): Promise<void> {
	if (!folderPath || folderPath === "/" || folderPath === "") return;
	const normalized = normalizePath(folderPath);
	const existing = app.vault.getAbstractFileByPath(normalized);
	if (existing instanceof TFolder) return;
	if (existing) {
		throw new Error(`Path exists but is not a folder: ${normalized}`);
	}
	try {
		await app.vault.createFolder(normalized);
	} catch (err) {
		const again = app.vault.getAbstractFileByPath(normalized);
		if (!(again instanceof TFolder)) {
			throw err;
		}
	}
}

export async function uniqueFilePath(app: App, basePath: string): Promise<string> {
	const normalized = normalizePath(basePath);
	if (!app.vault.getAbstractFileByPath(normalized)) {
		return normalized;
	}
	const match = normalized.match(/^(.*?)(\.[^.\/]+)$/);
	const stem = match ? match[1] : normalized;
	const ext = match ? match[2] : "";
	for (let i = 2; i < 1000; i++) {
		const candidate = normalizePath(`${stem} (${i})${ext}`);
		if (!app.vault.getAbstractFileByPath(candidate)) {
			return candidate;
		}
	}
	return normalizePath(`${stem}-${Date.now()}${ext}`);
}

export function extensionFromFormat(format: string): string {
	switch (format) {
		case "webp":
			return "webp";
		case "png":
			return "png";
		case "jpg":
			return "jpg";
		default:
			return "webp";
	}
}

export function mimeFromFormat(format: string): string {
	switch (format) {
		case "webp":
			return "image/webp";
		case "png":
			return "image/png";
		case "jpg":
			return "image/jpeg";
		default:
			return "image/webp";
	}
}

export function parseObsidianUrl(url: string): string | null {
	try {
		if (!url.startsWith("obsidian://")) return null;
		const u = new URL(url);
		const file = u.searchParams.get("file");
		if (!file) return null;
		return normalizePath(decodeURIComponent(file));
	} catch {
		return null;
	}
}

export function stripWikilink(value: string): string {
	const trimmed = value.trim();
	const match = trimmed.match(/^!?\[\[([^\]]+)\]\]$/);
	if (match) {
		const inner = match[1];
		const pipeIdx = inner.indexOf("|");
		return pipeIdx >= 0 ? inner.slice(0, pipeIdx).trim() : inner.trim();
	}
	return trimmed;
}

export function isAbsoluteOsPath(value: string): boolean {
	if (!value) return false;
	if (/^[a-zA-Z]:[\\/]/.test(value)) return true;
	if (value.startsWith("/") && !value.startsWith("//")) {
		return /^\/(Users|home|var|opt|tmp|mnt|media)\//.test(value);
	}
	return false;
}

export function looksLikeAutoThumbnailArtifact(value: string): boolean {
	return /thumbnails\/resized\/.*_[a-f0-9]{8}\.webp$/i.test(value);
}

export function fileInVault(app: App, vaultPath: string): TFile | null {
	if (!vaultPath) return null;
	const normalized = normalizePath(vaultPath);
	const file = app.vault.getAbstractFileByPath(normalized);
	return file instanceof TFile ? file : null;
}

export function firstBodyEmbed(body: string): string | null {
	const match = body.match(/!\[\[([^\]]+)\]\]/);
	if (!match) return null;
	const inner = match[1];
	const pipeIdx = inner.indexOf("|");
	return pipeIdx >= 0 ? inner.slice(0, pipeIdx).trim() : inner.trim();
}

export function dedupeArray<T>(arr: T[]): T[] {
	return Array.from(new Set(arr));
}

export function parseCsvList(value: string): string[] {
	return value
		.split(/[,\n]/)
		.map((s) => s.trim())
		.filter((s) => s.length > 0);
}

export function safeGetFilePath(file: unknown): string | null {
	if (!file || typeof file !== "object") return null;

	try {
		const req = (globalThis as unknown as { require?: (m: string) => unknown }).require;
		if (typeof req === "function") {
			const electron = req("electron") as {
				webUtils?: { getPathForFile?: (f: unknown) => string };
			};
			const p = electron?.webUtils?.getPathForFile?.(file);
			if (typeof p === "string" && p.length > 0) return p;
		}
	} catch {
		/* fall through to legacy .path */
	}

	if ("path" in (file as object)) {
		const p = (file as { path?: unknown }).path;
		if (typeof p === "string" && p.length > 0) return p;
	}
	return null;
}

export function isImageFile(name: string): boolean {
	return /\.(png|jpe?g|webp|gif)$/i.test(name);
}

export function generateId(): string {
	return `gf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function isDesktop(): boolean {
	try {
		return typeof (globalThis as unknown as { require?: unknown }).require === "function";
	} catch {
		return false;
	}
}
