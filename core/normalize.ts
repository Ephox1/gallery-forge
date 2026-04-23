import { App, TFile, TFolder, normalizePath } from "obsidian";
import { GalleryForgeSettings, GalleryPreset } from "../types/preset";
import {
	fileInVault,
	firstBodyEmbed,
	isAbsoluteOsPath,
	joinPath,
	looksLikeAutoThumbnailArtifact,
	parseObsidianUrl,
	stripWikilink,
	timestampSafe,
} from "./utils";

export interface NormalizeOptions {
	preset: GalleryPreset;
	dryRun: boolean;
	recursive: boolean;
	clearDrifted: boolean;
	fallbackOrder: string[];
}

export interface NormalizeLogEntry {
	level: "info" | "ok" | "skip" | "change" | "warn" | "external";
	file: string;
	message: string;
}

export interface NormalizeReport {
	entries: NormalizeLogEntry[];
	changed: number;
	skipped: number;
	backupFolder: string | null;
}

function listMarkdownFiles(app: App, folderPath: string, recursive: boolean): TFile[] {
	const normalized = normalizePath(folderPath);
	const root = app.vault.getAbstractFileByPath(normalized);
	if (!(root instanceof TFolder)) return [];

	const out: TFile[] = [];
	const walk = (folder: TFolder): void => {
		for (const child of folder.children) {
			if (child instanceof TFile && child.extension === "md") {
				out.push(child);
			} else if (child instanceof TFolder && recursive) {
				walk(child);
			}
		}
	};
	walk(root);
	return out;
}

function resolveValueToVaultFile(app: App, value: unknown): string | null {
	if (typeof value !== "string" || value.length === 0) return null;

	const obsUrl = parseObsidianUrl(value);
	if (obsUrl) {
		if (fileInVault(app, obsUrl)) return obsUrl;
		return null;
	}

	const stripped = stripWikilink(value);
	if (!stripped) return null;

	if (fileInVault(app, stripped)) return stripped;
	return null;
}

async function backupFile(
	app: App,
	file: TFile,
	backupRoot: string,
	notesRoot: string,
): Promise<void> {
	const rel = file.path.startsWith(notesRoot + "/")
		? file.path.slice(notesRoot.length + 1)
		: file.path;
	const destPath = joinPath(backupRoot, rel);
	const destFolder = destPath.split("/").slice(0, -1).join("/");
	if (destFolder) {
		const existing = app.vault.getAbstractFileByPath(destFolder);
		if (!(existing instanceof TFolder)) {
			await app.vault.createFolder(destFolder).catch(() => {});
		}
	}
	const content = await app.vault.read(file);
	await app.vault.create(destPath, content);
}

export async function runNormalize(
	app: App,
	settings: GalleryForgeSettings,
	opts: NormalizeOptions,
): Promise<NormalizeReport> {
	const entries: NormalizeLogEntry[] = [];
	const report: NormalizeReport = {
		entries,
		changed: 0,
		skipped: 0,
		backupFolder: null,
	};

	const files = listMarkdownFiles(app, opts.preset.notesFolder, opts.recursive);
	if (files.length === 0) {
		entries.push({
			level: "warn",
			file: opts.preset.notesFolder,
			message: `No markdown files found under ${opts.preset.notesFolder}`,
		});
		return report;
	}

	let backupFolder: string | null = null;

	for (const file of files) {
		const cache = app.metadataCache.getFileCache(file);
		const fm = (cache?.frontmatter ?? null) as Record<string, unknown> | null;
		if (!fm) {
			entries.push({ level: "skip", file: file.path, message: "no frontmatter" });
			report.skipped++;
			continue;
		}

		const canonField = opts.preset.canonicalImageField;
		const canonVal = fm[canonField];
		const canonResolved = resolveValueToVaultFile(app, canonVal);
		if (canonResolved && canonResolved === (typeof canonVal === "string" ? stripWikilink(canonVal) : "")) {
			entries.push({ level: "ok", file: file.path, message: "no change" });
			continue;
		}

		let chosenValue: string | null = null;
		let chosenSource = "";

		if (canonResolved) {
			chosenValue = canonResolved;
			chosenSource = canonField;
		}

		if (!chosenValue) {
			const ordered = [...opts.fallbackOrder];
			const tiered: { value: string; source: string }[] = [];
			for (const field of ordered) {
				const raw = fm[field];
				if (typeof raw !== "string" || raw.length === 0) continue;
				const obsUrl = parseObsidianUrl(raw);
				const candidate = obsUrl ?? stripWikilink(raw);
				if (!candidate) continue;
				if (looksLikeAutoThumbnailArtifact(candidate)) continue;
				if (fileInVault(app, candidate)) {
					tiered.push({ value: candidate, source: field });
				}
			}
			if (tiered.length > 0) {
				chosenValue = tiered[0].value;
				chosenSource = tiered[0].source;
			}
		}

		if (!chosenValue) {
			for (const field of opts.fallbackOrder) {
				const raw = fm[field];
				if (typeof raw !== "string" || raw.length === 0) continue;
				const candidate = parseObsidianUrl(raw) ?? stripWikilink(raw);
				if (candidate && fileInVault(app, candidate)) {
					chosenValue = candidate;
					chosenSource = field;
					break;
				}
			}
		}

		if (!chosenValue) {
			const body = await app.vault.cachedRead(file);
			const embed = firstBodyEmbed(body);
			if (embed && fileInVault(app, embed)) {
				chosenValue = embed;
				chosenSource = "body-embed";
			}
		}

		if (!chosenValue) {
			const anyExternal = Object.entries(fm).find(
				([, v]) => typeof v === "string" && isAbsoluteOsPath(v),
			);
			if (anyExternal) {
				entries.push({
					level: "external",
					file: file.path,
					message: `external path in ${anyExternal[0]}: ${anyExternal[1]}`,
				});
				report.skipped++;
				continue;
			}
			entries.push({ level: "skip", file: file.path, message: "no image" });
			report.skipped++;
			continue;
		}

		const oldVal = typeof canonVal === "string" ? canonVal : "";
		entries.push({
			level: "change",
			file: file.path,
			message: `${canonField} ← ${chosenSource}: ${oldVal} → ${chosenValue}`,
		});

		if (opts.clearDrifted) {
			const toClear = opts.fallbackOrder.filter(
				(f) => f !== canonField && typeof fm[f] === "string" && fm[f] !== "",
			);
			if (toClear.length > 0) {
				entries.push({
					level: "info",
					file: file.path,
					message: `would clear drifted: ${toClear.join(", ")}`,
				});
			}
		}

		if (!opts.dryRun) {
			const resolvedValue = chosenValue;
			if (!backupFolder) {
				backupFolder = joinPath(settings.backupsFolder, timestampSafe());
				const existing = app.vault.getAbstractFileByPath(backupFolder);
				if (!(existing instanceof TFolder)) {
					await app.vault.createFolder(backupFolder);
				}
				report.backupFolder = backupFolder;
			}
			await backupFile(app, file, backupFolder, opts.preset.notesFolder);

			await app.fileManager.processFrontMatter(file, (writeFm) => {
				writeFm[canonField] = resolvedValue;
				if (opts.clearDrifted) {
					for (const f of opts.fallbackOrder) {
						if (f !== canonField && typeof writeFm[f] === "string" && writeFm[f] !== "") {
							writeFm[f] = "";
						}
					}
				}
			});
		}

		report.changed++;
	}

	return report;
}
