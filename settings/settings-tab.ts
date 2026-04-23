import { App, Notice, PluginSettingTab, Setting, normalizePath } from "obsidian";
import type GalleryForgePlugin from "../main";
import { GalleryPreset, createEmptyPreset } from "../types/preset";
import { generateId, parseCsvList } from "../core/utils";
import { pickBaseFile, pickFolder, pickMarkdownFile } from "../modals/suggesters";
import { openBaseBuilder } from "../modals/base-builder";
import { runSetupWizard } from "../modals/wizard";

export class GalleryForgeSettingTab extends PluginSettingTab {
	private readonly plugin: GalleryForgePlugin;
	private expandedPresetId: string | null = null;

	constructor(app: App, plugin: GalleryForgePlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.createEl("h2", { text: "Gallery Forge" });

		this.renderGlobal(containerEl);
		this.renderPresets(containerEl);
	}

	private renderGlobal(parent: HTMLElement): void {
		parent.createEl("h3", { text: "Global settings" });

		const settings = this.plugin.settings;

		new Setting(parent).setName("Default preset").addDropdown((d) => {
			d.addOption("", "(none)");
			for (const p of settings.presets) d.addOption(p.id, p.displayName);
			d.setValue(settings.defaultPresetId).onChange(async (v) => {
				settings.defaultPresetId = v;
				await this.plugin.saveSettings();
			});
		});

		new Setting(parent).setName("Thumbnail max width (px)").addText((t) =>
			t.setValue(String(settings.thumbnailMaxWidth)).onChange(async (v) => {
				const n = Number(v);
				if (!isNaN(n) && n > 0) {
					settings.thumbnailMaxWidth = Math.round(n);
					await this.plugin.saveSettings();
				}
			}),
		);

		new Setting(parent).setName("Thumbnail format").addDropdown((d) =>
			d
				.addOption("webp", "WebP")
				.addOption("png", "PNG")
				.addOption("jpg", "JPG")
				.setValue(settings.thumbnailFormat)
				.onChange(async (v) => {
					settings.thumbnailFormat = v as typeof settings.thumbnailFormat;
					await this.plugin.saveSettings();
				}),
		);

		new Setting(parent).setName("Thumbnail quality (0–1)").addText((t) =>
			t.setValue(String(settings.thumbnailQuality)).onChange(async (v) => {
				const n = Number(v);
				if (!isNaN(n) && n >= 0 && n <= 1) {
					settings.thumbnailQuality = n;
					await this.plugin.saveSettings();
				}
			}),
		);

		new Setting(parent).setName("Backups folder").addText((t) =>
			t.setValue(settings.backupsFolder).onChange(async (v) => {
				settings.backupsFolder = v.trim() || ".gallery-forge-backups";
				await this.plugin.saveSettings();
			}),
		);

		new Setting(parent)
			.setName("First-run welcome")
			.setDesc("Reset so the welcome modal shows next plugin load.")
			.addButton((b) =>
				b.setButtonText("Reset").onClick(async () => {
					settings.firstRun = true;
					await this.plugin.saveSettings();
					new Notice("Welcome will show next plugin load.");
				}),
			);

		new Setting(parent)
			.setName("Validate all presets")
			.addButton((b) =>
				b.setButtonText("Run validation").onClick(() => {
					void this.validatePresets();
				}),
			);
	}

	private renderPresets(parent: HTMLElement): void {
		parent.createEl("h3", { text: "Galleries" });

		new Setting(parent).addButton((b) =>
			b
				.setButtonText("Add new gallery")
				.setCta()
				.onClick(async () => {
					const preset = await runSetupWizard(this.app, this.plugin.settings);
					if (preset) {
						this.plugin.settings.presets.push(preset);
						if (!this.plugin.settings.defaultPresetId) {
							this.plugin.settings.defaultPresetId = preset.id;
						}
						this.plugin.settings.firstRun = false;
						await this.plugin.saveSettings();
						this.display();
					}
				}),
		);

		for (const preset of this.plugin.settings.presets) {
			this.renderPreset(parent, preset);
		}
	}

