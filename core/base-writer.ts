export type BaseViewType = "cards" | "table";

export interface BaseView {
	type: BaseViewType;
	name: string;
	filter?: string;
	sortField: string;
	sortDirection: "asc" | "desc";
	imageField?: string;
	imageFit?: "contain" | "cover";
	imageAspectRatio?: number;
	tableColumns?: string[];
}

export interface BaseBuilderConfig {
	filePath: string;
	imageField: string;
	views: BaseView[];
}

function yamlString(value: string): string {
	if (/[:\#\[\]\{\}\"\'\&\*\!\|\>\%\@\`]|^\s|\s$/.test(value) || value.length === 0) {
		return JSON.stringify(value);
	}
	return value;
}

function renderView(view: BaseView, defaultImageField: string): string {
	const lines: string[] = [];
	lines.push(`  - type: ${view.type}`);
	lines.push(`    name: ${yamlString(view.name)}`);

	const filter = view.filter && view.filter.trim().length > 0 ? view.filter.trim() : "";
	if (filter) {
		lines.push(`    filters:`);
		lines.push(`      and:`);
		lines.push(`        - ${yamlString(filter)}`);
	}

	if (view.type === "table" && view.tableColumns && view.tableColumns.length > 0) {
		lines.push(`    order:`);
		for (const col of view.tableColumns) {
			lines.push(`      - ${col}`);
		}
	} else {
		lines.push(`    order:`);
		const orderPrefix = view.sortDirection === "desc" ? "-" : "";
		lines.push(`      - ${orderPrefix}${view.sortField}`);
	}

	if (view.type === "cards") {
		const img = view.imageField ?? defaultImageField;
		lines.push(`    image: note.${img}`);
		if (view.imageFit) {
			lines.push(`    imageFit: ${view.imageFit}`);
		}
		if (typeof view.imageAspectRatio === "number") {
			lines.push(`    imageAspectRatio: ${view.imageAspectRatio}`);
		}
	}

	return lines.join("\n");
}

export function renderBaseYaml(config: BaseBuilderConfig): string {
	const parts: string[] = [];
	parts.push(`views:`);
	for (const view of config.views) {
		parts.push(renderView(view, config.imageField));
	}
	return parts.join("\n") + "\n";
}
