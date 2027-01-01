export type Source = { text: string; at: [number, number]; kind: "sum" | "service" | "moved" | "agent" | "none"; says: string; money: boolean };
export function sources(message: string, known?: { facts?: any[]; rates?: any[]; literals?: number[]; now?: number }): Source[];