	private renderPreset(parent: HTMLElement, preset: GalleryPreset): void {
		const settings = this.plugin.settings;

		const block = parent.createEl("details", { cls: "gallery-forge-preset-block" });
		if (this.expandedPresetId === preset.id) block.open = true;

		const summary = block.createEl("summary");
		summary.setText(
			`${preset.displayName}${settings.defaultPresetId === preset.id ? "  (default)" : ""}`,
		);

		new Setting(block).setName("Display name").addText((t) =>
			t.setValue(preset.displayName).onChange(async (v) => {
				preset.displayName = v || "Gallery";
				await this.plugin.saveSettings();
			}),
		);

		this.textWithBrowse(block, "Notes folder", preset.notesFolder, async () => {
			const f = await pickFolder(this.app, true);
			if (f !== null) {
				preset.notesFolder = f;
				await this.plugin.saveSettings();
				this.expandedPresetId = preset.id;
				this.display();
			}
		}, async (v) => {
			preset.notesFolder = v;
			await this.plugin.saveSettings();
		});

		this.textWithBrowse(block, "Thumbnails folder", preset.thumbnailsFolder, async () => {
			const f = await pickFolder(this.app, true);
			if (f !== null) {
				preset.thumbnailsFolder = f;
				await this.plugin.saveSettings();
				this.expandedPresetId = preset.id;
				this.display();
			}
		}, async (v) => {
			preset.thumbnailsFolder = v;
			await this.plugin.saveSettings();
		});

		new Setting(block)
			.setName("Base file path")
			.setDesc(preset.baseFilePath || "(none)")
			.addButton((b) =>
				b.setButtonText("Pick .base").onClick(async () => {
					const f = await pickBaseFile(this.app);
					if (f) {
						preset.baseFilePath = f.path;
						await this.plugin.saveSettings();
						this.expandedPresetId = preset.id;
						this.display();
					}
				}),
			)
			.addButton((b) =>
				b.setButtonText("Rebuild from config").onClick(async () => {
					const path = await openBaseBuilder(this.app, {
						filePath: preset.baseFilePath,
						imageField: preset.canonicalImageField,
						categories: preset.categories,
						statuses: preset.statuses,
					});
					if (path) {
						preset.baseFilePath = path;
						await this.plugin.saveSettings();
					}
				}),
			);

		new Setting(block).setName("Template mode").addDropdown((d) =>
			d
				.addOption("file", "File")
				.addOption("inline", "Inline")
				.addOption("none", "None")
				.setValue(preset.templateMode)
				.onChange(async (v) => {
					preset.templateMode = v as typeof preset.templateMode;
					await this.plugin.saveSettings();
					this.expandedPresetId = preset.id;
					this.display();
				}),
		);

		if (preset.templateMode === "file") {
			new Setting(block)
				.setName("Template file")
				.setDesc(preset.templateFilePath || "(none)")
				.addButton((b) =>
					b.setButtonText("Pick file").onClick(async () => {
						const f = await pickMarkdownFile(this.app);
						if (f) {
							preset.templateFilePath = f.path;
							await this.plugin.saveSettings();
							this.expandedPresetId = preset.id;
							this.display();
						}
					}),
				);
		}

		if (preset.templateMode === "inline") {
			new Setting(block).setName("Inline template").addTextArea((t) =>
				t.setValue(preset.templateInline).onChange(async (v) => {
					preset.templateInline = v;
					await this.plugin.saveSettings();
				}),
			);
		}

		new Setting(block).setName("Canonical image field").addText((t) =>
			t.setValue(preset.canonicalImageField).onChange(async (v) => {
				preset.canonicalImageField = v.trim() || "image";
				await this.plugin.saveSettings();
			}),
		);

		new Setting(block).setName("Name field").addText((t) =>
			t.setValue(preset.nameField).onChange(async (v) => {
				preset.nameField = v.trim() || "name";
				await this.plugin.saveSettings();
			}),
		);

		new Setting(block).setName("Categories (comma separated)").addText((t) =>
			t.setValue(preset.categories.join(", ")).onChange(async (v) => {
				preset.categories = parseCsvList(v);
				await this.plugin.saveSettings();
			}),
		);

		new Setting(block).setName("Statuses (comma separated)").addText((t) =>
			t.setValue(preset.statuses.join(", ")).onChange(async (v) => {
				preset.statuses = parseCsvList(v);
				await this.plugin.saveSettings();
			}),
		);

		new Setting(block).setName("Auto-tags").addText((t) =>
			t.setValue(preset.autoTags.join(", ")).onChange(async (v) => {
				preset.autoTags = parseCsvList(v);
				await this.plugin.saveSettings();
			}),
		);

		new Setting(block)
			.setName("Original image handling")
			.addDropdown((d) =>
				d
					.addOption("reference", "Reference external path only")
					.addOption("copy", "Copy into vault folder")
					.addOption("move", "Move into vault folder")
					.setValue(preset.originalHandling)
					.onChange(async (v) => {
						preset.originalHandling = v as typeof preset.originalHandling;
						await this.plugin.saveSettings();
						this.expandedPresetId = preset.id;
						this.display();
					}),
			);

		if (preset.originalHandling !== "reference") {
			new Setting(block).setName("Originals folder").addText((t) =>
				t.setValue(preset.originalsFolder).onChange(async (v) => {
					preset.originalsFolder = v;
					await this.plugin.saveSettings();
				}),
			);
		}

		new Setting(block)
			.addButton((b) =>
				b.setButtonText("Set as default").onClick(async () => {
					settings.defaultPresetId = preset.id;
					await this.plugin.saveSettings();
					this.display();
				}),
			)
			.addButton((b) =>
				b.setButtonText("Duplicate").onClick(async () => {
					const copy: GalleryPreset = {
						...createEmptyPreset(generateId()),
						...preset,
						id: generateId(),
						displayName: `${preset.displayName}-copy`,
					};
					settings.presets.push(copy);
					await this.plugin.saveSettings();
					this.display();
				}),
			)
			.addButton((b) =>
				b.setButtonText("Delete").setWarning().onClick(async () => {
					const ok = confirm(`Delete preset "${preset.displayName}"? Files are not deleted.`);
					if (!ok) return;
					settings.presets = settings.presets.filter((p) => p.id !== preset.id);
					if (settings.defaultPresetId === preset.id) settings.defaultPresetId = "";
					await this.plugin.saveSettings();
					this.display();
				}),
			);
	}

