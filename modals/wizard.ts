import { App, Modal, Notice, Setting, TFile, normalizePath } from "obsidian";
import {
	DEFAULT_TEMPLATE_CONTENT,
	GalleryForgeSettings,
	GalleryPreset,
	createEmptyPreset,
} from "../types/preset";
import { ensureFolder, generateId, joinPath, parseCsvList, sanitizeFilename } from "../core/utils";
import { pickBaseFile, pickFolder, pickMarkdownFile } from "./suggesters";
import { openBaseBuilder } from "./base-builder";

interface WizardState {
	galleryFolder: string;
	notesFolder: string;
	thumbnailsFolder: string;
	baseFilePath: string;
	flatten: boolean;
	displayName: string;

	templateMode: "file" | "inline" | "default";
	templateFilePath: string;
	templateInline: string;

	baseMode: "existing" | "new";

	canonicalImageField: string;
	nameField: string;
	categoriesText: string;
	statusesText: string;
	autoTagsText: string;
}

export class SetupWizardModal extends Modal {
	private step = 1;
	private readonly total = 6;
	private readonly state: WizardState;
	private readonly settings: GalleryForgeSettings;
	private readonly onComplete: (preset: GalleryPreset | null) => void;
	private resolved = false;

	constructor(
		app: App,
		settings: GalleryForgeSettings,
		onComplete: (preset: GalleryPreset | null) => void,
	) {
		super(app);
		this.settings = settings;
		this.onComplete = onComplete;
		this.state = {
			galleryFolder: "",
			notesFolder: "",
			thumbnailsFolder: "",
			baseFilePath: "",
			flatten: false,
			displayName: "New Gallery",
			templateMode: "default",
			templateFilePath: "",
			templateInline: "",
			baseMode: "new",
			canonicalImageField: "image",
			nameField: "name",
			categoriesText: "",
			statusesText: "draft, active, archived",
			autoTagsText: "",
		};
	}

	onOpen(): void {
		this.render();
	}

	onClose(): void {
		this.contentEl.empty();
		if (!this.resolved) this.onComplete(null);
	}

	private render(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("h2", { text: `Gallery Setup (step ${this.step} of ${this.total})` });

		switch (this.step) {
			case 1:
				this.renderStep1();
				break;
			case 2:
				this.renderStep2();
				break;
			case 3:
				this.renderStep3();
				break;
			case 4:
				this.renderStep4();
				break;
			case 5:
				this.renderStep5();
				break;
			case 6:
				this.renderStep6();
				break;
		}

		this.renderNav();
	}

	private renderStep1(): void {
		const { contentEl } = this;
		contentEl.createEl("p", {
			text: "Pick a folder in your vault to hold this gallery. Typing a new path creates it.",
		});

		new Setting(contentEl).setName("Gallery display name").addText((t) =>
			t.setValue(this.state.displayName).onChange((v) => {
				this.state.displayName = v;
			}),
		);

		new Setting(contentEl)
			.setName("Gallery folder")
			.setDesc(this.state.galleryFolder || "(none selected)")
			.addButton((b) =>
				b.setButtonText("Pick folder").onClick(async () => {
					const folder = await pickFolder(this.app, true);
					if (folder !== null) {
						this.state.galleryFolder = folder;
						this.applyFolderDefaults();
						this.render();
					}
				}),
			);
	}

	private renderStep2(): void {
		const { contentEl } = this;
		contentEl.createEl("p", {
			text: "Configure subfolder layout. Smart defaults based on the folder you picked.",
		});

		new Setting(contentEl).setName("Notes subfolder").addText((t) =>
			t.setValue(this.state.notesFolder).onChange((v) => {
				this.state.notesFolder = v;
			}),
		);

		new Setting(contentEl).setName("Thumbnails subfolder").addText((t) =>
			t.setValue(this.state.thumbnailsFolder).onChange((v) => {
				this.state.thumbnailsFolder = v;
			}),
		);

		new Setting(contentEl).setName("Base file path").addText((t) =>
			t.setValue(this.state.baseFilePath).onChange((v) => {
				this.state.baseFilePath = v;
			}),
		);

		new Setting(contentEl)
			.setName("Keep everything in one folder")
			.setDesc("Notes, thumbnails, and base file all live directly in the gallery folder.")
			.addToggle((t) =>
				t.setValue(this.state.flatten).onChange((v) => {
					this.state.flatten = v;
					this.applyFolderDefaults();
					this.render();
				}),
			);
	}

