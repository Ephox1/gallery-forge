import { App, Modal, Notice, Setting } from "obsidian";
import { GalleryForgeSettings, GalleryPreset } from "../types/preset";
import { NormalizeLogEntry, runNormalize } from "../core/normalize";
import { parseCsvList } from "../core/utils";

export class NormalizeModal extends Modal {
	private readonly settings: GalleryForgeSettings;
	private readonly presets: GalleryPreset[];
	private presetId: string;
	private dryRun = true;
	private recursive = true;
	private clearDrifted = false;
	private fallbackText = "feature, cover, thumbnail, image";
	private logEl: HTMLElement | null = null;

	constructor(app: App, settings: GalleryForgeSettings, presets: GalleryPreset[]) {
		super(app);
		this.settings = settings;
		this.presets = presets;
		this.presetId = settings.defaultPresetId || presets[0]?.id || "";
	}

	onOpen(): void {
		this.render();
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private render(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("h2", { text: "Normalize existing notes" });

		if (this.presets.length === 0) {
			contentEl.createEl("p", { text: "No presets configured." });
			return;
		}

		new Setting(contentEl).setName("Preset").addDropdown((d) => {
			for (const p of this.presets) d.addOption(p.id, p.displayName);
			d.setValue(this.presetId).onChange((v) => {
				this.presetId = v;
			});
		});

		new Setting(contentEl).setName("Dry run").addToggle((t) =>
			t.setValue(this.dryRun).onChange((v) => {
				this.dryRun = v;
			}),
		);

		new Setting(contentEl).setName("Recursive").addToggle((t) =>
			t.setValue(this.recursive).onChange((v) => {
				this.recursive = v;
			}),
		);

		new Setting(contentEl)
			.setName("Clear drifted fields")
			.setDesc('Sets values to "" but never removes keys.')
			.addToggle((t) =>
				t.setValue(this.clearDrifted).onChange((v) => {
					this.clearDrifted = v;
				}),
			);

		new Setting(contentEl)
			.setName("Fallback fields priority")
			.setDesc("Comma-separated, highest priority first.")
			.addText((t) =>
				t.setValue(this.fallbackText).onChange((v) => {
					this.fallbackText = v;
				}),
			);

		this.logEl = contentEl.createEl("pre", { cls: "gallery-forge-log" });

		const actions = contentEl.createEl("div", { cls: "gallery-forge-actions" });
		actions.createEl("button", { text: "Close" }).onclick = (): void => this.close();
		const run = actions.createEl("button", { text: "Run" });
		run.onclick = (): void => {
			void this.run();
		};
	}

	private async run(): Promise<void> {
		if (!this.logEl) return;
		this.logEl.setText("Running...");
		const preset = this.presets.find((p) => p.id === this.presetId);
		if (!preset) {
			new Notice("Pick a preset.");
			return;
		}
		try {
			const report = await runNormalize(this.app, this.settings, {
				preset,
				dryRun: this.dryRun,
				recursive: this.recursive,
				clearDrifted: this.clearDrifted,
				fallbackOrder: parseCsvList(this.fallbackText),
			});
			this.logEl.empty();
			this.logEl.setText(formatReport(report.entries, report.changed, report.backupFolder));
			new Notice(
				`Normalize ${this.dryRun ? "(dry run) " : ""}complete: ${report.changed} changed, ${report.skipped} skipped.`,
			);
		} catch (err) {
			this.logEl.setText(`Error: ${err instanceof Error ? err.message : String(err)}`);
		}
	}
}

function formatReport(entries: NormalizeLogEntry[], changed: number, backupFolder: string | null): string {
	const lines: string[] = [];
	lines.push(`Entries: ${entries.length}, changed: ${changed}`);
	if (backupFolder) lines.push(`Backup: ${backupFolder}`);
	lines.push("");
	for (const e of entries) {
		lines.push(`[${e.level.toUpperCase()}] ${e.file} — ${e.message}`);
	}
	return lines.join("\n");
}
