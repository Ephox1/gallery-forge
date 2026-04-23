import { MarkdownView, Notice, Plugin, TFile, WorkspaceLeaf, normalizePath } from "obsidian";
import {
	DEFAULT_SETTINGS,
	GalleryForgeSettings,
	GalleryPreset,
} from "./types/preset";
import { GalleryForgeSettingTab } from "./settings/settings-tab";
import { GalleryForgeView, VIEW_TYPE_GALLERY_FORGE } from "./view";
import { runSetupWizard } from "./modals/wizard";
import { BulkImportModal } from "./modals/bulk-import";
import { NormalizeModal } from "./modals/normalize";
import { RestoreBackupModal } from "./modals/restore";
import { showWelcome } from "./modals/welcome";
import { openBaseBuilder } from "./modals/base-builder";
import { collectMetadata } from "./modals/metadata";
import { createGalleryEntry } from "./core/creator";
import { debug, safeGetFilePath } from "./core/utils";

export default class GalleryForgePlugin extends Plugin {
	settings: GalleryForgeSettings = DEFAULT_SETTINGS;

	async onload(): Promise<void> {
		await this.loadSettings();

		new Notice("Gallery Forge v1.0.2 loaded");

		this.registerView(VIEW_TYPE_GALLERY_FORGE, (leaf) => new GalleryForgeView(leaf, this));

		this.addRibbonIcon("image-plus", "Open Gallery Forge", () => {
			void this.activateView();
		});

		this.addSettingTab(new GalleryForgeSettingTab(this.app, this));

		this.addCommand({
			id: "open-drop-zone",
			name: "Open drop zone",
			callback: () => {
				void this.activateView();
			},
		});

		this.addCommand({
			id: "quick-drop-default",
			name: "Quick drop with default preset",
			callback: () => {
				void this.quickDrop();
			},
		});

		this.addCommand({
			id: "bulk-import",
			name: "Bulk import folder",
			callback: () => {
				new BulkImportModal(
					this.app,
					this.settings,
					this.settings.presets,
					this.settings.defaultPresetId,
				).open();
			},
		});

		this.addCommand({
			id: "setup-wizard",
			name: "Setup wizard (new gallery)",
			callback: () => {
				void this.runWizardAndSave();
			},
		});

		this.addCommand({
			id: "normalize-notes",
			name: "Normalize existing notes",
			callback: () => {
				new NormalizeModal(this.app, this.settings, this.settings.presets).open();
			},
		});

		this.addCommand({
			id: "restore-backup",
			name: "Restore from backup",
			callback: () => {
				new RestoreBackupModal(this.app, this.settings).open();
			},
		});

		this.addCommand({
			id: "audit-broken-references",
			name: "Audit broken references",
			callback: () => {
				void this.auditBrokenReferences();
			},
		});

		this.registerEvent(
			this.app.workspace.on("file-open", (file) => {
				if (file instanceof TFile) void this.checkBrokenOriginal(file);
			}),
		);

		this.app.workspace.onLayoutReady(() => {
			void this.runFirstRunIfNeeded();
			void this.verifyBases();
			if (this.settings.presets.length > 0) {
				void this.activateView();
			}
		});
	}

	onunload(): void {
		debug("unloading");
	}

