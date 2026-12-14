// Placeholders for the first load of a page or list. For a refresh of content already on screen keep the content and
// use a small spinner instead; replacing it with a skeleton is jarring.
import { t } from '@std-ui/core';
import './skeleton.css';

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
