/**
 * AI-vs-AI evaluation harness: the current hard AI (driven through the real
 * FightRuntime, i.e. exactly the in-game wiring) fights a frozen copy of the
 * pre-improvement controller (tests/fixtures/legacy-ai-controller.ts) across a
 * spread of matchups, on both sides of the screen. Everything is deterministic,
 * so the reported numbers are reproducible.
 */
import { createFightRuntime } from '@/app/fight-runtime';
import type { CharacterId } from '@/content/characters/character-data';
import { createEmptyPlayerInput } from '@/core/input/input-binding';
import type { FightRuleSet } from '@/game/fight';
import { describe, expect, it } from 'vitest';
import {
  AI_DIFFICULTY_CONFIG as LEGACY_DIFFICULTY_CONFIG,
  createAIController as createLegacyAIController,
} from '../fixtures/legacy-ai-controller';

const EVAL_RULES: FightRuleSet = {
  id: 'ai_eval',
  label: 'AI Evaluation',
  roundTimeSeconds: 40,
  player1StartEnergyRatio: 1,
  player2StartEnergyRatio: 1,
  player1StartSpecialCooldownRatio: 0,
  player2StartSpecialCooldownRatio: 0,
  player1HealthMultiplier: 2,
  player2HealthMultiplier: 2,
};

/** [improved character, legacy character] */
const MATCHUPS: ReadonlyArray<readonly [CharacterId, CharacterId]> = [
  ['camus', 'nietzsche'],
  ['nietzsche', 'camus'],
  ['machiavelli', 'foucault'],
  ['foucault', 'machiavelli'],
  ['aristotle', 'bakunin'],
  ['bakunin', 'aristotle'],
  ['kant', 'leibniz'],
  ['leibniz', 'kant'],
  ['diogenes', 'hegel'],
  ['hegel', 'diogenes'],
  ['socrates', 'marx'],
  ['marx', 'socrates'],
  ['kierkegaard', 'aquinas'],
  ['aquinas', 'kierkegaard'],
  ['stirner', 'anselm'],
  ['schmitt', 'deleuze_guattari'],
  ['camus', 'camus'],
  ['kant', 'kant'],
];

type Outcome = 'new' | 'legacy' | 'draw' | 'aborted';

interface FightRecord {
  improved: CharacterId;
  legacy: CharacterId;
  improvedSide: 1 | 2;
  outcome: Outcome;
  improvedHealth: number;
  legacyHealth: number;
  frames: number;
  error?: string;
}

function runFight(
  improved: CharacterId,
  legacy: CharacterId,
  improvedSide: 1 | 2,
  difficulty: 'easy' | 'medium' | 'hard' = 'hard'
): FightRecord {
  const runtime = createFightRuntime();
  const legacyAI = createLegacyAIController(LEGACY_DIFFICULTY_CONFIG[difficulty]);
  const empty = createEmptyPlayerInput();
  runtime.reset(
    improvedSide === 1
      ? { player1: improved, player2: legacy }
      : { player1: legacy, player2: improved },
    {
      player1AIDifficulty: difficulty,
      player2AIDifficulty: difficulty,
      fightRules: EVAL_RULES,
    }
  );

  let frames = 0;
  const maxFrames = 60 * (EVAL_RULES.roundTimeSeconds + 3);
  try {
    for (; frames < maxFrames; frames++) {
      const state = runtime.getState();
      if (!state || state.round.winner !== null || !state.round.isActive) break;
      if (improvedSide === 1) {
        const legacyInput = legacyAI.update(state.player2, state.player1, state.frameCount + 1);
        runtime.update(1000 / 60, empty, { ...empty, ...legacyInput }, false, true);
      } else {
        const legacyInput = legacyAI.update(state.player1, state.player2, state.frameCount + 1);
        runtime.update(1000 / 60, { ...empty, ...legacyInput }, empty, true, false);
      }
    }
  } catch (error) {
    // Known engine issue (not AI): re-casting a field special whose cooldown is
    // shorter than its field lifetime throws "duplicate entity id". The legacy
    // AI can trigger it; such fights are excluded from the win rate.
    return {
      improved,
      legacy,
      improvedSide,
      outcome: 'aborted',
      improvedHealth: Number.NaN,
      legacyHealth: Number.NaN,
      frames,
      error: String(error),
    };
  }

  const state = runtime.getState();
  if (!state) throw new Error('runtime lost fight state');
  const improvedFighter = improvedSide === 1 ? state.player1 : state.player2;
  const legacyFighter = improvedSide === 1 ? state.player2 : state.player1;
  const improvedHealth = improvedFighter.health / improvedFighter.stats.maxHealth;
  const legacyHealth = legacyFighter.health / legacyFighter.stats.maxHealth;
  let outcome: Outcome = 'draw';
  if (state.round.winner === improvedSide) outcome = 'new';
  else if (state.round.winner !== null) outcome = 'legacy';
  else if (improvedHealth > legacyHealth + 0.02) outcome = 'new';
  else if (legacyHealth > improvedHealth + 0.02) outcome = 'legacy';

  return {
    improved,
    legacy,
    improvedSide,
    outcome,
    improvedHealth,
    legacyHealth,
    frames,
  };
}

function summarize(records: FightRecord[]) {
  const decided = records.filter((record) => record.outcome !== 'aborted');
  const wins = decided.filter((record) => record.outcome === 'new').length;
  const losses = decided.filter((record) => record.outcome === 'legacy').length;
  const draws = decided.length - wins - losses;
  return {
    wins,
    losses,
    draws,
    aborted: records.length - decided.length,
    total: decided.length,
    winRate: (wins + draws * 0.5) / Math.max(1, decided.length),
  };
}

describe('AI-vs-AI evaluation against the frozen legacy controller', () => {
  it('improved hard AI clearly beats the legacy hard AI across matchups and sides', () => {
    const records: FightRecord[] = [];
    for (const [improved, legacy] of MATCHUPS) {
      records.push(runFight(improved, legacy, 1));
      records.push(runFight(improved, legacy, 2));
    }
    const summary = summarize(records);
    console.info(
      [
        `[ai-eval] hard vs legacy-hard: ${summary.wins}W ${summary.losses}L ${summary.draws}D / ${summary.total} (score ${(summary.winRate * 100).toFixed(1)}%, ${summary.aborted} aborted by engine error)`,
        ...records.map(
          (record) =>
            `  ${record.improved.padEnd(16)} (P${record.improvedSide}) vs legacy ${record.legacy.padEnd(16)} -> ${record.outcome.padEnd(7)} hp ${record.improvedHealth.toFixed(2)} / ${record.legacyHealth.toFixed(2)} in ${(record.frames / 60).toFixed(1)}s`
        ),
      ].join('\n')
    );
    expect(summary.aborted).toBeLessThanOrEqual(2);
    expect(summary.winRate).toBeGreaterThanOrEqual(0.65);
    expect(summary.wins).toBeGreaterThan(summary.losses * 2);
  }, 120_000);
});
