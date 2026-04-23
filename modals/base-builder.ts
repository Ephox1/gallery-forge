import { App, Modal, Notice, Setting, TFile, normalizePath } from "obsidian";
import { BaseBuilderConfig, BaseView, renderBaseYaml } from "../core/base-writer";
import { ensureFolder, joinPath } from "../core/utils";
import { pickFolder } from "./suggesters";

export interface BaseBuilderInitial {
	filePath: string;
	imageField: string;
	categories?: string[];
	statuses?: string[];
	frontmatterFields?: string[];
}

export class BaseBuilderModal extends Modal {
	private filePath: string;
	private imageField: string;
	private readonly categories: string[];
	private readonly statuses: string[];
	private readonly frontmatterFields: string[];

	private view: BaseView = {
		type: "cards",
		name: "Gallery",
		filter: "",
		sortField: "file.name",
		sortDirection: "asc",
		imageField: "",
		imageFit: "contain",
		imageAspectRatio: 1,
	};

	private readonly resolveFn: (path: string | null) => void;
	private resolved = false;
	private previewEl: HTMLElement | null = null;

	constructor(app: App, initial: BaseBuilderInitial, resolve: (path: string | null) => void) {
		super(app);
		this.filePath = initial.filePath;
		this.imageField = initial.imageField || "image";
		this.view.imageField = this.imageField;
		this.view.filter = `!${this.imageField}.isEmpty()`;
		this.categories = initial.categories ?? [];
		this.statuses = initial.statuses ?? [];
		this.frontmatterFields = initial.frontmatterFields ?? [];
		this.resolveFn = resolve;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("h2", { text: "Base Builder" });

		new Setting(contentEl)
			.setName("Base file path")
			.setDesc(".base file to create or replace")
			.addText((t) =>
				t.setValue(this.filePath).onChange((v) => {
					this.filePath = v;
					this.updatePreview();
				}),
			)
			.addButton((b) =>
				b.setButtonText("Browse folder").onClick(async () => {
					const folder = await pickFolder(this.app, true);
					if (folder !== null) {
						const current = this.filePath.split("/").pop() ?? "Gallery.base";
						this.filePath = joinPath(folder, current);
						this.onOpen();
					}
				}),
			);

		new Setting(contentEl).setName("View name").addText((t) =>
			t.setValue(this.view.name).onChange((v) => {
				this.view.name = v || "Gallery";
				this.updatePreview();
			}),
		);

		new Setting(contentEl)
			.setName("View type")
			.addDropdown((d) =>
				d
					.addOption("cards", "Cards")
					.addOption("table", "Table")
					.setValue(this.view.type)
					.onChange((v) => {
						this.view.type = v as "cards" | "table";
						this.updatePreview();
					}),
			);

		new Setting(contentEl).setName("Image field").addText((t) =>
			t.setValue(this.view.imageField ?? this.imageField).onChange((v) => {
				this.view.imageField = v || this.imageField;
				this.updatePreview();
			}),
		);

		new Setting(contentEl)
			.setName("Image fit")
			.addDropdown((d) =>
				d
					.addOption("contain", "contain")
					.addOption("cover", "cover")
					.setValue(this.view.imageFit ?? "contain")
					.onChange((v) => {
						this.view.imageFit = v as "contain" | "cover";
						this.updatePreview();
					}),
			);

		new Setting(contentEl)
			.setName("Aspect ratio")
			.addDropdown((d) => {
				const options = ["1", "0.8", "0.75", "1.777", "custom"];
				for (const opt of options) d.addOption(opt, opt);
				const cur = String(this.view.imageAspectRatio ?? 1);
				d.setValue(options.includes(cur) ? cur : "custom").onChange((v) => {
					if (v === "custom") {
						const input = prompt("Enter aspect ratio as a number (width / height):", String(this.view.imageAspectRatio ?? 1));
						const n = Number(input);
						if (!isNaN(n) && n > 0) {
							this.view.imageAspectRatio = n;
						}
					} else {
						this.view.imageAspectRatio = Number(v);
					}
					this.updatePreview();
				});
			});

		new Setting(contentEl)
			.setName("Filter expression")
			.setDesc("Bases filter syntax. Example: !image.isEmpty() and status == \"active\"")
			.addTextArea((t) =>
				t.setValue(this.view.filter ?? "").onChange((v) => {
					this.view.filter = v;
					this.updatePreview();
				}),
			);

		new Setting(contentEl).setName("Sort field").addDropdown((d) => {
			const fields = [
				"file.name",
				"file.folder",
				"file.ctime",
				"file.mtime",
				...this.frontmatterFields,
			];
			for (const f of fields) d.addOption(f, f);
			d.setValue(this.view.sortField).onChange((v) => {
				this.view.sortField = v;
				this.updatePreview();
			});
		});

		new Setting(contentEl)
			.setName("Sort direction")
			.addDropdown((d) =>
				d
					.addOption("asc", "Ascending")
					.addOption("desc", "Descending")
					.setValue(this.view.sortDirection)
					.onChange((v) => {
						this.view.sortDirection = v as "asc" | "desc";
						this.updatePreview();
					}),
			);

		contentEl.createEl("h3", { text: "Preview" });
		this.previewEl = contentEl.createEl("pre", { cls: "gallery-forge-preview" });
		this.updatePreview();

		const actions = new Setting(contentEl);
		actions.addButton((b) =>
			b.setButtonText("Cancel").onClick(() => {
				this.close();
			}),
		);
		actions.addButton((b) =>
			b
				.setButtonText("Save base file")
				.setCta()
				.onClick(() => {
					void this.save();
				}),
		);
	}

	private updatePreview(): void {
		if (!this.previewEl) return;
		const yaml = renderBaseYaml(this.config());
		this.previewEl.empty();
		this.previewEl.setText(yaml);
	}

	private config(): BaseBuilderConfig {
		return {
			filePath: this.filePath,
			imageField: this.imageField,
			views: [this.view],
		};
	}

	private async save(): Promise<void> {
		if (!this.filePath) {
			new Notice("Base file path is required.");
			return;
		}
		const normalized = normalizePath(this.filePath);
		const parentFolder = normalized.split("/").slice(0, -1).join("/");
		await ensureFolder(this.app, parentFolder);

		const yaml = renderBaseYaml(this.config());
		const existing = this.app.vault.getAbstractFileByPath(normalized);
		if (existing instanceof TFile) {
			const ok = confirm(`Replace existing base file?\n${normalized}`);
			if (!ok) return;
			await this.app.vault.modify(existing, yaml);
		} else {
			await this.app.vault.create(normalized, yaml);
		}

		this.resolved = true;
		this.resolveFn(normalized);
		this.close();
	}

	onClose(): void {
		const { contentEl } = this;
		contentEl.empty();
		if (!this.resolved) this.resolveFn(null);
	}
}

export async function openBaseBuilder(
	app: App,
	initial: BaseBuilderInitial,
): Promise<string | null> {
	return new Promise((resolve) => {
		new BaseBuilderModal(app, initial, resolve).open();
	});
}
