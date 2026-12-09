import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '../../../../markdown/render.ts';
import { execute } from '../../../../lib/littlelisp.ts';

const html = (s: string) => renderMarkdown(s).html;

describe('littlelisp', () => {
	it('evaluates basics', () => {
		expect(execute('(+ 1 2 3)')).toBe(6);
		expect(execute('(first (1 2 3))')).toBe(1);
		expect(execute("((lambda (x) (rest x)) (1 2 3))")).toEqual([2, 3]);
		expect(execute('(if (< 1 2) 10 20)')).toBe(10);
		expect(execute('(let ((a 2) (b 3)) (+ a b))')).toBe(5);
	});
	it('builds html with named params and the . and , shortcuts', () => {
		expect(execute("(,b .: 'hi')")).toBe('<b>hi</b>');
		expect(execute("(.x a: 1 .: 'in')")).toBe('<i-x a="1">in</i-x>');
	});
});

describe('lisp plugin', () => {
	it('puts the result of *( )* in the paragraph', () => {
		expect(html('sum *(+ 1 2)* done')).toContain('sum 3 done');
	});
	it('renders html results unescaped', () => {
		expect(html("*(,b .: 'x')*")).toContain('<b>x</b>');
	});
	it('shows an error instead of throwing', () => {
		const out = html('*(first nothing)*');
		expect(out).toContain('lisp-error');
	});
	it('leaves unbalanced and ordinary emphasis alone', () => {
		expect(html('*(1 2*')).toContain('<em>(1 2</em>');
		expect(html('*em*')).toContain('<em>em</em>');
	});
});
