import { App, Modal, Notice, Setting, TFile, TFolder, normalizePath } from "obsidian";
import { GalleryForgeSettings } from "../types/preset";
import { joinPath } from "../core/utils";

export class RestoreBackupModal extends Modal {
	private readonly settings: GalleryForgeSettings;
	private selected = "";

	constructor(app: App, settings: GalleryForgeSettings) {
		super(app);
		this.settings = settings;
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
		contentEl.createEl("h2", { text: "Restore from backup" });

		const backups = this.listBackups();
		if (backups.length === 0) {
			contentEl.createEl("p", { text: "No backups found." });
			const actions = contentEl.createEl("div", { cls: "gallery-forge-actions" });
			actions.createEl("button", { text: "Close" }).onclick = (): void => this.close();
			return;
		}

		new Setting(contentEl).setName("Backup timestamp").addDropdown((d) => {
			for (const b of backups) d.addOption(b, b);
			this.selected = this.selected || backups[0];
			d.setValue(this.selected).onChange((v) => {
				this.selected = v;
			});
		});

		const actions = contentEl.createEl("div", { cls: "gallery-forge-actions" });
		actions.createEl("button", { text: "Cancel" }).onclick = (): void => this.close();
		const restore = actions.createEl("button", { text: "Restore" });
		restore.onclick = (): void => {
			void this.restore();
		};
	}

	private listBackups(): string[] {
		const root = this.app.vault.getAbstractFileByPath(normalizePath(this.settings.backupsFolder));
		if (!(root instanceof TFolder)) return [];
		const out: string[] = [];
		for (const child of root.children) {
			if (child instanceof TFolder) out.push(child.name);
		}
		return out.sort().reverse();
	}

	private async restore(): Promise<void> {
		const backupRoot = joinPath(this.settings.backupsFolder, this.selected);
		const rootFolder = this.app.vault.getAbstractFileByPath(backupRoot);
		if (!(rootFolder instanceof TFolder)) {
			new Notice("Backup folder missing.");
			return;
		}

		const toRestore: { src: TFile; dest: string }[] = [];
		const walk = (folder: TFolder, rel: string): void => {
			for (const child of folder.children) {
				const childRel = rel ? `${rel}/${child.name}` : child.name;
				if (child instanceof TFolder) {
					walk(child, childRel);
				} else if (child instanceof TFile) {
					toRestore.push({ src: child, dest: childRel });
				}
			}
		};
		walk(rootFolder, "");

		const ok = confirm(`Restore ${toRestore.length} files? This overwrites current versions.`);
		if (!ok) return;

		let done = 0;
		for (const { src, dest } of toRestore) {
			const content = await this.app.vault.read(src);
			const existing = this.app.vault.getAbstractFileByPath(dest);
			if (existing instanceof TFile) {
				await this.app.vault.modify(existing, content);
			} else {
				const parts = dest.split("/").slice(0, -1).join("/");
				if (parts) {
					const folder = this.app.vault.getAbstractFileByPath(parts);
					if (!(folder instanceof TFolder)) {
						await this.app.vault.createFolder(parts).catch(() => {});
					}
				}
				await this.app.vault.create(dest, content);
			}
			done++;
		}

		new Notice(`Restored ${done} files from backup ${this.selected}.`);
		this.close();
	}
}
