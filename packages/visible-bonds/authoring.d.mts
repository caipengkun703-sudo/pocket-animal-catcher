import type {PolicyLevel} from './index.mjs';
export function adoptVisibleBonds(level:PolicyLevel):PolicyLevel;
export function assertPresetQueue(queue:PolicyLevel['queue'],policy?:PolicyLevel['rules']['bondPolicy']):void;
export function hasBondRules(level:PolicyLevel):boolean;
export function assertPublicationBonds(level:PolicyLevel):void;
