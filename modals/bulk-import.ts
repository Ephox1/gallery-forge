import { App, Modal, Notice, Setting, TFile, TFolder, normalizePath } from "obsidian";
import { GalleryForgeSettings, GalleryPreset } from "../types/preset";
import { createGalleryEntry } from "../core/creator";
import { fileFromPath } from "../core/thumbnail";
import {
	cleanDisplayName,
	isDesktop,
	isImageFile,
	joinPath,
	parseCsvList,
	timestampSafe,
} from "../core/utils";
import { pickFolder } from "./suggesters";

interface ScannedItem {
	absolutePath: string | null;
	vaultPath: string | null;
	fileName: string;
	displayName: string;
	skip: boolean;
}

export class BulkImportModal extends Modal {
	private readonly settings: GalleryForgeSettings;
	private readonly presets: GalleryPreset[];
	private presetId: string;

	private vaultFolder: string | null = null;
	private externalFolder: string | null = null;
	private recursive = true;
	private types = { png: true, jpg: true, webp: true, gif: true };
	private defaultCategory = "";
	private defaultStatus = "";
	private defaultTagsText = "";
	private reviewBeforeCreating = true;

	private scanned: ScannedItem[] = [];

	constructor(app: App, settings: GalleryForgeSettings, presets: GalleryPreset[], defaultPresetId: string) {
		super(app);
		this.settings = settings;
		this.presets = presets;
		this.presetId = defaultPresetId || (presets[0]?.id ?? "");
	}

	onOpen(): void {
		this.renderConfig();
	}

	private renderConfig(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("h2", { text: "Bulk import folder" });

		if (this.presets.length === 0) {
			contentEl.createEl("p", { text: "No presets configured. Set one up first." });
			this.renderActions(contentEl, [], false);
			return;
		}

		new Setting(contentEl).setName("Target gallery").addDropdown((d) => {
			for (const p of this.presets) d.addOption(p.id, p.displayName);
			d.setValue(this.presetId).onChange((v) => {
				this.presetId = v;
			});
		});

		new Setting(contentEl)
			.setName("Vault folder")
			.setDesc(this.vaultFolder === null ? "(not picked)" : this.vaultFolder || "(vault root)")
			.addButton((b) =>
				b.setButtonText("Pick vault folder").onClick(async () => {
					const f = await pickFolder(this.app, false);
					if (f !== null) {
						this.vaultFolder = f;
						this.externalFolder = null;
						this.renderConfig();
					}
				}),
			);

		if (isDesktop()) {
			new Setting(contentEl)
				.setName("External folder (on disk)")
				.setDesc(this.externalFolder ?? "(not picked)")
				.addButton((b) =>
					b.setButtonText("Pick external folder").onClick(async () => {
						const folder = await pickExternalFolder();
						if (folder) {
							this.externalFolder = folder;
							this.vaultFolder = null;
							this.renderConfig();
						}
					}),
				);
		}

		new Setting(contentEl).setName("Recursive").addToggle((t) =>
			t.setValue(this.recursive).onChange((v) => {
				this.recursive = v;
			}),
		);

		const typesSetting = new Setting(contentEl).setName("File types");
		typesSetting.addToggle((t) =>
			t
				.setTooltip("PNG")
				.setValue(this.types.png)
				.onChange((v) => {
					this.types.png = v;
				}),
		);
		typesSetting.addToggle((t) =>
			t
				.setTooltip("JPG")
				.setValue(this.types.jpg)
				.onChange((v) => {
					this.types.jpg = v;
				}),
		);
		typesSetting.addToggle((t) =>
			t
				.setTooltip("WebP")
				.setValue(this.types.webp)
				.onChange((v) => {
					this.types.webp = v;
				}),
		);
		typesSetting.addToggle((t) =>
			t
				.setTooltip("GIF")
				.setValue(this.types.gif)
				.onChange((v) => {
					this.types.gif = v;
				}),
		);

		const preset = this.currentPreset();
		if (preset && preset.categories.length > 0) {
			new Setting(contentEl).setName("Default category").addDropdown((d) => {
				d.addOption("", "(none)");
				for (const c of preset.categories) d.addOption(c, c);
				d.setValue(this.defaultCategory).onChange((v) => {
					this.defaultCategory = v;
				});
			});
		}

		if (preset && preset.statuses.length > 1) {
			new Setting(contentEl).setName("Default status").addDropdown((d) => {
				for (const s of preset.statuses) d.addOption(s, s);
				d.setValue(this.defaultStatus || preset.statuses[0]).onChange((v) => {
					this.defaultStatus = v;
				});
			});
		}

		new Setting(contentEl).setName("Default tags").addText((t) =>
			t.setValue(this.defaultTagsText).onChange((v) => {
				this.defaultTagsText = v;
			}),
		);

		new Setting(contentEl).setName("Review before creating").addToggle((t) =>
			t.setValue(this.reviewBeforeCreating).onChange((v) => {
				this.reviewBeforeCreating = v;
			}),
		);

		this.renderActions(contentEl, [], true);
	}