	async loadSettings(): Promise<void> {
		const loaded = (await this.loadData()) as Partial<GalleryForgeSettings> | null;
		this.settings = { ...DEFAULT_SETTINGS, ...(loaded ?? {}) };
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_GALLERY_FORGE)) {
			const view = leaf.view;
			if (view instanceof GalleryForgeView) view.refreshPresets();
		}
	}

	private async activateView(): Promise<void> {
		const { workspace } = this.app;
		const existing = workspace.getLeavesOfType(VIEW_TYPE_GALLERY_FORGE);
		let leaf: WorkspaceLeaf;
		if (existing.length > 0) {
			leaf = existing[0];
		} else {
			leaf = workspace.getRightLeaf(false) ?? workspace.getLeaf(true);
			await leaf.setViewState({ type: VIEW_TYPE_GALLERY_FORGE, active: true });
		}
		workspace.revealLeaf(leaf);
	}

	private async runFirstRunIfNeeded(): Promise<void> {
		if (!this.settings.firstRun) return;
		const choice = await showWelcome(this.app);
		if (choice === "wizard") {
			await this.runWizardAndSave();
		} else {
			this.settings.firstRun = false;
			await this.saveSettings();
		}
	}

	private async runWizardAndSave(): Promise<GalleryPreset | null> {
		const preset = await runSetupWizard(this.app, this.settings);
		if (!preset) return null;
		this.settings.presets.push(preset);
		if (!this.settings.defaultPresetId) {
			this.settings.defaultPresetId = preset.id;
		}
		this.settings.firstRun = false;
		await this.saveSettings();
		await this.activateView();
		return preset;
	}

	private async quickDrop(): Promise<void> {
		const preset = this.settings.presets.find((p) => p.id === this.settings.defaultPresetId);
		if (!preset) {
			new Notice("No default preset configured.");
			return;
		}
		const input = document.createElement("input");
		input.type = "file";
		input.multiple = true;
		input.accept = "image/png,image/jpeg,image/webp,image/gif";
		input.onchange = async (): Promise<void> => {
			if (!input.files) return;
			const files = Array.from(input.files);
			const result = await collectMetadata(this.app, preset, files);
			if (!result) return;
			for (const entry of result.entries) {
				if (entry.skip) continue;
				try {
					await createGalleryEntry(this.app, this.settings, preset, {
						file: entry.file,
						displayName: entry.displayName,
						category: entry.category,
						status: entry.status,
						tags: entry.tags,
						advancedFrontmatter: entry.advancedFrontmatter,
						originalAbsolutePath: entry.originalAbsolutePath ?? safeGetFilePath(entry.file),
					});
				} catch (err) {
					new Notice(`Failed: ${err instanceof Error ? err.message : String(err)}`);
				}
			}
		};
		input.click();
	}

	private async checkBrokenOriginal(file: TFile): Promise<void> {
		const cache = this.app.metadataCache.getFileCache(file);
		const original = cache?.frontmatter?.["original-path"];
		if (typeof original !== "string" || original.length === 0) return;
		const exists = await originalExists(original);
		if (!exists) {
			const view = this.app.workspace.getActiveViewOfType(MarkdownView);
			if (!view) return;
			const root = view.contentEl;
			if (root.querySelector(".gallery-forge-broken-banner")) return;
			const banner = root.createEl("div", { cls: "gallery-forge-broken-banner" });
			banner.setText(`⚠ Original file not found at: ${original}`);
			const btn = banner.createEl("button", { text: "Browse for new location" });
			btn.onclick = async (): Promise<void> => {
				const newPath = await pickExternalFile();
				if (newPath) {
					await this.app.fileManager.processFrontMatter(file, (fm) => {
						fm["original-path"] = newPath;
					});
					banner.remove();
				}
			};
		}
	}

	private async auditBrokenReferences(): Promise<void> {
		let broken = 0;
		let total = 0;
		for (const preset of this.settings.presets) {
			const root = this.app.vault.getAbstractFileByPath(normalizePath(preset.notesFolder));
			if (!root) continue;
			const files = this.app.vault.getMarkdownFiles().filter((f) => f.path.startsWith(`${preset.notesFolder}/`));
			for (const f of files) {
				total++;
				const cache = this.app.metadataCache.getFileCache(f);
				const orig = cache?.frontmatter?.["original-path"];
				if (typeof orig === "string" && orig.length > 0) {
					if (!(await originalExists(orig))) broken++;
				}
			}
		}
		new Notice(`Audit: ${broken} broken / ${total} notes checked.`);
	}

	private async verifyBases(): Promise<void> {
		for (const preset of this.settings.presets) {
			if (!preset.baseFilePath) continue;
			const f = this.app.vault.getAbstractFileByPath(normalizePath(preset.baseFilePath));
			if (!(f instanceof TFile)) {
				debug(`base missing: ${preset.baseFilePath}`);
				continue;
			}
			const content = await this.app.vault.read(f);
			const expected = `note.${preset.canonicalImageField}`;
			const imageLineMatch = content.match(/image:\s*note\.([\w-]+)/);
			if (!imageLineMatch) continue;
			if (imageLineMatch[1] === preset.canonicalImageField) continue;
			if (this.settings.dismissedBaseMismatchWarnings.includes(preset.id)) continue;

			const notice = new Notice(
				`Gallery "${preset.displayName}" expects base to use \`${expected}\` but uses \`note.${imageLineMatch[1]}\`. Fix manually or rebuild.`,
				0,
			);
			const btn = notice.noticeEl.createEl("button", { text: "Rebuild base" });
			btn.onclick = async (): Promise<void> => {
				const path = await openBaseBuilder(this.app, {
					filePath: preset.baseFilePath,
					imageField: preset.canonicalImageField,
					categories: preset.categories,
					statuses: preset.statuses,
				});
				if (path) {
					preset.baseFilePath = path;
					await this.saveSettings();
				}
			};
			this.settings.dismissedBaseMismatchWarnings.push(preset.id);
			await this.saveSettings();
		}
	}
}

async function originalExists(path: string): Promise<boolean> {
	try {
		const req = (globalThis as unknown as { require?: (m: string) => unknown }).require;
		if (typeof req !== "function") return true;
		const fs = req("fs") as { promises: { access: (p: string) => Promise<void> } };
		await fs.promises.access(path);
		return true;
	} catch {
		return false;
	}
}

async function pickExternalFile(): Promise<string | null> {
	try {
		const req = (globalThis as unknown as { require?: (m: string) => unknown }).require;
		if (typeof req !== "function") return null;
		const remote = (req("@electron/remote") as {
			dialog?: { showOpenDialog: (o: unknown) => Promise<{ canceled: boolean; filePaths: string[] }> };
		}) ?? null;
		const dialog = remote?.dialog;
		if (!dialog) return null;
		const res = await dialog.showOpenDialog({ properties: ["openFile"] });
		if (res.canceled || res.filePaths.length === 0) return null;
		return res.filePaths[0];
	} catch {
		return null;
	}
}
