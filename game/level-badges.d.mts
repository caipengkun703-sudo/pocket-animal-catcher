export type LevelBadge=Readonly<{rank:number;label:string;ink:string;fill:string;edge:string}>
export function badgeForScore(score:number):LevelBadge|null
export function difficultyBadge(levelId:string,variant?:'original'|'current'|'proposal'):LevelBadge|null
export function badgeForEntry(entry:{levelId:string;fingerprint?:string;sha256?:string;proof?:{fingerprint:string}|null}):LevelBadge|null
