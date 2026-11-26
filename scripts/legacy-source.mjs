import { readFileSync } from 'node:fs';
import vm from 'node:vm';
export const backupURL = new URL('../backup/animal-catcher-v0229-levels-15-30.html', import.meta.url);
export const html = readFileSync(backupURL, 'utf8');
export const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
export function createLegacyContext() {
  // Only the data, artwork and pure legacy functions execute. No DOM, audio or storage.
  const data = script.slice(script.indexOf('const levels='), script.indexOf('function exposed('));
  const rules = script.slice(script.indexOf('function exposed('), script.indexOf('// New ties activate'));
  const gen = script.slice(script.indexOf('function rng('), script.indexOf('let seed=20261124'));
  const emoji = script.match(/const animalEmoji=.*?;/)[0];
  const context = vm.createContext({});
  vm.runInContext(data + rules + gen + emoji, context);
  return { context, run: code => vm.runInContext(code, context) };
}
