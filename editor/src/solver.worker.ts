/// <reference lib="webworker" />
import { createRules } from '../../packages/core/index.js';
import { assertLevel } from '../../packages/level-format/index.js';

self.onmessage = (event: MessageEvent<{ level: unknown; budget: number }>) => {
  try {
    const level = assertLevel(event.data.level);
    const rules = createRules({
      size: level.board.width,
      levelIndex: level.rules.legacyLevelIndex,
      seed: level.generation.seed,
      bondMilestones: level.rules.bondMilestones,
    });
    const started = performance.now();
    const initial = { a: level.board.cells, q: level.queue, ss: [] };
    const result = rules.solveLevel(initial, {
      budget: event.data.budget,
      capacity: level.rules.slotCapacity,
      total: level.board.cells.filter((cell: number) => cell >= 0).length,
    });
    if (result.status === 'solved' && !result.verified) throw new Error('求解路径未通过共享规则重放，不能标记为已验证。');
    self.postMessage({ type: 'result', result, elapsedMs: Math.round(performance.now() - started) });
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
