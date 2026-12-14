// The repository's labels (the tags).
import type { Label } from '../../github/issues.ts';
import type { LabelData } from '../../github/labels.ts';
import type { GithubContext } from './context.ts';

export class GithubLabels {
	constructor(private readonly ctx: GithubContext) {}

	/** All labels of the repository (the tags), also handed to `onLabels` so the tag store learns them. */
	async listLabels(): Promise<Label[]> {
		const { ctx } = this;
		// the index manifest carries the labels, no API call
		const fromIndex = async () => {
			const labels = await ctx.index.labels();
			if (labels) ctx.options.onLabels?.(labels);
			return labels;
		};
		return ctx.withFallbacks({
			signedOut: [fromIndex],
			api: async () => {
				const labels = await (await ctx.repo()).label.list();
				ctx.options.onLabels?.(labels);
				return labels;
			},
			rateLimited: [fromIndex],
		});
	}

	async createLabel(data: LabelData): Promise<Label> {
		const label = await (await this.ctx.repo()).label.create(data);
		this.ctx.options.onLabels?.([label]);
		return label;
	}

	/** Renames and/or recolors a label; GitHub keeps it on the docs that have it. */
	async editLabel(name: string, data: Partial<LabelData> & { newName?: string }): Promise<Label> {
		const label = await (await this.ctx.repo()).label.edit(name, data);
		this.ctx.options.onLabels?.([label]);
		return label;
	}

	/** Deletes the label, which also removes it from every doc that has it. */
	async deleteLabel(name: string): Promise<void> {
		await (await this.ctx.repo()).label.delete(name);
	}
}
