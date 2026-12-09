// Doc page: the pencils show when signed in, and a click opens the editor at that line.
import { effect } from '@std-ui/core';
import { isSignedIn } from '../../../github/auth.ts';
import { docHref } from '../../../lib/doc-link.ts';
import type { AttachContext, Cleanup } from '../feature.ts';

export function attachEditIt({ host, doc, navigate }: AttachContext): Cleanup {
	const stop = effect(() => void host.classList.toggle('editable', isSignedIn())) as () => void;
	const onClick = (event: Event) => {
		const link = (event.target as Element).closest<HTMLElement>('a.edit-it');
		if (!link || !host.contains(link) || !isSignedIn() || doc.id === undefined) return;
		event.preventDefault();
		navigate(docHref('edit', doc.id, doc.format ?? 'md', doc.src, Number(link.dataset.line)));
	};
	host.addEventListener('click', onClick);
	return () => {
		stop();
		host.removeEventListener('click', onClick);
		host.classList.remove('editable');
	};
}