import { App, FuzzySuggestModal, TFile, TFolder } from "obsidian";

export class FolderSuggestModal extends FuzzySuggestModal<string> {
	private readonly allowCreate: boolean;
	private readonly resolveFn: (path: string | null) => void;
	private resolved = false;

	constructor(app: App, allowCreate: boolean, resolve: (path: string | null) => void) {
		super(app);
		this.allowCreate = allowCreate;
		this.resolveFn = resolve;
		this.setPlaceholder(
			allowCreate ? "Type to pick or create a folder..." : "Type to pick a folder...",
		);
	}

	getItems(): string[] {
		const folders: string[] = ["/"];
		const walk = (folder: TFolder): void => {
			if (folder.path !== "/") folders.push(folder.path);
			for (const child of folder.children) {
				if (child instanceof TFolder) walk(child);
			}
		};
		walk(this.app.vault.getRoot());

		if (this.allowCreate) {
			const query = (this.inputEl?.value ?? "").trim();
			if (query && !folders.includes(query)) {
				folders.unshift(`[Create new folder] ${query}`);
			}
		}
		return folders;
	}

	getItemText(item: string): string {
		return item;
	}

	onChooseItem(item: string): void {
		this.resolved = true;
		if (item.startsWith("[Create new folder] ")) {
			this.resolveFn(item.replace("[Create new folder] ", ""));
		} else {
			this.resolveFn(item === "/" ? "" : item);
		}
	}

	onClose(): void {
		super.onClose();
		if (!this.resolved) this.resolveFn(null);
	}
}

export async function pickFolder(app: App, allowCreate: boolean): Promise<string | null> {
	return new Promise((resolve) => {
		const modal = new FolderSuggestModal(app, allowCreate, resolve);
		modal.open();
	});
}

export class FileSuggestModal extends FuzzySuggestModal<TFile> {
	private readonly filterFn: (f: TFile) => boolean;
	private readonly resolveFn: (file: TFile | null) => void;
	private resolved = false;

	constructor(app: App, filterFn: (f: TFile) => boolean, resolve: (file: TFile | null) => void) {
		super(app);
		this.filterFn = filterFn;
		this.resolveFn = resolve;
		this.setPlaceholder("Type to pick a file...");
	}

	getItems(): TFile[] {
		return this.app.vault.getFiles().filter(this.filterFn);
	}

	getItemText(item: TFile): string {
		return item.path;
	}

	onChooseItem(item: TFile): void {
		this.resolved = true;
		this.resolveFn(item);
	}

	onClose(): void {
		super.onClose();
		if (!this.resolved) this.resolveFn(null);
	}
}

export async function pickMarkdownFile(app: App): Promise<TFile | null> {
	return new Promise((resolve) => {
		const modal = new FileSuggestModal(app, (f) => f.extension === "md", resolve);
		modal.open();
	});
}

export async function pickBaseFile(app: App): Promise<TFile | null> {
	return new Promise((resolve) => {
		const modal = new FileSuggestModal(app, (f) => f.extension === "base", resolve);
		modal.open();
	});
}
