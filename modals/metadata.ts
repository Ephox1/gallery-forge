import { App, Modal, Notice, Setting } from "obsidian";
import { GalleryPreset } from "../types/preset";
import { cleanDisplayName, parseCsvList, safeGetFilePath } from "../core/utils";

export interface MetadataEntry {
	file: File;
	originalAbsolutePath: string | null;
	displayName: string;
	category: string;
	status: string;
	tags: string[];
	advancedFrontmatter: Record<string, string>;
	skip: boolean;
}

export interface MetadataResult {
	entries: MetadataEntry[];
	openAfterCreation: boolean;
}

function defaultStatus(preset: GalleryPreset): string {
	return preset.statuses[0] ?? "";
}

function initEntry(file: File, preset: GalleryPreset): MetadataEntry {
	return {
		file,
		originalAbsolutePath: safeGetFilePath(file),
		displayName: cleanDisplayName(file.name),
		category: preset.categories[0] ?? "",
		status: defaultStatus(preset),
		tags: [],
		advancedFrontmatter: {},
		skip: false,
	};
}

export class MetadataModal extends Modal {
	private readonly preset: GalleryPreset;
	private readonly entries: MetadataEntry[];
	private openAfter = true;
	private readonly resolveFn: (result: MetadataResult | null) => void;
	private resolved = false;

	constructor(
		app: App,
		preset: GalleryPreset,
		files: File[],
		resolve: (result: MetadataResult | null) => void,
	) {
		super(app);
		this.preset = preset;
		this.entries = files.map((f) => initEntry(f, preset));
		this.resolveFn = resolve;
	}

	onOpen(): void {
		if (this.entries.length === 1) {
			this.renderSingle();
		} else {
			this.renderBatch();
		}
	}

	onClose(): void {
		this.contentEl.empty();
		if (!this.resolved) this.resolveFn(null);
	}

	private renderSingle(): void {
		const { contentEl } = this;
		contentEl.empty();
		const e = this.entries[0];
		contentEl.createEl("h2", { text: "Gallery Forge — new entry" });

		new Setting(contentEl).setName("Name").addText((t) =>
			t.setValue(e.displayName).onChange((v) => {
				e.displayName = v;
			}),
		);

		if (this.preset.categories.length > 0) {
			new Setting(contentEl).setName("Category").addDropdown((d) => {
				for (const c of this.preset.categories) d.addOption(c, c);
				d.setValue(e.category || this.preset.categories[0]).onChange((v) => {
					e.category = v;
				});
			});
		}

		if (this.preset.statuses.length > 1) {
			new Setting(contentEl).setName("Status").addDropdown((d) => {
				for (const s of this.preset.statuses) d.addOption(s, s);
				d.setValue(e.status).onChange((v) => {
					e.status = v;
				});
			});
		}

		new Setting(contentEl)
			.setName("Tags")
			.setDesc("Comma-separated")
			.addText((t) =>
				t.setValue(e.tags.join(", ")).onChange((v) => {
					e.tags = parseCsvList(v);
				}),
			);

		const advWrap = contentEl.createEl("details");
		advWrap.createEl("summary", { text: "Advanced frontmatter" });
		const extraFields = ["artist", "source-url", "notes"];
		for (const field of extraFields) {
			new Setting(advWrap)
				.setName(field)
				.addText((t) =>
					t.setValue(e.advancedFrontmatter[field] ?? "").onChange((v) => {
						e.advancedFrontmatter[field] = v;
					}),
				);
		}

		new Setting(contentEl)
			.setName("Open note after creation")
			.addToggle((t) =>
				t.setValue(this.openAfter).onChange((v) => {
					this.openAfter = v;
				}),
			);

		this.renderActions(contentEl);
	}

