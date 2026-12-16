// docs/ARCHITECTURE.md#catalog-shape
export const PLURAL_CATEGORIES = ['zero', 'one', 'two', 'few', 'many', 'other'] as const;

export interface Plural {
	readonly zero?: string;
	readonly one?: string;
	readonly two?: string;
	readonly few?: string;
	readonly many?: string;
	readonly other: string;
}

export type Message = string | Plural;

export interface Catalog {
	readonly [key: string]: Message | Catalog;
}

export const isPlural = (node: Message | Catalog): node is Plural =>
	typeof node === 'object' && typeof node.other === 'string';

/** Every message's key, as the dotted path to it: `'common.cancel'`. */
export type Keys<C, Prefix extends string = ''> = {
	[K in keyof C & string]: C[K] extends Message ? `${Prefix}${K}` : Keys<C[K], `${Prefix}${K}.`>;
}[keyof C & string];

/** The message a key names. */
export type At<C, K extends string> = K extends `${infer Head}.${infer Rest}`
	? Head extends keyof C
		? At<C[Head], Rest>
		: never
	: K extends keyof C
		? C[K]
		: never;

/** A message's words: the string, or each of a plural's. */
export type Texts<M> = M extends Plural ? Exclude<M[keyof M], undefined> : M;

type Placeholders<S> = S extends `${string}{${infer Name}}${infer Rest}`
	? Name | Placeholders<Rest>
	: never;

/** The tags a rich message wraps words in. */
export type Tags<S> = S extends `${string}<${infer Name}>${infer Rest}`
	? Name extends `/${string}`
		? Tags<Rest>
		: Name | Tags<Rest>
	: never;

export type ParamValue = string | number;

type Params<M> = (M extends Plural ? Readonly<{ count: number }> : unknown) & {
	readonly [N in Placeholders<Texts<M>>]: N extends 'count' ? number : ParamValue;
};

/** No params argument for a message that takes none, and a required one otherwise. */
export type Args<M> = [Placeholders<Texts<M>> | (M extends Plural ? 'count' : never)] extends [
	never,
]
	? []
	: [params: Params<M>];
