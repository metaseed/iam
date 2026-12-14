// Doc content: the files `documents/<id>.<format>` and their history, plus creating and deleting a doc
// (the issue and the file go together).
import { credentials } from '../../github/auth.ts';
import { Logger } from '../../lib/logger.ts';
import { HttpError } from '../../lib/http.ts';
import type { Commit } from '../../github/model.ts';
import { uploadPath } from '../../lib/upload.ts';
import { splitHeadMeta } from '../../markdown/render.ts';
import { getTitle, metaFromContent, sanitizeTitle } from '../doc-meta.ts';
import type { Doc, DocContent, DocMeta } from '../model.ts';
import { DOCUMENTS_FOLDER_NAME, type GithubContext, is404, isRateLimited } from './context.ts';
import type { GithubMetas } from './metas.ts';

const log = Logger('github-cache');

const commitMessage = (title: string, version?: string, change?: string): string =>
	`${title}${version ? `, ver: ${version}` : ''}${change ? `, change: ${change}` : ''}`;

export class GithubDocs {
	constructor(
		private readonly ctx: GithubContext,
		private readonly metas: GithubMetas,
	) {}

	/** Creates the doc: an issue (a closed one is reused) for the id, the file, and the meta in the issue body. */
	async create(content: string, format: string): Promise<Doc> {
		const { ctx } = this;
		const repo = await ctx.repo();
		const title = getTitle(content);
		const closed = await repo.issue.list({ state: 'closed' });
		const reused = closed.length > 0;
		const issue = reused ? closed[closed.length - 1]! : await repo.issue.create({ title });
		log.debug(reused ? 'reused closed issue' : 'created issue', issue.number);
		const id = issue.number;
		try {
			const path = `${DOCUMENTS_FOLDER_NAME}/${id}.${format}`;
			const message = commitMessage(title, '1.0.0', 'create document');
			let file;
			try {
				file = await repo.newFile(path, content, message);
			} catch (e) {
				if (!(e instanceof HttpError) || e.status !== 422) throw e;
				// the file is already there (a reused issue number): overwrite it
				// a 422 for another reason must not turn into a confusing 404 from this lookup
				const { sha } = await repo.getSha(path).catch((err) => {
					throw err instanceof HttpError && err.status === 404 ? e : err;
				});
				file = await repo.updateFile(path, content, sha, message);
			}
			const url = ctx.options.contentUrl(id, title, format);
			const { meta, metaStr } = metaFromContent(id, content, url, format, new Date(issue.created_at), new Date(issue.updated_at));
			await repo.issue.edit(id, { title, state: 'open', body: metaStr });
			return { meta, content: { id, content, sha: file.content!.sha, format, isDeleted: false } };
		} catch (e) {
			await repo.issue.edit(id, { state: 'closed' }).catch((err) => log.error('could not close issue after failed create', err));
			throw e;
		}
	}

	/**
	 * Reads `documents/<id>.<format>`. On 404 it asks the issue for the real format/title (and whether the doc was
	 * deleted), then tries `<Title>_<id>.<format>` and finally the bare `<id>`. Deleted docs return `isDeleted`.
	 */
	async readContent(id: number, format: string): Promise<DocContent> {
		const { ctx } = this;
		const repo = await ctx.repo();
		let state = 0;
		// Signed out (or out of quota) reads the file from the raw endpoint, which has no API limit.
		const fetchFile = (path: string): Promise<{ content?: string; sha: string }> =>
			ctx.withFallbacks({
				signedOut: [() => repo.getContentsRaw(path)],
				api: async () => (await repo.getContents(path)) as { content?: string; sha: string },
				rateLimited: [() => repo.getContentsRaw(path)],
			});
		const get = async (fmt: string, isDeleted = false, title?: string): Promise<DocContent> => {
			if (isDeleted) return { id, content: '', sha: '', format: fmt, isDeleted: true };
			const path = `${DOCUMENTS_FOLDER_NAME}/${title ? `${sanitizeTitle(title)}_` : ''}${id}${fmt ? `.${fmt}` : ''}`;
			try {
				const c = await fetchFile(path);
				return { id, content: c.content ?? '', sha: c.sha, format: fmt, isDeleted: false };
			} catch (e) {
				if (!is404(e)) throw e;
				if (state === 0) {
					state = 1;
					let meta: DocMeta;
					try {
						meta = await this.metas.readMeta(id); // someone may have renamed or deleted it
					} catch (metaError) {
						if (!isRateLimited(metaError)) throw metaError;
						state = 2; // cannot ask: only the bare name is left to try
						return get('');
					}
					return get(meta.format, meta.isDeleted, meta.title);
				}
				if (fmt && state === 1) {
					state = 2;
					return get('');
				}
				throw new Error(`could not get content of id: ${id}, format: ${format}`);
			}
		};
		return get(format);
	}

