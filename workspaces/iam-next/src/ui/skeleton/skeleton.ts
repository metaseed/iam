// Placeholders for the first load of a page or list. For a refresh of content already on screen keep the content and
// use a small spinner instead; replacing it with a skeleton is jarring.
import { css, t } from '@std-ui/core';

/** Styles for the placeholders below: list this in the static styles of a component that shows one. */
export const skeletonStyles = css`
	.skeleton {
		display: block;
		position: relative;
		overflow: hidden;
		height: 1em;
		margin-block: 0.6em;
		border-radius: var(--ui-radius-s, 4px);
		background: color-mix(in srgb, var(--ui-on-surface) 7%, transparent);
	}
	.skeleton::after,
	.skeleton-bar::after {
		content: '';
		position: absolute;
		inset: 0;
		transform: translateX(-100%);
		background: linear-gradient(100deg, transparent 20%, color-mix(in srgb, var(--ui-on-surface) 9%, transparent) 50%, transparent 80%);
		animation: iam-shimmer 1.5s ease-in-out infinite;
	}
	.skeleton.title { height: 1.8em; width: 60%; }
	.skeleton.short { width: 40%; }
	.skeleton.block { height: 5.5rem; margin: 0; border-radius: var(--ui-radius-m, 8px); }
	.skeleton-result { padding: var(--ui-space-3, 0.75rem) 0; }
	.skeleton-result .skeleton.title { width: 50%; }
	/* thin bar for "more is coming" while results are already on screen */
	.skeleton-bar {
		position: relative;
		overflow: hidden;
		height: 3px;
		margin-block: var(--ui-space-2, 0.5rem);
		border-radius: 2px;
		background: color-mix(in srgb, var(--ui-primary) 18%, transparent);
	}
	.skeleton-bar::after {
		background: linear-gradient(90deg, transparent 10%, var(--ui-primary) 50%, transparent 90%);
	}
	@keyframes iam-shimmer { to { transform: translateX(100%); } }
	@media (prefers-reduced-motion: reduce) { :is(.skeleton, .skeleton-bar)::after { animation: none; transform: none; opacity: 0.6; } }
`;

/** A page-shaped placeholder: a title and a few text lines. */
export const pageSkeleton = () => t`
	<div role="status" aria-busy="true" aria-label="Loading">
		<span class="skeleton title"></span>
		<span class="skeleton"></span>
		<span class="skeleton"></span>
		<span class="skeleton short"></span>
	</div>`;

/** Placeholder blocks for the home card grid; the grid itself is the caller's. */
export const cardsSkeleton = (count = 6) => t`${Array.from({ length: count }, () => t`<span class="skeleton block" aria-hidden="true"></span>`)}`;

/** Placeholder search results (a title, an info line and a text fragment each), shown while a search runs. */
export const resultsSkeleton = (count = 3) => t`<div role="status" aria-busy="true" aria-label="Searching">${Array.from({ length: count }, () => t`<div class="skeleton-result"><span class="skeleton title"></span><span class="skeleton short"></span><span class="skeleton"></span></div>`)}</div>`;

/** A thin scanning bar: more results are coming while some are already shown. */
export const progressBar = (label: string) => t`<div class="skeleton-bar" role="progressbar" aria-label=${label}></div>`;
