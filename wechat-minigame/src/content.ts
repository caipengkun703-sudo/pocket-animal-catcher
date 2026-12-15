import type { PolicyLevel as Level } from '../../packages/visible-bonds/index.mjs';
import {openStage,type PackedStage} from '../packed-level.mjs';
import catalog from '../generated/runtime-campaign.json';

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
  sortOrder?: number;
  categoryOrder?: number;
  V2?: number;
  label?: string;
  collection: string;
  silhouette: string;
  level: Level;
}

// The build validates every level against the formal protocol and verifies its proof.
export const stages:Stage[] = (catalog as PackedStage[]).map(openStage);
