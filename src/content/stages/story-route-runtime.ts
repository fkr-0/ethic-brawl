import type { CharacterId } from '@/content/characters/character-data';
import type { ItemId } from '@/content/items/item-data';
import type { AIDifficulty } from '@/game/ai/ai-controller';
import type { FightRuleSet } from '@/game/fight/fight-controller';
import { STAGE_ONE_ENCOUNTERS, type StageOneEncounter } from './stage-one-vertical-slice';
import {
  STORY_STAGE_ORDER,
  STORY_STAGES,
  type EnemyArchetypeId,
  type StoryStageDefinition,
  type StoryStageId,
} from './story-stage-data';
import type { StoryEncounterNarrative } from './story-stage-depth';

export interface StoryRouteCombatMode {
  id: string;
  label: string;
  description: string;
  ruleSummary: string;
  fightRules: FightRuleSet;
}

export interface StoryRouteEncounter {
  index: number;
  wave: number;
  enemyCharacterId: CharacterId;
  enemyArchetypes: readonly EnemyArchetypeId[];
  note: string;
  title: string;
  aiDifficulty: AIDifficulty;
  mode: StoryRouteCombatMode;
  narrative: StoryEncounterNarrative | null;
}

function mode(
  id: string,
  label: string,
  description: string,
  roundTimeSeconds: number,
  playerStartEnergy: number,
  enemyStartEnergy: number,
  enemyHealthMultiplier: number
): StoryRouteCombatMode {
  return {
    id,
    label,
    description,
    ruleSummary: `${roundTimeSeconds} seconds · conviction ${Math.round(playerStartEnergy * 100)}% · opposition ${Math.round(enemyStartEnergy * 100)}%`,
    fightRules: {
      id,
      label,
      roundTimeSeconds,
      player1StartEnergyRatio: playerStartEnergy,
      player2StartEnergyRatio: enemyStartEnergy,
      player1StartSpecialCooldownRatio: 0,
      player2StartSpecialCooldownRatio: 0,
      player1HealthMultiplier: 1,
      player2HealthMultiplier: enemyHealthMultiplier,
    },
  };
}

const ROUTE_MODES: Readonly<
  Record<Exclude<StoryStageId, 'babylon'>, readonly StoryRouteCombatMode[]>
> = {
  babylon_postapocalypse: [
    mode(
      'ruin_scarcity',
      'Ruin Scarcity',
      'Dust and ration alarms turn every opening into a question about who carries risk.',
      88,
      0.9,
      0.78,
      1
    ),
    mode(
      'mutual_aid_breakout',
      'Mutual Aid Breakout',
      'The bunker punishes coordination while the crowd tests whether solidarity can survive pressure.',
      78,
      0.82,
      0.9,
      1.08
    ),
    mode(
      'storm_limit',
      'Storm Limit',
      'The final ruin duel removes excuses: the storm is indifferent, the selection system is not.',
      68,
      0.76,
      1,
      1.16
    ),
  ],
  sprawl: [
    mode(
      'market_ownness',
      'Market Ownness',
      'Ad systems and scrappers compete to turn every identity into a purchasable lane.',
      82,
      0.92,
      0.88,
      1
    ),
    mode(
      'alienation_shift',
      'Alienation Shift',
      'Courier labor, crowd pressure, and commodity spectacle compress the street.',
      72,
      0.86,
      0.96,
      1.08
    ),
    mode(
      'panopticon_rain',
      'Panopticon Rain',
      'Surveillance pressure peaks while the crowd decides whether resistance is collective or merely performative.',
      64,
      0.8,
      1,
      1.14
    ),
  ],
  arcology_entrance: [
    mode(
      'universal_exception',
      'Universal Exception',
      'The checkpoint claims one universal rule while its VIP lane glows beside it.',
      80,
      0.88,
      0.9,
      1.04
    ),
    mode(
      'state_of_exception',
      'State of Exception',
      'Lockdown policy shortens the clock and gives the sovereign argument the first move.',
      70,
      0.82,
      1,
      1.12
    ),
    mode(
      'elevator_virtue',
      'Elevator Virtù',
      'Political calculation meets a crowd that remembers every shortcut taken through the lobby.',
      60,
      0.78,
      1,
      1.2
    ),
  ],
  arcology_labs: [
    mode(
      'sufficient_reason',
      'Sufficient Reason',
      'A published causal sequence makes the machine predictable without making its designers innocent.',
      76,
      0.86,
      0.94,
      1.06
    ),
    mode(
      'anxiety_protocol',
      'Anxiety Protocol',
      'Prediction narrows the arena while subjective commitment refuses to become a checkbox.',
      66,
      0.82,
      1,
      1.14
    ),
    mode(
      'rhizome_escape',
      'Rhizome Escape',
      'Containment loses its center as every route becomes a connection the lab did not authorize.',
      58,
      0.78,
      1,
      1.22
    ),
  ],
  arcology_penthouse: [
    mode(
      'means_and_ends',
      'Means & Ends',
      'The skyline rewards tactical success while the city below audits its cost.',
      72,
      0.84,
      1,
      1.1
    ),
    mode(
      'ownership_verdict',
      'Ownership Verdict',
      'Private luxury becomes a material argument with no decorative exit.',
      60,
      0.78,
      1,
      1.2
    ),
    mode(
      'sovereign_finale',
      'Sovereign Finale',
      'The last microphone claims finality; the city mesh answers with distributed disagreement.',
      52,
      0.72,
      1,
      1.3
    ),
  ],
};

