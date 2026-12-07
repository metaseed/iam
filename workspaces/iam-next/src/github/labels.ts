// The repository's labels, which the app uses as doc tags (name, 6 hex digit color, description).
import type { Http, RequestOptions } from '../lib/http.ts';
import type { Label } from './issues.ts';

type Opts = Pick<RequestOptions, 'signal' | 'timeout' | 'retry'>;

export interface LabelData {
	name: string;
	color?: string;
	description?: string;
}

const PAGE_SIZE = 100;

export class LabelsApi {
	constructor(
		private readonly http: Http,
		private readonly fullName: string,
	) {}

	private get base() {
		return `/repos/${this.fullName}/labels`;
	}

	// https://docs.github.com/en/rest/issues/labels#list-labels-for-a-repository (all pages)
	async list(o: Opts = {}): Promise<Label[]> {
		const all: Label[] = [];
		for (let page = 1; ; page++) {
			const labels = await this.http.get<Label[]>(this.base, { ...o, params: { per_page: PAGE_SIZE, page } });
			all.push(...labels);
			if (labels.length < PAGE_SIZE) return all;
		}
	}

	// https://docs.github.com/en/rest/issues/labels#get-a-label
	get(name: string, o: Opts = {}): Promise<Label> {
		return this.http.get(`${this.base}/${encodeURIComponent(name)}`, o);
	}

	// https://docs.github.com/en/rest/issues/labels#create-a-label (writes are not retried)
	create(data: LabelData, o: Opts = {}): Promise<Label> {
		return this.http.post(this.base, data, { retry: false, ...o });
	}

	// https://docs.github.com/en/rest/issues/labels#update-a-label: `newName` renames, the label keeps its docs
	edit(name: string, data: Partial<LabelData> & { newName?: string }, o: Opts = {}): Promise<Label> {
		const { newName, ...rest } = data;
		return this.http.patch(`${this.base}/${encodeURIComponent(name)}`, { ...rest, ...(newName ? { new_name: newName } : {}) }, { retry: false, ...o });
	}

	// https://docs.github.com/en/rest/issues/labels#delete-a-label: also removes it from every issue that has it
	delete(name: string, o: Opts = {}): Promise<void> {
		return this.http.delete(`${this.base}/${encodeURIComponent(name)}`, { retry: false, ...o });
	}
}
