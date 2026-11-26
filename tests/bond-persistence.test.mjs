import test from 'node:test';
import assert from 'node:assert/strict';
import {IDBFactory} from 'fake-indexeddb';
import {readFileSync} from 'node:fs';
import {createDraft,changeDraft} from '../packages/editor-model/index.js';
import {openDraftStore,createSaveCoordinator} from '../packages/draft-storage/index.js';
import {editRules} from '../editor/src/rule-edit.mjs';
test('binding and rule settings survive IndexedDB reopen',async()=>{const indexedDB=new IDBFactory();const level=JSON.parse(readFileSync(new URL('../examples/v0234-C/level.level.json',import.meta.url)));let d=createDraft({level});d=changeDraft(d,{level:editRules(d.level,{percentages:[20,50,80]})});let store=await openDraftStore({indexedDB});const saver=createSaveCoordinator(store,()=>{},60000);saver.changed(d);await saver.flush(d.id);saver.dispose();store.close();store=await openDraftStore({indexedDB});try{assert.deepEqual((await store.get(d.id)).draft,d);}finally{store.close();}});
