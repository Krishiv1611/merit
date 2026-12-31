export const SERVICES: Record<string, any>;
export const READS: string[];
export const FAULTS: Record<string, string>;
export function wrap(code: string, options?: any): string | null;
export function between(state: any, options?: { upstream?: string; port?: number; onNotes?: (notes: any) => void }): Promise<{ url: string; close(): void }>;
export function alike(a: string, b: string): boolean;
export function judge(ended: any, healthy: any, options: { expect?: string; kind?: string }): ["right" | "wrong" | "unknown", string];
export function tryOn(command: string[], options?: any): Promise<0 | 1 | 2>;
