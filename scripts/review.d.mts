export type Kind = 'match' | 'hide' | 'bluff' | 'charades' | 'deep';
export interface Draft { kind: Kind; id: string; status: string; text: string }
export const KINDS: Kind[];
export function waiting(dir: string, kinds?: Kind[]): Draft[];
export function decide(dir: string, kind: Kind, id: string, yes: boolean, day: string): void;
