import {createRewardedPlatform} from '../packages/economy/rewarded-platform.mjs';

// A future platform entry point may inject a real rewarded-video adapter.
// The production Web build has no ad network and never installs the simulator.
export async function browserRewardedAds() {
  const adapter = import.meta.env.DEV
    ? (await import('./simulated-ad.mjs')).simulatedAdAdapter()
    : undefined;
  return createRewardedPlatform({adapter, online:() => navigator.onLine !== false, connectivity:window});
}
