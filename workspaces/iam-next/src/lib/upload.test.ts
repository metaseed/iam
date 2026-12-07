import { describe, expect, it } from 'vitest';
import { fileToBase64, imageFiles, imageMarkdown, safeFileName, uploadPath } from './upload.ts';

describe('upload helpers', () => {
	it('builds a dated path under the doc folder', () => {
		expect(uploadPath('documents', 12, 'image', 'Screen shot (1).PNG', new Date('2023-02-02T21:19:27.399Z'))).toBe(
			'documents/12/image/20230202T211927399Z-Screen-shot-1-.PNG',
		);
	});
	it('keeps letters of any script and falls back for an empty name', () => {
		expect(safeFileName('图片 1.png')).toBe('图片-1.png');
		expect(safeFileName('///')).toBe('file');
	});
	it('reads base64 without the data prefix', async () => {
		expect(await fileToBase64(new Blob(['ABC']))).toBe('QUJD');
	});
	it('makes image markdown with a clean alt text', () => {
		expect(imageMarkdown('a [b].png', 'https://x/y.png')).toBe('![a b](https://x/y.png)');
	});
	it('keeps only image files', () => {
		const files = [new File(['x'], 'a.png', { type: 'image/png' }), new File(['x'], 'b.txt', { type: 'text/plain' })];
		expect(imageFiles(files).map((f) => f.name)).toEqual(['a.png']);
		expect(imageFiles(null)).toEqual([]);
	});
});
