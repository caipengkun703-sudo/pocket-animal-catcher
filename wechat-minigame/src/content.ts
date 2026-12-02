import type { PolicyLevel as Level } from '../../packages/visible-bonds/index.mjs';
import catalog from '../generated/campaign.json';

/** Local, version-pinned player content. Gallery paths are relative to game.js. */
export interface Stage {
  levelId: string;
  version: number;
  fingerprint: string;
  animalId: string;
  name: string;
  category: string;
  categoryId: string;
  caption: string;
  displayNumber: number;
  collection: string;
  silhouette: string;
  level: Level;
}

// The build validates every level against the formal protocol and verifies its proof.
export const stages = catalog as Stage[];
