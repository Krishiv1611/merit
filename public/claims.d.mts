export type Package = { name: string; version: string; ecosystem: "npm" | "PyPI" | "crates.io" | "Go" | "RubyGems" | null; at: [number, number]; loose?: boolean };
export type Project = { owner: string; repo: string; at: [number, number] };
export type Receipt = { text: string; level: "bad" | "note" | "unknown" };
export function claims(message: string): { packages: Package[]; projects: Project[] };
export function blanks(message: string): { text: string; at: [number, number] }[];
export function holes(records: any[]): { count: number; worst: "CRITICAL" | "HIGH" | "MODERATE" | "LOW" | null };
export function fixFor(version: string, records: any[]): string | null;
export function aboutPackage(p: Package, found: { ecosystem: string; records: any[]; fix?: { version: string; count: number } }[] | null): Receipt;
export function aboutProject(p: Project, repo: { status: number; body: any } | null, release: { status: number; body: any } | null): Receipt;
