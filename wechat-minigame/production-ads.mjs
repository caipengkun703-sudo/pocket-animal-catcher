import {readFile} from 'node:fs/promises';
import {parseAdUnits} from './ad-config.mjs';

const config = new URL('./ad-units.production.json', import.meta.url);
const scenes = ['revive', 'energy', 'undo', 'extra', 'grab', 'net'];

export async function productionAdUnits() {
  const units = parseAdUnits(await readFile(config, 'utf8'));
  for (const scene of scenes) {
    if (!/^adunit-[a-f0-9]{16}$/.test(units[scene] ?? '')) {
      throw new Error('正式构建缺少有效的微信广告位配置：' + scene);
    }
  }
  return units;
}
