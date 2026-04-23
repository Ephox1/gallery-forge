import { ItemView, Notice, WorkspaceLeaf, TFile } from "obsidian";
import type GalleryForgePlugin from "./main";
import { isImageFile, safeGetFilePath } from "./core/utils";
import { collectMetadata } from "./modals/metadata";
import { createGalleryEntry } from "./core/creator";
import { runSetupWizard } from "./modals/wizard";
import { GalleryPreset } from "./types/preset";

export const VIEW_TYPE_GALLERY_FORGE = "gallery-forge-drop-zone";

export class GalleryForgeView extends ItemView {
	private readonly plugin: GalleryForgePlugin;
	private presetSelect: HTMLSelectElement | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: GalleryForgePlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_GALLERY_FORGE;
	}

	getDisplayText(): string {
		return "Gallery Forge";
	}

	getIcon(): string {
		return "image-plus";
	}

	async onOpen(): Promise<void> {
		this.render();
	}

	async onClose(): Promise<void> {
		this.contentEl.empty();
	}

	refreshPresets(): void {
		this.render();
	}

	private render(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("gallery-forge-view");

		contentEl.createEl("h3", { text: "Gallery Forge" });

		const controls = contentEl.createEl("div", { cls: "gallery-forge-controls" });

		const presetLabel = controls.createEl("label");
		presetLabel.setText("Preset: ");

		const select = presetLabel.createEl("select");
		this.presetSelect = select;
		for (const p of this.plugin.settings.presets) {
			const opt = select.createEl("option");
			opt.value = p.id;
			opt.text = p.displayName;
		}
		if (this.plugin.settings.defaultPresetId) {
			select.value = this.plugin.settings.defaultPresetId;
		}

		const addBtn = controls.createEl("button", { text: "+ Add gallery" });
		addBtn.onclick = async (): Promise<void> => {
			const preset = await runSetupWizard(this.app, this.plugin.settings);
			if (preset) {
				this.plugin.settings.presets.push(preset);
				if (!this.plugin.settings.defaultPresetId) {
					this.plugin.settings.defaultPresetId = preset.id;
				}
				this.plugin.settings.firstRun = false;
				await this.plugin.saveSettings();
				this.render();
			}
		};

		if (this.plugin.settings.presets.length === 0) {
			contentEl.createEl("p", { text: "No galleries yet. Click + Add gallery to start." });
			return;
		}

		const drop = contentEl.createEl("div", { cls: "gallery-forge-dropzone" });
		drop.setText("Drop images here or click to choose files");

		const hiddenInput = contentEl.createEl("input", { type: "file", attr: { multiple: "true", accept: "image/png,image/jpeg,image/webp,image/gif" } });
		hiddenInput.style.display = "none";

		drop.addEventListener("click", () => hiddenInput.click());
		hiddenInput.addEventListener("change", () => {
			if (hiddenInput.files) {
				void this.handleFiles(Array.from(hiddenInput.files));
				hiddenInput.value = "";
			}
		});

		drop.addEventListener("dragover", (evt) => {
			evt.preventDefault();
			drop.addClass("gallery-forge-dropzone-hover");
		});
		drop.addEventListener("dragleave", () => {
			drop.removeClass("gallery-forge-dropzone-hover");
		});
		drop.addEventListener("drop", (evt) => {
			evt.preventDefault();
			drop.removeClass("gallery-forge-dropzone-hover");
			const dt = evt.dataTransfer;
			if (!dt) return;
			const files: File[] = [];
			for (let i = 0; i < dt.files.length; i++) {
				files.push(dt.files[i]);
			}
			void this.handleFiles(files);
		});
	}

	private currentPreset(): GalleryPreset | null {
		const id = this.presetSelect?.value ?? this.plugin.settings.defaultPresetId;
		return this.plugin.settings.presets.find((p) => p.id === id) ?? null;
	}

	private async handleFiles(files: File[]): Promise<void> {
		const preset = this.currentPreset();
		if (!preset) {
			new Notice("Pick a preset first.");
			return;
		}

		const accepted = files.filter((f) => isImageFile(f.name));
		const rejected = files.length - accepted.length;
		if (rejected > 0) {
			new Notice(`Skipped ${rejected} non-image file(s).`);
		}
		if (accepted.length === 0) return;

		const result = await collectMetadata(this.app, preset, accepted);
		if (!result) return;

		let ok = 0;
		let failed = 0;
		const createdFiles: TFile[] = [];
		for (const entry of result.entries) {
			if (entry.skip) continue;
			try {
				const outcome = await createGalleryEntry(this.app, this.plugin.settings, preset, {
					file: entry.file,
					displayName: entry.displayName,
					category: entry.category,
					status: entry.status,
					tags: entry.tags,
					advancedFrontmatter: entry.advancedFrontmatter,
					originalAbsolutePath: entry.originalAbsolutePath ?? safeGetFilePath(entry.file),
				});
				ok++;
				createdFiles.push(outcome.noteFile);
			} catch (err) {
				failed++;
				new Notice(`Failed: ${entry.displayName} — ${err instanceof Error ? err.message : String(err)}`);
			}
		}

		new Notice(`Created ${ok} note(s)${failed > 0 ? `, ${failed} failed` : ""}.`);

		if (result.openAfterCreation && createdFiles.length > 0 && createdFiles.length <= 5) {
			for (let i = 0; i < createdFiles.length; i++) {
				const leaf = i === 0 ? this.app.workspace.getLeaf(false) : this.app.workspace.getLeaf("tab");
				await leaf.openFile(createdFiles[i]);
			}
		}
	}
}
