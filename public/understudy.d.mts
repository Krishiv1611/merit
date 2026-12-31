export type Source<I = any, V = any> = { name: string; get(input: I, signal: AbortSignal): Promise<V> };
export type Kept<V = any> = { value: V; service: string; at: string };
export type Keep = { get(key: string): Promise<Kept | null>; set(key: string, entry: Kept): Promise<void> };
export type Answer<V = any> = { value: V; by: "main" | "understudy" | "last good reply"; service: string; /** When the call that gave this value started. */ at: string; why: string[] };
export type Raw = { status?: number; body?: unknown; headers?: Record<string, string>; body_truncated?: boolean; error?: unknown };
export type Request = { route_id: string; path_params?: Record<string, string>; query?: Record<string, string>; headers?: Record<string, string>; body?: unknown };
export class Failed extends Error { constructor(why: string, waitSeconds?: number); waitSeconds?: number }
export class NobodyAnswered extends Error { constructor(why: string[]); why: string[] }
export function understudy<I = any, V = any>(options: { main: Source<I, V>; standIn?: Source<I, V>; valid?: (value: V, input: I) => boolean; keep?: Keep; timeoutMs?: number; longestWaitSeconds?: number; storeMs?: number; now?: () => number }): (input: I) => Promise<Answer<V>>;
export function readReply(raw: Raw | null | undefined): any;
export function viaProduck(options: { key?: string; url?: string; fetch?: typeof globalThis.fetch }): (request: Request, signal?: AbortSignal) => Promise<any>;
export function inMemory(): Keep;
export function inFile(path: string): Keep;
export function inRedis(options: { url: string; token: string; days?: number; name?: string; fetch?: typeof globalThis.fetch }): Keep;
