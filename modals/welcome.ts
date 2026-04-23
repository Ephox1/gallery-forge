import { App, Modal } from "obsidian";

export type WelcomeChoice = "wizard" | "later";

export class WelcomeModal extends Modal {
	private readonly resolveFn: (choice: WelcomeChoice) => void;
	private resolved = false;

	constructor(app: App, resolve: (choice: WelcomeChoice) => void) {
		super(app);
		this.resolveFn = resolve;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("h2", { text: "Welcome to Gallery Forge" });
		contentEl.createEl("p", {
			text:
				"Gallery Forge turns any folder in your vault into a drag-and-drop image gallery. " +
				"Pick a folder to get started and we'll set up everything inside it.",
		});

		const actions = contentEl.createEl("div", { cls: "gallery-forge-actions" });
		const create = actions.createEl("button", { text: "Create my first gallery" });
		create.onclick = (): void => {
			this.resolved = true;
			this.resolveFn("wizard");
			this.close();
		};
		const later = actions.createEl("button", { text: "I'll configure later" });
		later.onclick = (): void => {
			this.resolved = true;
			this.resolveFn("later");
			this.close();
		};
	}

	onClose(): void {
		this.contentEl.empty();
		if (!this.resolved) this.resolveFn("later");
	}
}

export async function showWelcome(app: App): Promise<WelcomeChoice> {
	return new Promise((resolve) => {
		new WelcomeModal(app, resolve).open();
	});
}