	private renderStep3(): void {
		const { contentEl } = this;
		contentEl.createEl("p", {
			text: "Choose how new notes are templated. Templater syntax (<% %>) is auto-detected if installed.",
		});

		new Setting(contentEl)
			.setName("Use template file")
			.setDesc(this.state.templateFilePath || "(none selected)")
			.addButton((b) =>
				b
					.setButtonText(this.state.templateMode === "file" ? "Change" : "Pick file")
					.onClick(async () => {
						const f = await pickMarkdownFile(this.app);
						if (f) {
							this.state.templateFilePath = f.path;
							this.state.templateMode = "file";
							this.render();
						}
					}),
			);

		new Setting(contentEl)
			.setName("Type template inline")
			.setDesc("Paste template content directly. Mutually exclusive with file.")
			.addTextArea((t) =>
				t.setValue(this.state.templateInline).onChange((v) => {
					this.state.templateInline = v;
					this.state.templateMode = v.length > 0 ? "inline" : this.state.templateMode;
				}),
			);

		new Setting(contentEl)
			.setName("Use default template")
			.setDesc("Plugin creates _template.md in the gallery folder.")
			.addButton((b) =>
				b.setButtonText(this.state.templateMode === "default" ? "Selected" : "Use default").onClick(() => {
					this.state.templateMode = "default";
					this.render();
				}),
			);

		contentEl.createEl("div", {
			text: `Current mode: ${this.state.templateMode}`,
			cls: "gallery-forge-status",
		});
	}

	private renderStep4(): void {
		const { contentEl } = this;
		contentEl.createEl("p", {
			text: "Gallery base file. Pick an existing one or generate a new one via the Base Builder.",
		});

		new Setting(contentEl)
			.setName("Use existing base file")
			.setDesc(this.state.baseFilePath || "(none)")
			.addButton((b) =>
				b.setButtonText("Pick .base file").onClick(async () => {
					const f = await pickBaseFile(this.app);
					if (f) {
						this.state.baseFilePath = f.path;
						this.state.baseMode = "existing";
						this.render();
					}
				}),
			);

		new Setting(contentEl)
			.setName("Create new base file")
			.setDesc("Opens Base Builder with preset defaults.")
			.addButton((b) =>
				b.setButtonText("Open Base Builder").onClick(async () => {
					const categories = parseCsvList(this.state.categoriesText);
					const statuses = parseCsvList(this.state.statusesText);
					const savedPath = await openBaseBuilder(this.app, {
						filePath: this.state.baseFilePath,
						imageField: this.state.canonicalImageField,
						categories,
						statuses,
						frontmatterFields: [this.state.nameField, "category", "status", "created"],
					});
					if (savedPath) {
						this.state.baseFilePath = savedPath;
						this.state.baseMode = "new";
						this.render();
					}
				}),
			);

		contentEl.createEl("div", {
			text: `Base mode: ${this.state.baseMode}`,
			cls: "gallery-forge-status",
		});
	}

	private renderStep5(): void {
		const { contentEl } = this;
		contentEl.createEl("p", { text: "Frontmatter fields and default options for new notes." });

		new Setting(contentEl).setName("Canonical image field").addText((t) =>
			t.setValue(this.state.canonicalImageField).onChange((v) => {
				this.state.canonicalImageField = v.trim() || "image";
			}),
		);

		new Setting(contentEl).setName("Name field").addText((t) =>
			t.setValue(this.state.nameField).onChange((v) => {
				this.state.nameField = v.trim() || "name";
			}),
		);

		new Setting(contentEl)
			.setName("Categories")
			.setDesc("Comma-separated. Leave blank to skip category picker.")
			.addText((t) =>
				t.setValue(this.state.categoriesText).onChange((v) => {
					this.state.categoriesText = v;
				}),
			);

		new Setting(contentEl)
			.setName("Statuses")
			.setDesc("Comma-separated. Leave only one to skip status picker.")
			.addText((t) =>
				t.setValue(this.state.statusesText).onChange((v) => {
					this.state.statusesText = v;
				}),
			);

		new Setting(contentEl)
			.setName("Auto tags")
			.setDesc("Always applied to new notes. Comma-separated.")
			.addText((t) =>
				t.setValue(this.state.autoTagsText).onChange((v) => {
					this.state.autoTagsText = v;
				}),
			);
	}

	private renderStep6(): void {
		const { contentEl } = this;
		contentEl.createEl("p", { text: "Review and create." });
		const summary = contentEl.createEl("ul");
		const add = (k: string, v: string): void => {
			const li = summary.createEl("li");
			li.createEl("strong", { text: `${k}: ` });
			li.appendText(v || "(not set)");
		};
		add("Display name", this.state.displayName);
		add("Gallery folder", this.state.galleryFolder);
		add("Notes folder", this.state.notesFolder);
		add("Thumbnails folder", this.state.thumbnailsFolder);
		add("Base file", this.state.baseFilePath);
		add("Template mode", this.state.templateMode);
		if (this.state.templateMode === "file") {
			add("Template file", this.state.templateFilePath);
		}
		add("Canonical image field", this.state.canonicalImageField);
		add("Name field", this.state.nameField);
		add("Categories", this.state.categoriesText);
		add("Statuses", this.state.statusesText);
		add("Auto tags", this.state.autoTagsText);
	}

	private renderNav(): void {
		const { contentEl } = this;
		const nav = contentEl.createEl("div", { cls: "gallery-forge-wizard-nav" });

		const back = nav.createEl("button", { text: "Back" });
		back.disabled = this.step === 1;
		back.onclick = (): void => {
			if (this.step > 1) {
				this.step--;
				this.render();
			}
		};

		const cancel = nav.createEl("button", { text: "Cancel" });
		cancel.onclick = (): void => this.close();

		if (this.step < this.total) {
			const next = nav.createEl("button", { text: "Next" });
			next.onclick = (): void => {
				if (this.validateStep()) {
					this.step++;
					this.render();
				}
			};
		} else {
			const create = nav.createEl("button", { text: "Create gallery" });
			create.onclick = (): void => {
				void this.finish();
			};
		}
	}