	private renderReview(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("h2", { text: `Review ${this.scanned.length} files` });

		const table = contentEl.createEl("table", { cls: "gallery-forge-batch-table" });
		const head = table.createEl("tr");
		head.createEl("th", { text: "Skip" });
		head.createEl("th", { text: "Source" });
		head.createEl("th", { text: "Name" });

		for (const item of this.scanned) {
			const row = table.createEl("tr");
			const skip = row.createEl("td").createEl("input", { type: "checkbox" });
			skip.checked = item.skip;
			skip.onchange = (): void => {
				item.skip = skip.checked;
			};
			row.createEl("td", { text: item.absolutePath ?? item.vaultPath ?? "" });
			const nameCell = row.createEl("td");
			const input = nameCell.createEl("input", { type: "text" });
			input.value = item.displayName;
			input.oninput = (): void => {
				item.displayName = input.value;
			};
		}

		const actions = contentEl.createEl("div", { cls: "gallery-forge-actions" });
		actions.createEl("button", { text: "Cancel" }).onclick = (): void => this.close();
		const run = actions.createEl("button", { text: "Import" });
		run.onclick = (): void => {
			void this.runImport();
		};
	}

	private renderActions(parent: HTMLElement, _items: unknown[], showScan: boolean): void {
		const actions = parent.createEl("div", { cls: "gallery-forge-actions" });
		actions.createEl("button", { text: "Cancel" }).onclick = (): void => this.close();
		if (showScan) {
			actions.createEl("button", { text: "Scan and import" }).onclick = (): void => {
				void this.scan();
			};
		}
	}

	private currentPreset(): GalleryPreset | null {
		return this.presets.find((p) => p.id === this.presetId) ?? null;
	}

	private async scan(): Promise<void> {
		const preset = this.currentPreset();
		if (!preset) {
			new Notice("Select a target gallery first.");
			return;
		}

		this.scanned = [];

		if (this.vaultFolder !== null) {
			const rootPath = this.vaultFolder === "" ? "/" : this.vaultFolder;
			const root = this.app.vault.getAbstractFileByPath(normalizePath(rootPath === "/" ? "" : rootPath));
			const rootFolder = rootPath === "/" ? this.app.vault.getRoot() : root;
			if (rootFolder instanceof TFolder) {
				const walk = (folder: TFolder): void => {
					for (const child of folder.children) {
						if (child instanceof TFolder && this.recursive) {
							walk(child);
						} else if (child instanceof TFolder) {
							continue;
						} else if ("extension" in child && isImageFile(child.name) && this.typeAllowed(child.name)) {
							this.scanned.push({
								absolutePath: null,
								vaultPath: child.path,
								fileName: child.name,
								displayName: cleanDisplayName(child.name),
								skip: false,
							});
						}
					}
				};
				walk(rootFolder);
			}
		} else if (this.externalFolder) {
			const items = await listExternalImages(this.externalFolder, this.recursive);
			for (const full of items) {
				const fname = externalBasename(full);
				if (!isImageFile(fname) || !this.typeAllowed(fname)) continue;
				this.scanned.push({
					absolutePath: full,
					vaultPath: null,
					fileName: fname,
					displayName: cleanDisplayName(fname),
					skip: false,
				});
			}
		} else {
			new Notice("Pick a source folder first.");
			return;
		}

		if (this.scanned.length === 0) {
			new Notice("No matching image files found.");
			return;
		}

		if (this.reviewBeforeCreating) {
			this.renderReview();
		} else {
			await this.runImport();
		}
	}

	private typeAllowed(name: string): boolean {
		const lower = name.toLowerCase();
		if (lower.endsWith(".png")) return this.types.png;
		if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return this.types.jpg;
		if (lower.endsWith(".webp")) return this.types.webp;
		if (lower.endsWith(".gif")) return this.types.gif;
		return false;
	}

