// Helpers for uploading images next to a doc (port of `FileUploadService`): the file name, the base64 content and the
// markdown that points at the uploaded file.

/** `documents/<id>/<sub folder>/<date>-<name>`: the date keeps repeated uploads of `image.png` apart. */
export function uploadPath(folder: string, docId: number, subFolder: string, fileName: string, now = new Date()): string {
	const date = now.toISOString().replace(/[-:.]/g, ''); // 2023-02-02T21:19:27.399Z -> 20230202T211927399Z
	return `${folder}/${docId}/${subFolder}/${date}-${safeFileName(fileName)}`;
}

/** Letters (any script), digits, `.`, `_` and `-` are kept; everything else becomes `-`, so the url needs no escaping. */
export function safeFileName(name: string): string {
	const cleaned = name.trim().replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '');
	return cleaned || 'file';
}

/** The content of a file as base64 without the `data:` prefix. */
export function fileToBase64(file: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onerror = () => reject(reader.error ?? new Error('Could not read the file.'));
		reader.onload = () => {
			const result = String(reader.result);
			resolve(result.slice(result.indexOf(',') + 1));
		};
		reader.readAsDataURL(file);
	});
}

/** `![name](url)`, with the file's base name as the alt text (brackets removed so the markdown stays valid). */
export function imageMarkdown(fileName: string, url: string): string {
	const alt = fileName.replace(/\.[^.]*$/, '').replace(/[[\]]/g, '');
	return `![${alt}](${url})`;
}

/** Image files out of a `FileList` or a clipboard/drag item list. */
export function imageFiles(files: Iterable<File> | ArrayLike<File> | null | undefined): File[] {
	return files ? Array.from(files as ArrayLike<File>).filter((f) => f.type.startsWith('image/')) : [];
}