	private textWithBrowse(
		parent: HTMLElement,
		name: string,
		value: string,
		onBrowse: () => Promise<void>,
		onChange: (v: string) => Promise<void>,
	): void {
		new Setting(parent)
			.setName(name)
			.addText((t) =>
				t.setValue(value).onChange(async (v) => {
					await onChange(v);
				}),
			)
			.addButton((b) =>
				b.setButtonText("Browse").onClick(() => {
					void onBrowse();
				}),
			);
	}

	private async validatePresets(): Promise<void> {
		const issues: string[] = [];
		const adapter = this.app.vault.adapter;
		for (const preset of this.plugin.settings.presets) {
			if (!preset.notesFolder) {
				issues.push(`${preset.displayName}: notes folder missing`);
			} else if (!(await adapter.exists(normalizePath(preset.notesFolder)))) {
				issues.push(
					`${preset.displayName}: notes folder not found at ${preset.notesFolder}`,
				);
			}
			if (!preset.thumbnailsFolder) {
				issues.push(`${preset.displayName}: thumbnails folder missing`);
			} else if (!(await adapter.exists(normalizePath(preset.thumbnailsFolder)))) {
				issues.push(
					`${preset.displayName}: thumbnails folder not found at ${preset.thumbnailsFolder}`,
				);
			}
			if (!preset.baseFilePath) {
				issues.push(`${preset.displayName}: base file path missing`);
			} else if (!(await adapter.exists(normalizePath(preset.baseFilePath)))) {
				issues.push(
					`${preset.displayName}: base file not found at ${preset.baseFilePath}`,
				);
			}
			if (preset.templateMode === "file") {
				if (!preset.templateFilePath) {
					issues.push(`${preset.displayName}: template file path missing`);
				} else if (!(await adapter.exists(normalizePath(preset.templateFilePath)))) {
					issues.push(
						`${preset.displayName}: template file not found at ${preset.templateFilePath}`,
					);
				}
			}
		}
		if (issues.length === 0) {
			new Notice("All presets valid.");
		} else {
			new Notice(`Found ${issues.length} issue(s):\n${issues.join("\n")}`, 15000);
		}
	}
}
