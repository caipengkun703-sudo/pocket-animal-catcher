// The public build always reads the public API. The offline editor bundle retains its own entry points.
export const publicPlayer = typeof __ONLINE_PLAYER__ !== 'undefined' && __ONLINE_PLAYER__;
export function usesOnlineContent(search) {
  if (publicPlayer) return true;
  const params = new URLSearchParams(search);
  if (params.has('preview') || params.has('history') || params.get('campaign') === 'internal') return false;
  return (params.get('mode') || import.meta.env?.VITE_LEVEL_MODE || 'local') === 'online';
}
