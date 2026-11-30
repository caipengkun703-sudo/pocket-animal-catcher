// Public player builds exclude private, historical and editor entry points.
export const publicPlayer = typeof __PUBLIC_PLAYER__ !== 'undefined' && __PUBLIC_PLAYER__;
export const bundledPlayer = publicPlayer && (typeof __ONLINE_PLAYER__ === 'undefined' || !__ONLINE_PLAYER__);
export function usesOnlineContent(search) {
  if(publicPlayer) return !bundledPlayer;
  const params = new URLSearchParams(search);
  if (params.has('preview') || params.has('history') || params.get('campaign') === 'internal') return false;
  return (params.get('mode') || import.meta.env?.VITE_LEVEL_MODE || 'local') === 'online';
}
