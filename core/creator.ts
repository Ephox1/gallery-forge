import { App, Notice, TFile, normalizePath } from "obsidian";
import { GalleryForgeSettings, GalleryPreset } from "../types/preset";
import { generateThumbnail } from "./thumbnail";
import {
	containsTemplaterSyntax,
	replaceTokens,
	runTemplaterOn,
	TokenContext,
} from "./templater";
import {
	debug,
	dedupeArray,
	ensureFolder,
	extensionFromFormat,
	joinPath,
	safeGetFilePath,
	sanitizeFilename,
	todayIso,
	todayIsoFull,
	uniqueFilePath,
} from "./utils";

export interface CreateInput {
	file: File;
	displayName: string;
	category: string;
	status: string;
	tags: string[];
	advancedFrontmatter: Record<string, string>;
	originalAbsolutePath: string | null;
}

export interface CreateResult {
	noteFile: TFile;
	thumbPath: string;
	originalPath: string;
}

async function readTemplateContent(
	app: App,
	preset: GalleryPreset,
): Promise<string> {
	if (preset.templateMode === "file" && preset.templateFilePath) {
		const f = app.vault.getAbstractFileByPath(normalizePath(preset.templateFilePath));
		if (f instanceof TFile) {
			return app.vault.read(f);
		}
		new Notice(
			`Template file missing: ${preset.templateFilePath} — creating note with frontmatter only.`,
		);
		return "";
	}
	if (preset.templateMode === "inline") {
		return preset.templateInline ?? "";
	}
	return "";
}

function buildTokenContext(input: CreateInput, thumbPath: string, originalPath: string): TokenContext {
	return {
		name: input.displayName,
		thumbPath,
		originalPath,
		date: todayIso(),
		isoDate: todayIsoFull(),
		category: input.category,
		status: input.status,
		tags: input.tags,
	};
}

function applyFrontmatterInjection(
	frontmatter: Record<string, unknown>,
	preset: GalleryPreset,
	input: CreateInput,
	thumbPath: string,
	originalPath: string,
): void {
	frontmatter[preset.nameField] = input.displayName;
	frontmatter[preset.canonicalImageField] = thumbPath;
	frontmatter["original-path"] = originalPath;
	if (preset.statuses.length > 1) {
		frontmatter["status"] = input.status;
	}
	if (input.category) {
		if ("category" in frontmatter || !("type" in frontmatter)) {
			frontmatter["category"] = input.category;
		} else {
			frontmatter["type"] = input.category;
		}
	}
	frontmatter["created-date"] = todayIsoFull();
	if (!frontmatter["created"]) {
		frontmatter["created"] = todayIso();
	}

	const existingTags = Array.isArray(frontmatter["tags"])
		? (frontmatter["tags"] as unknown[]).map((t) => String(t))
		: [];
	const merged = dedupeArray([...existingTags, ...preset.autoTags, ...input.tags]).filter(
		(t) => t.length > 0,
	);
	frontmatter["tags"] = merged;

	for (const [k, v] of Object.entries(input.advancedFrontmatter)) {
		if (v !== undefined && v !== "") {
			frontmatter[k] = v;
		}
	}
}

export async function createGalleryEntry(
	app: App,
	settings: GalleryForgeSettings,
	preset: GalleryPreset,
	input: CreateInput,
): Promise<CreateResult> {
	if (!preset.notesFolder) throw new Error("Preset notesFolder is not set");
	if (!preset.thumbnailsFolder) throw new Error("Preset thumbnailsFolder is not set");

	await ensureFolder(app, preset.notesFolder);
	await ensureFolder(app, preset.thumbnailsFolder);

	const safeName = sanitizeFilename(input.displayName);
	const ext = extensionFromFormat(settings.thumbnailFormat);

	let thumbPath: string | null = null;
	try {
		const thumb = await generateThumbnail(input.file, {
			maxWidth: settings.thumbnailMaxWidth,
			format: settings.thumbnailFormat,
			quality: settings.thumbnailQuality,
		});
		const candidateThumb = joinPath(preset.thumbnailsFolder, `${safeName}_thumb.${ext}`);
		const finalThumb = await uniqueFilePath(app, candidateThumb);
		await app.vault.createBinary(finalThumb, thumb.data);
		thumbPath = finalThumb;
	} catch (err) {
		new Notice(`Thumbnail generation failed for ${safeName}; note will use original path.`);
		debug("thumbnail failed", err);
	}

	let originalPath = input.originalAbsolutePath ?? "";
	if (!originalPath) {
		const fromFile = safeGetFilePath(input.file);
		if (fromFile) originalPath = fromFile;
	}

	if (preset.originalHandling !== "reference") {
		try {
			await ensureFolder(app, preset.originalsFolder || preset.notesFolder);
			const origExt = (input.file.name.split(".").pop() ?? "png").toLowerCase();
			const destBase = joinPath(
				preset.originalsFolder || preset.notesFolder,
				`${safeName}.${origExt}`,
			);
			const dest = await uniqueFilePath(app, destBase);
			const buf = await input.file.arrayBuffer();
			await app.vault.createBinary(dest, buf);
			originalPath = dest;
		} catch (err) {
			debug("original copy failed", err);
		}
	}

	const notePathBase = joinPath(preset.notesFolder, `${safeName}.md`);
	const notePath = await uniqueFilePath(app, notePathBase);

	const templateRaw = await readTemplateContent(app, preset);
	const useTemplater =
		templateRaw.length > 0 && containsTemplaterSyntax(templateRaw);

	let initialContent = templateRaw;
	if (!useTemplater && templateRaw.length > 0) {
		const ctx = buildTokenContext(input, thumbPath ?? "", originalPath);
		initialContent = replaceTokens(templateRaw, ctx);
	}
	if (templateRaw.length === 0) {
		initialContent = "";
	}

	const noteFile = await app.vault.create(notePath, initialContent);

	if (useTemplater) {
		const ok = await runTemplaterOn(app, noteFile);
		if (ok) {
			const body = await app.vault.read(noteFile);
			const ctx = buildTokenContext(input, thumbPath ?? "", originalPath);
			const replaced = replaceTokens(body, ctx);
			if (replaced !== body) {
				await app.vault.modify(noteFile, replaced);
			}
		}
	}

	await app.fileManager.processFrontMatter(noteFile, (fm) => {
		applyFrontmatterInjection(fm, preset, input, thumbPath ?? "", originalPath);
	});

	return {
		noteFile,
		thumbPath: thumbPath ?? "",
		originalPath,
	};
}
