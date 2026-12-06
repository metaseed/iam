// Little Lisp (Mary Rose Cook, with IAM's additions: named params `key: value`, `.tag` / `,tag` html shortcuts, dotted
// identifier lookup). Port of `workspaces/iam/packages/lisp.js/littlelisp.js`; behaviour is unchanged. The interpreter
// is dynamically typed by nature, so the internals use `any`.
/* eslint-disable @typescript-eslint/no-explicit-any */

type Scope = Record<string, any>;

function toHtml(tag: string, attributes?: Record<string, any>): string {
	let attr = '';
	let content: any = '';
	if (attributes) {
		content = attributes['.'] || attributes.content;
		delete attributes.content;
		delete attributes['.'];
		if (Array.isArray(content)) content = content.join('');
		for (let key of Object.keys(attributes)) {
			const value = attributes[key];
			if (key === ',') key = 'style';
			attr += ' ' + key + '="' + value + '"';
		}
	}
	return `<${tag}${attr}>${content || ''}</${tag}>`;
}

const library: Scope = {
	'+': (...args: any[]) => args.reduce((acc, v) => acc + v, 0),
	'<': (a: any, b: any) => a < b,
	first: (x: any[]) => x[0],
	rest: (x: any[]) => x.slice(1),
	print: (x: any) => {
		console.log(x);
		return x;
	},
	printArgs: (...args: any[]) => console.log(JSON.stringify(args)),
	toHtml,
	A: (attributes: Record<string, any>) => toHtml('A', attributes),
};

class Context {
	constructor(
		readonly scope: Scope,
		readonly parent?: Context,
	) {}

	get(identifier: string): any {
		const id = identifier.split('.');
		if (id[0]! in this.scope) {
			let scope: any = this.scope;
			for (const v of id) scope = scope[v];
			return scope;
		}
		return this.parent?.get(identifier);
	}

	set(identifier: string, v: any): any {
		const id = identifier.split('.');
		if (id[0]! in this.scope) {
			let scope: any = this.scope;
			for (let i = 0; i < id.length - 1; i++) scope = scope[id[i]!];
			scope[id[id.length - 1]!] = v;
			return undefined;
		}
		return this.parent?.set(identifier, v);
	}
}

const special: Record<string, (input: any[], context: Context) => any> = {
	let(input, context) {
		const letContext = (input[1] as any[]).reduce((acc: Context, x: any[]) => {
			acc.scope[x[0].value] = interpret(x[1], context);
			return acc;
		}, new Context({}, context));
		return interpret(input[2], letContext);
	},
	'='(input, context) {
		return context.set(input[1].value, interpret(input[2], context));
	},
	lambda(input, context) {
		return (...args: any[]) => {
			const lambdaScope = (input[1] as any[]).reduce((acc: Scope, x: any, i: number) => {
				acc[x.value] = args[i];
				return acc;
			}, {});
			return interpret(input[2], new Context(lambdaScope, context));
		};
	},
	if(input, context) {
		return interpret(input[1], context) ? interpret(input[2], context) : interpret(input[3], context);
	},
	loop(input, context) {
		while (interpret(input[1], context)) interpret(input[2], context);
	},
};

function interpretValue(item: any, context: Context): any {
	if (item.type === 'identifier') return context.get(item.value);
	if (item.type === 'number' || item.type === 'string') return item.value;
	return undefined;
}

function interpretInput(input: any[], context: Context): any[] {
	let namedParams: Scope = {};
	const list: any[] = [];
	for (const x of input) {
		const v = interpret(x, context);
		if (v && v.isNamedParam) namedParams = { ...namedParams, [v.name]: v.value };
		else list.push(v);
	}
	if (Object.keys(namedParams).length) list.push(namedParams);
	return list;
}

function interpretList(input: any[], context: Context): any {
	if (!input.length) return input;
	if (input[0].value in special) return special[input[0].value]!(input, context);
	const list = interpretInput(input, context);
	return list[0] instanceof Function ? list[0].apply(undefined, list.slice(1)) : list;
}

function interpret(input: any, context?: Context): any {
	if (context === undefined) {
		// Unknown names fall through to the global object, as in the old viewer.
		context = new Context(library, new Context(special, new Context(globalThis as Scope)));
	}
	if (input instanceof Array) return interpretList(input, context);
	if (input && input.type === 'namedParam') return { isNamedParam: true, name: input.name, value: interpret(input.param, context) };
	return interpretValue(input, context);
}

function parseValue(input: string): any {
	if (!isNaN(parseFloat(input))) return { type: 'number', value: parseFloat(input) };
	if (input[0] === "'" && input.slice(-1) === "'") return { type: 'string', value: input.slice(1, -1) };
	return { type: 'identifier', value: input };
}

function findFirstColon(str: string): number | undefined {
	let quote: number | undefined;
	for (let i = 0; i < str.length; i++) {
		if (str[i] === ':') {
			if (quote === undefined) return i;
		} else if (str[i] === "'") {
			quote = quote === undefined ? i : undefined;
		}
	}
	return undefined;
}

function categorize(input: string): any {
	const i = findFirstColon(input);
	if (i) {
		const value = input.slice(i + 1);
		return { type: 'namedParam', name: input.slice(0, i), param: value === '' ? undefined : parseValue(value) };
	}
	return parseValue(input);
}

function parenthesize(input: string[], list: any[] = []): any {
	const token = input.shift();
	if (token === undefined) return list.pop();
	if (token === '(') {
		const last = list[list.length - 1];
		const array = parenthesize(input, []);
		if (last && last.type === 'namedParam' && last.param === undefined) last.param = array;
		else list.push(array);
		return parenthesize(input, list);
	}
	if (token === ')') return list;
	const ct = categorize(token);
	// function name shortcuts: `.x` is `(toHtml 'i-x')`, `,x` is `(toHtml 'x')`
	if (!list.length && ct.type === 'identifier') {
		if (ct.value[0] === '.') {
			list.push({ type: 'identifier', value: 'toHtml' }, { type: 'string', value: 'i-' + ct.value.slice(1) });
			return parenthesize(input, list);
		}
		if (ct.value[0] === ',') {
			list.push({ type: 'identifier', value: 'toHtml' }, { type: 'string', value: ct.value.slice(1) });
			return parenthesize(input, list);
		}
	}
	return parenthesize(input, list.concat(ct));
}

export function tokenize(input: string): string[] {
	return input
		.replace(/\s*:\s*/g, ':') // remove spaces around :
		.split("'")
		.map((x, i) => (i % 2 === 0 ? x.replace(/\(/g, ' ( ').replace(/\)/g, ' ) ') : x.replace(/ /g, '!whitespace!')))
		.join("'")
		.trim()
		.split(/\s+/)
		.map((x) => x.replace(/!whitespace!/g, ' '));
}

export const parse = (input: string): any => parenthesize(tokenize(input));
export const execute = (input: string): any => interpret(parse(input));
