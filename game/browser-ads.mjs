import {createRewardedPlatform} from '../packages/economy/rewarded-platform.mjs';

// A future platform entry point may inject a real rewarded-video adapter.
// The standalone player loads the simulator only in the isolated test profile.
export async function browserRewardedAds(internalTest=false) {
  const adapter = (import.meta.env.DEV||internalTest)
    ? (await import('./simulated-ad.mjs')).simulatedAdAdapter()
    : undefined;
  return createRewardedPlatform({adapter, online:() => navigator.onLine !== false, connectivity:window});
}
