import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const fingerprints = {
  'animal-zoo-001': 'ff5bdb8b13de6a3d2c384e65a4adb2a60b70a3e1ed26dd4e47b3692783456285',
  'animal-zoo-011': 'ec01664f017fde7d895744f87b4bbe92a7bc29972dc9205b406f68f81d019f68',
  'animal-zoo-021': '6f553e6fd1d4b40e6225320facf05b736ef190a22f4d131eac601174a5c958af',
  'animal-zoo-023': 'f9cabb40e89922df653c658a150a5027072f18e9fb97a1004ab492f846dd44bc',
  'animal-zoo-025': '345ccb0112aaf2d3d0541a54349db44454bf969c4a9cc1f9b00f0787299168a2',
};

export function readOriginalSample(id) {
  assert(Object.hasOwn(fingerprints, id), 'Unknown sample');
  const entry = JSON.parse(readFileSync('campaign/v0300/stage1/levels/' + id + '.json', 'utf8'));
  assert.equal(entry.proof.fingerprint, fingerprints[id], 'Expected the Stage1 snapshot from 6766243');
  return entry;
}
