declare const __WECHAT_DEV_ADS__:boolean;
declare const __HOME_PERF__:boolean;
declare const __CLUB_AUDIO_CHECK__:boolean;

// Special builds expose local test records. Store releases omit the control and its handler.
export const playerDiagnostics=
  (typeof __WECHAT_DEV_ADS__!=='undefined' && __WECHAT_DEV_ADS__) ||
  (typeof __HOME_PERF__!=='undefined' && __HOME_PERF__) ||
  (typeof __CLUB_AUDIO_CHECK__!=='undefined' && __CLUB_AUDIO_CHECK__);
