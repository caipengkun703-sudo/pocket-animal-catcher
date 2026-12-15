// Independent wire-format expectations for the tests (not bundled).
import {K1,K2} from '../v1530/rank/harness.mjs'
export const keyList=[K1,K2,...Array.from({length:25},(_,i)=>'acr1_p'+i),...Array.from({length:12},(_,i)=>'acr1_g'+i),...Array.from({length:86},(_,i)=>'acr1_s'+(i+125))]
export const marker=n=>n>=125?'acr1_s'+n:'acr1_p'+(n%5)
