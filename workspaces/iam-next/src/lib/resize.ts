// Shrinks big images before they are uploaded (the old app used `pica`; the browser canvas is enough here).
// Only raster photos are touched: GIF (animation), SVG and small images are uploaded as they are.

export const MAX_SIDE = 1600;

/** Size after fitting into `max` x `max` without enlarging; the aspect ratio is kept. */
export function fitSize(width: number, height: number, max = MAX_SIDE): { width: number; height: number } {
	const scale = Math.min(1, max / Math.max(width, height));
	return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const RESIZABLE = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** The file itself when it needs no resize or the browser cannot do it; otherwise a smaller file of the same type. */
export async function resizeImage(file: File, max = MAX_SIDE): Promise<File> {
	if (!RESIZABLE.has(file.type) || typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file;
	try {
		const bitmap = await createImageBitmap(file);
		const size = fitSize(bitmap.width, bitmap.height, max);
		if (size.width === bitmap.width && size.height === bitmap.height) {
			bitmap.close();
			return file;
		}
		const canvas = document.createElement('canvas');
		canvas.width = size.width;
		canvas.height = size.height;
		const ctx = canvas.getContext('2d');
		if (!ctx) return file;
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(bitmap, 0, 0, size.width, size.height);
		bitmap.close();
		const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, file.type, 0.85));
		if (!blob || blob.size >= file.size) return file; // never make the upload bigger
		return new File([blob], file.name, { type: file.type, lastModified: file.lastModified });
	} catch {
		return file; // a failed resize must not block the upload
	}
}