	private renderBatch(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("h2", { text: `Gallery Forge — ${this.entries.length} entries` });

		const applyAll = contentEl.createEl("div", { cls: "gallery-forge-apply-all" });
		applyAll.createEl("strong", { text: "Apply to all: " });
		const applyCategory = applyAll.createEl("select");
		applyCategory.createEl("option", { text: "(category)", value: "" });
		for (const c of this.preset.categories) {
			applyCategory.createEl("option", { text: c, value: c });
		}
		const applyCategoryBtn = applyAll.createEl("button", { text: "Apply category" });
		applyCategoryBtn.onclick = (): void => {
			const value = applyCategory.value;
			if (value) {
				for (const e of this.entries) e.category = value;
				this.renderBatch();
			}
		};

		const tagsInput = applyAll.createEl("input", { type: "text", placeholder: "tags (comma-separated)" });
		const tagsBtn = applyAll.createEl("button", { text: "Apply tags" });
		tagsBtn.onclick = (): void => {
			const tags = parseCsvList(tagsInput.value);
			for (const e of this.entries) e.tags = tags;
			this.renderBatch();
		};

		if (this.preset.statuses.length > 1) {
			new Setting(contentEl).setName("Status (batch)").addDropdown((d) => {
				for (const s of this.preset.statuses) d.addOption(s, s);
				d.setValue(this.entries[0].status).onChange((v) => {
					for (const e of this.entries) e.status = v;
				});
			});
		}

		const table = contentEl.createEl("table", { cls: "gallery-forge-batch-table" });
		const head = table.createEl("tr");
		head.createEl("th", { text: "Skip" });
		head.createEl("th", { text: "Name" });
		if (this.preset.categories.length > 0) head.createEl("th", { text: "Category" });
		head.createEl("th", { text: "Tags" });

		for (const e of this.entries) {
			const row = table.createEl("tr");
			const skipCell = row.createEl("td");
			const skipBox = skipCell.createEl("input", { type: "checkbox" });
			skipBox.checked = e.skip;
			skipBox.onchange = (): void => {
				e.skip = skipBox.checked;
			};

			const nameCell = row.createEl("td");
			const nameInput = nameCell.createEl("input", { type: "text" });
			nameInput.value = e.displayName;
			nameInput.oninput = (): void => {
				e.displayName = nameInput.value;
			};

			if (this.preset.categories.length > 0) {
				const catCell = row.createEl("td");
				const catSelect = catCell.createEl("select");
				catSelect.createEl("option", { text: "", value: "" });
				for (const c of this.preset.categories) {
					catSelect.createEl("option", { text: c, value: c });
				}
				catSelect.value = e.category;
				catSelect.onchange = (): void => {
					e.category = catSelect.value;
				};
			}

			const tagsCell = row.createEl("td");
			const tagsInputRow = tagsCell.createEl("input", { type: "text" });
			tagsInputRow.value = e.tags.join(", ");
			tagsInputRow.oninput = (): void => {
				e.tags = parseCsvList(tagsInputRow.value);
			};
		}

		new Setting(contentEl)
			.setName("Open notes after creation")
			.setDesc("For small batches only (<=5).")
			.addToggle((t) =>
				t.setValue(this.openAfter).onChange((v) => {
					this.openAfter = v;
				}),
			);

		this.renderActions(contentEl);
	}

	private renderActions(parent: HTMLElement): void {
		const actions = parent.createEl("div", { cls: "gallery-forge-actions" });
		const cancel = actions.createEl("button", { text: "Cancel" });
		cancel.onclick = (): void => this.close();
		const submit = actions.createEl("button", { text: this.entries.length > 1 ? "Create all" : "Create" });
		submit.onclick = (): void => {
			if (this.entries.every((e) => e.skip)) {
				new Notice("All entries skipped — nothing to create.");
				return;
			}
			this.resolved = true;
			this.resolveFn({ entries: this.entries, openAfterCreation: this.openAfter });
			this.close();
		};
	}
}

export async function collectMetadata(
	app: App,
	preset: GalleryPreset,
	files: File[],
): Promise<MetadataResult | null> {
	return new Promise((resolve) => {
		new MetadataModal(app, preset, files, resolve).open();
	});
}