function asStoryRouteEncounter(encounter: StageOneEncounter): StoryRouteEncounter {
  const narrative =
    STORY_STAGES.babylon.depth.encounters.find((entry) => entry.wave === encounter.wave) ?? null;
  return {
    ...encounter,
    enemyArchetypes: encounter.enemyArchetypes as readonly EnemyArchetypeId[],
    narrative,
  };
}

function buildRouteEncounters(stage: StoryStageDefinition): readonly StoryRouteEncounter[] {
  if (stage.id === 'babylon') return STAGE_ONE_ENCOUNTERS.map(asStoryRouteEncounter);

  const modes = ROUTE_MODES[stage.id];
  return stage.waves.map((wave, index) => {
    const narrative = stage.depth.encounters.find((entry) => entry.wave === wave.wave) ?? null;
    const fallbackOpponent: CharacterId = 'machiavelli';
    const opponent = narrative?.opponent ?? fallbackOpponent;
    const combatMode = modes[index] ?? modes.at(-1);
    if (!combatMode) throw new Error(`Story route ${stage.id} requires at least one combat mode`);
    return {
      index,
      wave: wave.wave,
      enemyCharacterId: opponent,
      enemyArchetypes: wave.enemies,
      note: wave.note,
      title: narrative?.conflict ?? `${stage.name} Wave ${wave.wave}`,
      aiDifficulty: (['medium', 'hard', 'hard'] as const)[index] ?? 'hard',
      mode: combatMode,
      narrative,
    };
  });
}

export const STORY_ROUTE_ENCOUNTERS: Readonly<
  Record<StoryStageId, readonly StoryRouteEncounter[]>
> = Object.freeze(
  Object.fromEntries(
    STORY_STAGE_ORDER.map((stageId) => [stageId, buildRouteEncounters(STORY_STAGES[stageId])])
  ) as Record<StoryStageId, readonly StoryRouteEncounter[]>
);

export function getStoryRouteEncounters(routeId: StoryStageId): readonly StoryRouteEncounter[] {
  return STORY_ROUTE_ENCOUNTERS[routeId];
}

export function getStoryRouteEncounter(routeId: StoryStageId, index: number): StoryRouteEncounter {
  const encounters = STORY_ROUTE_ENCOUNTERS[routeId];
  const encounter = encounters[index] ?? encounters[0];
  if (!encounter) throw new Error(`Story route ${routeId} has no playable encounters`);
  return encounter;
}

export function getStoryRouteRewardIds(routeId: StoryStageId): readonly ItemId[] {
  return STORY_STAGES[routeId].rewardItemIds as readonly ItemId[];
}

/**
 * Route unlocks intentionally reuse already-persisted reward ownership. A
 * completed route saves one of its authored rewards; that evidence unlocks the
 * route named by unlocksAfterClear without adding a second progression store.
 */
export function getUnlockedStoryRouteIds(unlockedItemIds: readonly string[]): StoryStageId[] {
  const unlocked = new Set<StoryStageId>(['babylon']);
  const owned = new Set(unlockedItemIds);

  for (const routeId of STORY_STAGE_ORDER) {
    if (!unlocked.has(routeId)) continue;
    const stage = STORY_STAGES[routeId];
    if (!stage.rewardItemIds.some((rewardId) => owned.has(rewardId))) continue;
    for (const nextRouteId of stage.unlocksAfterClear) unlocked.add(nextRouteId);
  }

  return STORY_STAGE_ORDER.filter((routeId) => unlocked.has(routeId));
}

export function getFurthestUnlockedStoryRoute(unlockedItemIds: readonly string[]): StoryStageId {
  return getUnlockedStoryRouteIds(unlockedItemIds).at(-1) ?? 'babylon';
}
