import { ThumbnailFormat } from "../types/preset";
import { debug, mimeFromFormat } from "./utils";

export interface ThumbnailOptions {
	maxWidth: number;
	format: ThumbnailFormat;
	quality: number;
}

export interface ThumbnailResult {
	data: ArrayBuffer;
	width: number;
	height: number;
}

export async function generateThumbnail(
	file: File | Blob,
	opts: ThumbnailOptions,
): Promise<ThumbnailResult> {
	const bitmap = await createImageBitmap(file);
	try {
		const srcW = bitmap.width;
		const srcH = bitmap.height;
		if (srcW === 0 || srcH === 0) {
			throw new Error("Image has zero dimensions");
		}
		const scale = srcW > opts.maxWidth ? opts.maxWidth / srcW : 1;
		const outW = Math.max(1, Math.round(srcW * scale));
		const outH = Math.max(1, Math.round(srcH * scale));

		const canvas = new OffscreenCanvas(outW, outH);
		const ctx = canvas.getContext("2d");
		if (!ctx) throw new Error("Failed to create OffscreenCanvas 2d context");
		ctx.drawImage(bitmap, 0, 0, outW, outH);

		const mime = mimeFromFormat(opts.format);
		const blob = await canvas.convertToBlob({
			type: mime,
			quality: opts.quality,
		});
		const buffer = await blob.arrayBuffer();
		debug("thumbnail created", { srcW, srcH, outW, outH, bytes: buffer.byteLength });
		return { data: buffer, width: outW, height: outH };
	} finally {
		bitmap.close();
	}
}

export async function fileFromPath(absolutePath: string): Promise<File | null> {
	try {
		const req = (globalThis as unknown as { require?: (m: string) => unknown }).require;
		if (typeof req !== "function") return null;
		const fs = req("fs") as {
			promises: { readFile: (p: string) => Promise<Buffer> };
		};
		const pathMod = req("path") as { basename: (p: string) => string };
		const buf = await fs.promises.readFile(absolutePath);
		const name = pathMod.basename(absolutePath);
		const ext = name.split(".").pop()?.toLowerCase() ?? "";
		const mime =
			ext === "png"
				? "image/png"
				: ext === "webp"
					? "image/webp"
					: ext === "gif"
						? "image/gif"
						: "image/jpeg";
		return new File([new Uint8Array(buf)], name, { type: mime });
	} catch (err) {
		debug("fileFromPath failed", err);
		return null;
	}
}
