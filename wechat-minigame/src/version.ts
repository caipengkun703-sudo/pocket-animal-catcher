declare const __STAGE51_LOCAL__:boolean;
declare const __FIRST_LAUNCH_R2__:boolean;
declare const __CHICK_RC__:boolean;
export const WECHAT_GAME_VERSION = typeof __CHICK_RC__!=='undefined'&&__CHICK_RC__?'1.2.1':
  (typeof __FIRST_LAUNCH_R2__!=='undefined'&&__FIRST_LAUNCH_R2__) || typeof __STAGE51_LOCAL__!=='undefined'&&__STAGE51_LOCAL__?'1.2.0':'1.1.0';
