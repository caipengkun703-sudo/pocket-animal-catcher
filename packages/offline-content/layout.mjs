// All paths are relative to the player shell. Hashes and release IDs are validated before use.
export const pointerPath = 'content/current.json';
export const manifestPath = releaseId => 'content/releases/' + releaseId + '/manifest.json';
export const levelPath = sha256 => 'content/levels/' + sha256 + '.json';
export const assetPath = (sha256, mime = 'image/png') => 'content/assets/' + sha256 + (mime === 'image/webp' ? '.webp' : '.png');
