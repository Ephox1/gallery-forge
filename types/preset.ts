export type TemplateMode = "file" | "inline" | "none";
export type OriginalHandling = "reference" | "copy" | "move";
export type ThumbnailFormat = "webp" | "png" | "jpg";

export interface GalleryPreset {
	id: string;
	displayName: string;
	notesFolder: string;
	thumbnailsFolder: string;
	baseFilePath: string;

	templateMode: TemplateMode;
	templateFilePath: string;
	templateInline: string;

	canonicalImageField: string;
	nameField: string;
	categories: string[];
	statuses: string[];
	autoTags: string[];

	originalHandling: OriginalHandling;
	originalsFolder: string;
}

export interface GalleryForgeSettings {
	firstRun: boolean;
	presets: GalleryPreset[];
	defaultPresetId: string;

	thumbnailMaxWidth: number;
	thumbnailFormat: ThumbnailFormat;
	thumbnailQuality: number;

	backupsFolder: string;

	dismissedBaseMismatchWarnings: string[];
}

export const DEFAULT_STATUSES = ["draft", "active", "archived"];

export const DEFAULT_TEMPLATE_CONTENT = `---
name:
image:
original-path:
tags:
  - gallery
created:
status: draft
category:
---

![[{{thumb_path}}]]

## {{name}}

**Status:** {{status}}
**Created:** {{date}}

### Description


### Notes

`;

export const DEFAULT_SETTINGS: GalleryForgeSettings = {
	firstRun: true,
	presets: [],
	defaultPresetId: "",
	thumbnailMaxWidth: 600,
	thumbnailFormat: "webp",
	thumbnailQuality: 0.85,
	backupsFolder: ".gallery-forge-backups",
	dismissedBaseMismatchWarnings: [],
};

export function createEmptyPreset(id: string): GalleryPreset {
	return {
		id,
		displayName: "New Gallery",
		notesFolder: "",
		thumbnailsFolder: "",
		baseFilePath: "",
		templateMode: "none",
		templateFilePath: "",
		templateInline: "",
		canonicalImageField: "image",
		nameField: "name",
		categories: [],
		statuses: [...DEFAULT_STATUSES],
		autoTags: [],
		originalHandling: "reference",
		originalsFolder: "",
	};
}