	private validateStep(): boolean {
		if (this.step === 1) {
			if (!this.state.galleryFolder) {
				const derived = sanitizeFilename(this.state.displayName || "Gallery").replace(/\s+/g, "-");
				this.state.galleryFolder = derived;
				this.applyFolderDefaults();
				new Notice(`No folder picked, using "${derived}".`);
			}
		}
		if (this.step === 2) {
			if (!this.state.notesFolder) {
				new Notice("Notes folder is required.");
				return false;
			}
			if (!this.state.thumbnailsFolder) {
				new Notice("Thumbnails folder is required.");
				return false;
			}
			if (!this.state.baseFilePath) {
				new Notice("Base file path is required.");
				return false;
			}
		}
		return true;
	}

	private applyFolderDefaults(): void {
		const base = this.state.galleryFolder;
		if (this.state.flatten) {
			this.state.notesFolder = base;
			this.state.thumbnailsFolder = base;
			this.state.baseFilePath = base ? joinPath(base, "Gallery.base") : "Gallery.base";
		} else {
			this.state.notesFolder = base ? joinPath(base, "Notes") : "Notes";
			this.state.thumbnailsFolder = base ? joinPath(base, "Thumbnails") : "Thumbnails";
			this.state.baseFilePath = base ? joinPath(base, "Gallery.base") : "Gallery.base";
		}
	}

	private async finish(): Promise<void> {
		try {
			await ensureFolder(this.app, this.state.galleryFolder);
			await ensureFolder(this.app, this.state.notesFolder);
			await ensureFolder(this.app, this.state.thumbnailsFolder);

			let templateMode: GalleryPreset["templateMode"] = "none";
			let templateFilePath = "";
			let templateInline = "";

			if (this.state.templateMode === "default") {
				const targetPath = joinPath(this.state.galleryFolder, "_template.md");
				const existing = this.app.vault.getAbstractFileByPath(normalizePath(targetPath));
				if (!(existing instanceof TFile)) {
					await this.app.vault.create(targetPath, DEFAULT_TEMPLATE_CONTENT);
				}
				templateMode = "file";
				templateFilePath = normalizePath(targetPath);
			} else if (this.state.templateMode === "file") {
				templateMode = "file";
				templateFilePath = this.state.templateFilePath;
			} else if (this.state.templateMode === "inline") {
				templateMode = "inline";
				templateInline = this.state.templateInline;
			}

			if (!this.state.baseFilePath) {
				new Notice("Base file path is required.");
				return;
			}

			const basePathNormalized = normalizePath(this.state.baseFilePath);
			const yaml = defaultBaseYaml(this.state.canonicalImageField);
			const baseParent = basePathNormalized.split("/").slice(0, -1).join("/");
			if (baseParent) await ensureFolder(this.app, baseParent);

			try {
				const exists = await this.app.vault.adapter.exists(basePathNormalized);
				if (exists) {
					new Notice(`Using existing base file: ${basePathNormalized}`);
				} else {
					await this.app.vault.adapter.write(basePathNormalized, yaml);
					new Notice(`Created base file: ${basePathNormalized}`);
				}
			} catch (baseErr) {
				new Notice(
					`Could not create base file at ${basePathNormalized}: ${
						baseErr instanceof Error ? baseErr.message : String(baseErr)
					}`,
				);
				return;
			}

			const preset: GalleryPreset = {
				...createEmptyPreset(generateId()),
				displayName: this.state.displayName,
				notesFolder: normalizePath(this.state.notesFolder),
				thumbnailsFolder: normalizePath(this.state.thumbnailsFolder),
				baseFilePath: normalizePath(this.state.baseFilePath),
				templateMode,
				templateFilePath,
				templateInline,
				canonicalImageField: this.state.canonicalImageField,
				nameField: this.state.nameField,
				categories: parseCsvList(this.state.categoriesText),
				statuses: parseCsvList(this.state.statusesText),
				autoTags: parseCsvList(this.state.autoTagsText),
			};

			this.resolved = true;
			this.onComplete(preset);
			this.close();
		} catch (err) {
			new Notice(`Setup failed: ${err instanceof Error ? err.message : String(err)}`);
		}
	}
}

export async function runSetupWizard(
	app: App,
	settings: GalleryForgeSettings,
): Promise<GalleryPreset | null> {
	return new Promise((resolve) => {
		new SetupWizardModal(app, settings, resolve).open();
	});
}

function defaultBaseYaml(imageField: string): string {
	return [
		"views:",
		"  - type: cards",
		"    name: Gallery",
		"    filters:",
		"      and:",
		`        - "!${imageField}.isEmpty()"`,
		"    order:",
		"      - file.name",
		`    image: note.${imageField}`,
		"    imageFit: contain",
		"    imageAspectRatio: 1",
		"",
	].join("\n");
}