	/** Commits the file (needs the stored sha), then writes the new meta into the issue. */
	async update(docMeta: DocMeta, docContent: DocContent, changeLog: string): Promise<Doc> {
		const { ctx } = this;
		const repo = await ctx.repo();
		const { id, content, format, sha } = docContent;
		const title = docMeta.title;
		const message = commitMessage(title, splitHeadMeta(content).meta.version, changeLog);
		const file = await repo.updateFile(`${DOCUMENTS_FOLDER_NAME}/${id}.${format}`, content, sha, message);

		// remove the legacy `<Title>_<id>.<format>` file if there is one (best effort)
		const oldPath = `${DOCUMENTS_FOLDER_NAME}/${sanitizeTitle(title)}_${id}.${format}`;
		void repo.delFile(oldPath).catch((e) => {
			if (!is404(e)) log.warn('could not delete the legacy file', oldPath, e);
		});

		const url = ctx.options.contentUrl(id, title, format);
		const { meta, metaStr } = metaFromContent(id, content, url, format, docMeta.createDate, new Date(file.commit.committer.date), docMeta);
		await repo.issue.edit(meta.id, { title, body: metaStr, labels: meta.tag });
		return { meta, content: { id: meta.id, content, sha: file.content!.sha, format, isDeleted: false } };
	}

	/** Closes the issue and deletes the file (already gone elsewhere is fine). */
	async delete(id: number): Promise<void> {
		const repo = await this.ctx.repo();
		const issue = await repo.issue.edit(id, { state: 'closed' });
		const { format } = this.ctx.toMeta(issue);
		try {
			await repo.delFile(`${DOCUMENTS_FOLDER_NAME}/${id}.${format}`);
		} catch (e) {
			if (!is404(e)) throw e;
		}
	}

	/**
	 * Uploads a file (already base64) to `documents/<id>/<sub folder>/<date>-<name>` and returns the url to link to.
	 * Needs a signed-in user; a failure is thrown, nothing is retried.
	 */
	async uploadFile(docId: number, subFolder: string, fileName: string, base64: string): Promise<string> {
		const repo = await this.ctx.repo();
		const path = uploadPath(DOCUMENTS_FOLDER_NAME, docId, subFolder, fileName);
		const result = await repo.newBinaryFile(path, base64, `upload ${subFolder} for doc ${docId}`);
		const url = result.content?.download_url;
		if (!url) throw new Error('GitHub did not return the address of the uploaded file.');
		return url;
	}

	/**
	 * The text of a doc's file as of a commit (read-only; goes through the raw endpoint, which has no API limit).
	 * The raw endpoint cannot see a private repository (it answers 404), so a signed-in user is asked through the API then.
	 */
	async readVersion(id: number, format: string, ref: string, signal?: AbortSignal): Promise<string> {
		const repo = await this.ctx.repo();
		const path = `${DOCUMENTS_FOLDER_NAME}/${id}.${format}`;
		try {
			return (await repo.getContentsRaw(path, ref, signal)).content;
		} catch (e) {
			if (!is404(e) || !credentials.peek()) throw e;
			const file = (await repo.getContents(path, ref)) as { content?: string };
			if (file.content === undefined) throw e;
			return file.content;
		}
	}

	/** One commit (message, date, author), for the banner of an old version. */
	async readCommit(sha: string): Promise<Commit> {
		return (await this.ctx.repo()).getCommit(sha);
	}

	/** Commits that touched a doc's file, newest first. */
	async history(id: number, format: string): Promise<Commit[]> {
		const repo = await this.ctx.repo();
		return repo.listCommits({ path: `${DOCUMENTS_FOLDER_NAME}/${id}.${format}` });
	}
}