	private async runImport(): Promise<void> {
		const preset = this.currentPreset();
		if (!preset) return;

		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("h2", { text: "Importing..." });
		const progress = contentEl.createEl("div", { cls: "gallery-forge-progress" });
		const bar = progress.createEl("div", { cls: "gallery-forge-progress-bar" });

		const totalActive = this.scanned.filter((i) => !i.skip).length;
		let done = 0;
		let ok = 0;
		let failed = 0;
		const errors: string[] = [];

		const defaultTags = parseCsvList(this.defaultTagsText);

		for (const item of this.scanned) {
			if (item.skip) continue;
			try {
				let file: File | null = null;
				let originalAbsolutePath: string | null = null;

				if (item.vaultPath) {
					const tfile = this.app.vault.getAbstractFileByPath(normalizePath(item.vaultPath));
					if (tfile instanceof TFile) {
						const buf = await this.app.vault.readBinary(tfile);
						file = new File([buf], item.fileName, { type: mimeFromName(item.fileName) });
						originalAbsolutePath = null;
					}
				} else if (item.absolutePath) {
					file = await fileFromPath(item.absolutePath);
					originalAbsolutePath = item.absolutePath;
				}

				if (!file) {
					failed++;
					errors.push(`Failed to read: ${item.fileName}`);
					continue;
				}

				await createGalleryEntry(this.app, this.settings, preset, {
					file,
					displayName: item.displayName,
					category: this.defaultCategory,
					status: this.defaultStatus || preset.statuses[0] || "",
					tags: defaultTags,
					advancedFrontmatter: {},
					originalAbsolutePath,
				});
				ok++;
			} catch (err) {
				failed++;
				errors.push(`${item.fileName}: ${err instanceof Error ? err.message : String(err)}`);
			}

			done++;
			bar.style.width = `${Math.round((done / totalActive) * 100)}%`;
		}

		await this.writeLog(preset, ok, failed, errors);

		new Notice(`Imported ${ok} of ${totalActive} files. ${failed} failed.`);
		this.close();
	}

	private async writeLog(preset: GalleryPreset, ok: number, failed: number, errors: string[]): Promise<void> {
		const stamp = timestampSafe();
		const logPath = joinPath(preset.notesFolder, `.gallery-forge-import-log-${stamp}.md`);
		const lines = [
			`# Import log ${stamp}`,
			``,
			`- Target: ${preset.displayName}`,
			`- Succeeded: ${ok}`,
			`- Failed: ${failed}`,
			``,
			`## Errors`,
			...(errors.length > 0 ? errors.map((e) => `- ${e}`) : ["(none)"]),
		];
		try {
			await this.app.vault.create(logPath, lines.join("\n"));
		} catch {
			/* non-fatal */
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

function mimeFromName(name: string): string {
	const lower = name.toLowerCase();
	if (lower.endsWith(".png")) return "image/png";
	if (lower.endsWith(".webp")) return "image/webp";
	if (lower.endsWith(".gif")) return "image/gif";
	return "image/jpeg";
}

function externalBasename(p: string): string {
	const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
	return i >= 0 ? p.slice(i + 1) : p;
}

async function pickExternalFolder(): Promise<string | null> {
	try {
		const req = (globalThis as unknown as { require?: (m: string) => unknown }).require;
		if (typeof req !== "function") return null;
		const electron = req("electron") as {
			remote?: { dialog?: { showOpenDialog: (opts: unknown) => Promise<{ canceled: boolean; filePaths: string[] }> } };
			ipcRenderer?: unknown;
		};
		const dialog = electron?.remote?.dialog ?? tryLoadRemoteDialog(req);
		if (!dialog) return null;
		const result = await dialog.showOpenDialog({ properties: ["openDirectory"] });
		if (result.canceled || result.filePaths.length === 0) return null;
		return result.filePaths[0];
	} catch {
		return null;
	}
}

function tryLoadRemoteDialog(
	req: (m: string) => unknown,
): { showOpenDialog: (opts: unknown) => Promise<{ canceled: boolean; filePaths: string[] }> } | null {
	try {
		const remote = req("@electron/remote") as {
			dialog: { showOpenDialog: (opts: unknown) => Promise<{ canceled: boolean; filePaths: string[] }> };
		};
		return remote?.dialog ?? null;
	} catch {
		return null;
	}
}

async function listExternalImages(root: string, recursive: boolean): Promise<string[]> {
	try {
		const req = (globalThis as unknown as { require?: (m: string) => unknown }).require;
		if (typeof req !== "function") return [];
		const fs = req("fs") as {
			promises: {
				readdir: (p: string, o?: unknown) => Promise<Array<{ name: string; isDirectory: () => boolean; isFile: () => boolean }>>;
			};
		};
		const pathMod = req("path") as { join: (a: string, b: string) => string };
		const out: string[] = [];
		const walk = async (dir: string): Promise<void> => {
			const entries = await fs.promises.readdir(dir, { withFileTypes: true });
			for (const entry of entries) {
				const full = pathMod.join(dir, entry.name);
				if (entry.isDirectory()) {
					if (recursive) await walk(full);
				} else if (entry.isFile() && isImageFile(entry.name)) {
					out.push(full);
				}
			}
		};
		await walk(root);
		return out;
	} catch {
		return [];
	}
}
