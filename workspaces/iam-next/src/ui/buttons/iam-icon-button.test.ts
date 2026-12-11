import { describe, expect, it } from 'vitest';
import './iam-icon-button.ts';
import type { IamIconButton } from './iam-icon-button.ts';

function mount(html: string): IamIconButton {
	const host = document.createElement('div');
	host.innerHTML = html;
	document.body.append(host);
	return host.firstElementChild as IamIconButton;
}

describe('iam-icon-button', () => {
	it('adds the icon class, the svg and the label to the child', async () => {
		const el = mount('<iam-icon-button icon="eye" label="View"><a href="/x"></a></iam-icon-button>');
		await el.updateComplete;
		const a = el.querySelector('a')!;
		expect(a.classList.contains('icon')).toBe(true);
		expect(a.querySelector('svg')).not.toBeNull();
		expect(a.getAttribute('aria-label')).toBe('View');
		expect(a.getAttribute('title')).toBe('View');
		expect(a.getAttribute('href')).toBe('/x');
	});

	it('follows changes of icon and label', async () => {
		const el = mount('<iam-icon-button icon="eye" label="View"><button></button></iam-icon-button>');
		await el.updateComplete;
		const before = el.querySelector('button')!.innerHTML;
		el.setAttribute('icon', 'save');
		el.setAttribute('label', 'Save');
		await el.updateComplete;
		const button = el.querySelector('button')!;
		expect(button.innerHTML).not.toBe(before);
		expect(button.getAttribute('aria-label')).toBe('Save');
	});

	it('leaves the label alone when none is given', async () => {
		const el = mount('<iam-icon-button icon="eye"><a aria-label="Mine"></a></iam-icon-button>');
		await el.updateComplete;
		expect(el.querySelector('a')!.getAttribute('aria-label')).toBe('Mine');
	});
});
