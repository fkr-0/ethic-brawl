import { RELEASE_ROSTER_IDS } from '@/content/characters/release-roster';
import { ENEMY_VISUALS } from '@/content/enemies/enemy-visual-data';
import {
  PHILOSOPHER_CONVICTION_FLAVOR,
  STORY_STAGE_ORDER,
  STORY_STAGES,
  getFurthestUnlockedStoryRoute,
  getStoryRouteEncounters,
  getUnlockedStoryRouteIds,
} from '@/content/stages';
import { STAGE_ONE_ENCOUNTERS } from '@/content/stages/stage-one-vertical-slice';
import {
  endCampaign,
  getCampaignSnapshot,
  getCampaignState,
  initCampaign,
  restoreCampaignState,
} from '@/game/campaign';
import { afterEach, describe, expect, it } from 'vitest';

const NEW_ROUTE_ARCHETYPES = {
  babylon_postapocalypse: 'scarcity_arbiter',
  sprawl: 'nihilist_scrapper',
  arcology_entrance: 'compliance_auditor',
  arcology_labs: 'determinism_drone',
  arcology_penthouse: 'sovereign_executor',
} as const;

const DILEMMA_HAZARDS = {
  babylon_postapocalypse: 'scarcity_triage_gate',
  sprawl: 'trolley_switchyard',
  arcology_entrance: 'prisoners_dilemma_checkpoint',
  arcology_labs: 'determinist_conveyor',
  arcology_penthouse: 'veil_of_ignorance_floor',
} as const;

afterEach(() => endCampaign(false));

describe('playable story routes', () => {
  it('keeps the released Babylon combat adapter byte-for-behavior compatible', () => {
    expect(
      getStoryRouteEncounters('babylon').map(({ enemyCharacterId, aiDifficulty, mode }) => ({
        enemyCharacterId,
        aiDifficulty,
        modeId: mode.id,
        rules: mode.fightRules,
      }))
    ).toEqual(
      STAGE_ONE_ENCOUNTERS.map(({ enemyCharacterId, aiDifficulty, mode }) => ({
        enemyCharacterId,
        aiDifficulty,
        modeId: mode.id,
        rules: mode.fightRules,
      }))
    );
  });

  it('gives every later route complete encounters, distinctive arena tiles, dilemmas, and a themed archetype', () => {
    for (const routeId of STORY_STAGE_ORDER.slice(1)) {
      const stage = STORY_STAGES[routeId];
      const encounters = getStoryRouteEncounters(routeId);
      const archetype = NEW_ROUTE_ARCHETYPES[routeId as keyof typeof NEW_ROUTE_ARCHETYPES];
      const dilemma = DILEMMA_HAZARDS[routeId as keyof typeof DILEMMA_HAZARDS];

      expect(encounters).toHaveLength(3);
      expect(stage.depth.encounters).toHaveLength(3);
      expect(stage.depth.arenaTiles.length).toBeGreaterThanOrEqual(3);
      expect(stage.depth.hazardDilemmas.length).toBeGreaterThanOrEqual(2);
      expect(stage.hazards).toContain(dilemma);
      expect(stage.depth.hazardDilemmas.some((entry) => entry.hazard === dilemma)).toBe(true);
      expect(stage.waves.some((wave) => wave.enemies.includes(archetype))).toBe(true);
      expect(ENEMY_VISUALS[archetype]).toBeDefined();

      for (const encounter of encounters) {
        expect(encounter.narrative?.preFight.length).toBeGreaterThanOrEqual(2);
        expect(encounter.narrative?.combatCommentary.length).toBeGreaterThanOrEqual(2);
        expect(encounter.narrative?.postFightVerdict.length).toBeGreaterThan(20);
        expect(encounter.mode.fightRules.id).toBe(encounter.mode.id);
      }
    }
  });

  it('authors conviction-meter doctrine copy for every selectable philosopher', () => {
    expect(Object.keys(PHILOSOPHER_CONVICTION_FLAVOR).sort()).toEqual(
      [...RELEASE_ROSTER_IDS].sort()
    );
    for (const philosopher of RELEASE_ROSTER_IDS) {
      expect(PHILOSOPHER_CONVICTION_FLAVOR[philosopher].length).toBeGreaterThan(30);
    }
  });

  it('unlocks routes only from durable reward evidence in the authored chain', () => {
    expect(getUnlockedStoryRouteIds([])).toEqual(['babylon']);
    expect(getFurthestUnlockedStoryRoute(['life_potion_small'])).toBe('babylon_postapocalypse');
    expect(
      getUnlockedStoryRouteIds([
        'life_potion_small',
        'civic_mace',
        'neon_duelist_sword',
        'book_arcology_rhetoric',
        'book_machine_ethics',
      ])
    ).toEqual(STORY_STAGE_ORDER);
  });

  it('initializes and restores every later route through the authoritative campaign controller', () => {
    for (const routeId of STORY_STAGE_ORDER.slice(1)) {
      initCampaign({
        playerCharacter: 'camus',
        difficulty: 'normal',
        randomizeOpponents: false,
        routeId,
      });
      const state = getCampaignState();
      expect(state?.routeId).toBe(routeId);
      expect(state?.stages).toHaveLength(3);
      expect(state?.stages.map((stage) => stage.opponent)).toEqual(
        getStoryRouteEncounters(routeId).map((encounter) => encounter.enemyCharacterId)
      );

      const snapshot = getCampaignSnapshot();
      endCampaign(false);
      expect(restoreCampaignState(snapshot)).toBe(true);
      expect(getCampaignState()?.routeId).toBe(routeId);
    }
  });
});
