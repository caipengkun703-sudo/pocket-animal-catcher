import {assertPlayer, emptyPlayer} from '../operations/model.mjs';
import {assertEconomy} from '../economy/model.mjs';

export const SAVE_FORMAT = 'animal-catcher-local-player';
export const VERSION = 2;
export const PREF_KEYS = Object.freeze({
  music: 'animal-catcher-operations:captureHomeMusic',
  sound: 'animal-catcher-operations:captureSound',
  vibration: 'animal-catcher-operations:captureVibration',
  tutorial: 'animal-catcher-tutorial-v1:official',
});
export const SAVE_EPOCH = 'player-save:generation';
export const AUTO_RECOVERY = 'player-save:previous-checkpoint';

function ensure(condition, message) { if (!condition) throw Error(message); }
export const SAVE_METADATA = 'player-save:metadata';
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
export function validateRecords({player, economy, invalidEconomy, issue}) {
  ensure(!issue,issue);
  ensure(!invalidEconomy,'运营记录为空，原数据已保留');
  ensure(record(player) && record(player.completed) && record(player.unlocked), '通关及收藏记录损坏');
  assertPlayer(player);
  for (const win of Object.values(player.completed))
    ensure(Object.hasOwn(player.unlocked,win.animalId),'通关记录缺少对应的动物收藏');
  // V1 could retain a collection after its original level disappeared. Preserve that entitlement.
  if (economy !== null) assertEconomy(economy);
}
export function recordIssue({meta,player,economy}) {
  if(meta!==undefined){
    if(meta?.version!==VERSION||typeof meta.hasPlayer!=='boolean'||typeof meta.hasEconomy!=='boolean')return '本机存档总版本不支持或元数据损坏';
    if((meta.hasPlayer&&player===undefined)||(meta.hasEconomy&&economy===undefined))return '本机存档记录缺失，原数据已保留';
  }
  if(economy===null)return '运营记录为空，原数据已保留';
  if(player===null)return '通关及收藏记录损坏';
  return null;
}
export function validatePreferences(value) {
  ensure(record(value), '缺少音乐、音效、震动或教学记录');
  for (const key of ['music','sound','vibration']) ensure([null,'on','off'].includes(value[key]), '设置值无效：' + key);
  if (value.tutorial === null) return;
  ensure(typeof value.tutorial === 'string', '教学记录无效');
  let t;
  try { t = JSON.parse(value.tutorial); } catch { throw Error('教学记录损坏'); }
  ensure(record(t) && Array.isArray(t.completed) && t.completed.every(id => /^T0[1-5]$/.test(id)) &&
    new Set(t.completed).size === t.completed.length && typeof t.skipped === 'boolean', '教学记录无效');
}
export async function checksum(value) {
  // Hash the JSON payload as encoded in the envelope, excluding insignificant whitespace.
  const data = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest('SHA-256',data);
  return Array.from(new Uint8Array(digest), octet => octet.toString(16).padStart(2,'0')).join('');
}
export async function backupOf(raw) {
  const data = {player:raw.player, economy:raw.economy, preferences:raw.preferences};
  validateRecords(raw);
  validatePreferences(data.preferences);
  return {format:SAVE_FORMAT,version:VERSION,data,sha256:await checksum(data)};
}
export async function migrateBackup(file, current) {
  ensure(record(file), '请选择口袋动物捕捉存档 JSON');
  if (file.format === SAVE_FORMAT) {
    ensure(file.version === VERSION, '不支持此备份版本，原存档已保留');
    ensure(record(file.data) && typeof file.sha256 === 'string' &&
      await checksum(file.data) === file.sha256, '备份 SHA-256 校验失败');
    validateRecords(file.data); validatePreferences(file.data.preferences);
    return {data:file.data, migration:null};
  }
  if (file.format === 'animal-catcher-economy-backup' && file.version === 1) {
    ensure(file.state, '旧版备份缺少运营数据');
    const data = {player:file.player, economy:file.state, preferences:current.preferences};
    validateRecords(data); validatePreferences(data.preferences);
    return {data,migration:'旧运营备份，沿用本机教学及设置'};
  }
  if (file.format === 'animal-catcher-player-v2') {
    validateRecords({player:file,economy:null});
    // This previous export was collection-only, so merge it without replacing inventory or sessions.
    validateRecords(current);
    const player={...emptyPlayer(),completed:{...file.completed,...current.player.completed},
      unlocked:{...file.unlocked,...current.player.unlocked}};
    validatePreferences(current.preferences);
    return {data:{player,economy:current.economy,preferences:current.preferences},migration:'旧收藏备份，合并现有收藏'};
  }
  throw Error('非正式玩家备份或版本不支持；历史关卡、测试与玩家进度分开保存');
}

/** Adapter contract: initialize(), read(), checkpoint(), diagnostic(), replace(snapshot, expected), finishPending(), close(). */
export function createPlayerSave(adapter) {
  return {
    async start() {
      await adapter.finishPending();
      await adapter.initialize();
    },
    async export() { return backupOf(await adapter.read()); },
    diagnostic: () => adapter.diagnostic(),
    async prepare(file) {
      const before=await adapter.read();
      const {data,migration}=await migrateBackup(file,before);
      return {data,migration,before};
    },
    async prepareRecovery(kind) {
      const data=await adapter.checkpoint(kind);
      ensure(data,'尚无可恢复的本地备份');
      validateRecords(data); validatePreferences(data.preferences);
      return {data,before:await adapter.read()};
    },
    async restore(prepared) {
      validateRecords(prepared.data); validatePreferences(prepared.data.preferences);
      await adapter.replace(prepared.data,prepared.before);
      await adapter.finishPending();
    },
    close: () => adapter.close(),
  };
}
