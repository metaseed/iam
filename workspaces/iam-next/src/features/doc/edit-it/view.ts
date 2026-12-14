// Doc page: the pencils show when signed in, and a click opens the editor at that line.
import { effect } from '@std-ui/core';
import { signedIn } from '../../../github/auth.ts';
import { docHref } from '../../../lib/doc-link.ts';
import type { AttachContext, Cleanup } from '../feature.ts';

export function attachEditIt({ host, doc, navigate }: AttachContext): Cleanup {
	const stop = effect(() => void host.classList.toggle('editable', signedIn.get())) as () => void;
	const onClick = (event: Event) => {
		const link = (event.target as Element).closest<HTMLElement>('a.edit-it');
		if (!link || !host.contains(link) || !signedIn.get() || doc.session?.key.id === undefined) return;
		event.preventDefault();
		const { id, format, src } = doc.session.key;
		navigate(docHref('edit', id!, format, src, Number(link.dataset.line)));
	};
	host.addEventListener('click', onClick);
	return () => {
		stop();
		host.removeEventListener('click', onClick);
		host.classList.remove('editable');
	};
}