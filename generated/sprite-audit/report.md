# Ethic Brawl Sprite Audit

This report is generated from runtime declarations. File existence alone is not treated as artistic approval.

## Summary

- Declared assets: **299**
- Assets with hard errors: **0**
- Assets requiring visual review: **269**
- Missing source art: **0**
- Pending optional art: **30**
- Wrong dimensions: **0**
- Non-integral grids: **0**

## Hard errors

| Asset | Category | Errors | Prompt job |
|---|---|---|---|

## Visual-review warnings

Warnings are not automatically rejected because effects, knockdowns, and intentional holds can legitimately touch edges or reuse frames.

| Asset | Warnings |
|---|---|
| `assets/sprites/items/bat.png` | missing_optional |
| `assets/sprites/items/boulder_carry_heavy.png` | missing_optional |
| `assets/sprites/items/boulder_throw_body.png` | missing_optional |
| `assets/sprites/items/boulder.png` | missing_optional |
| `assets/sprites/items/bow_draw.png` | missing_optional |
| `assets/sprites/items/bow.png` | missing_optional |
| `assets/sprites/items/civic_mace.png` | missing_optional |
| `assets/sprites/items/computer_terminal_hack.png` | missing_optional |
| `assets/sprites/items/computer_terminal_ion_cannon_deploy.png` | missing_optional |
| `assets/sprites/items/computer_terminal_smash.png` | missing_optional |
| `assets/sprites/items/computer_terminal.png` | missing_optional |
| `assets/sprites/items/foldable_chair_smash.png` | missing_optional |
| `assets/sprites/items/foldable_chair.png` | missing_optional |
| `assets/sprites/items/grenade.png` | missing_optional |
| `assets/sprites/items/icons-1.png` | duplicate_cells |
| `assets/sprites/items/katana_signature_flourish.png` | missing_optional |
| `assets/sprites/items/katana.png` | missing_optional |
| `assets/sprites/items/minidrone.png` | missing_optional |
| `assets/sprites/items/molotov_cocktail.png` | missing_optional |
| `assets/sprites/items/neon_duelist_sword.png` | missing_optional |
| `assets/sprites/items/pipe.png` | missing_optional |
| `assets/sprites/items/riot_breaker_mace.png` | missing_optional |
| `assets/sprites/items/rocket_launcher_bracing.png` | missing_optional |
| `assets/sprites/items/rocket_launcher_fire.png` | missing_optional |
| `assets/sprites/items/rocket_launcher.png` | missing_optional |
| `assets/sprites/items/rusted_short_sword.png` | missing_optional |
| `assets/sprites/items/shovel.png` | missing_optional |
| `assets/sprites/items/sniper_rifle_bracing.png` | missing_optional |
| `assets/sprites/items/sniper_rifle.png` | missing_optional |
| `assets/sprites/items/street_argument_bat.png` | missing_optional |
| `assets/sprites/items/uzi.png` | missing_optional |
| `assets/sprites/roster/anselm/source/animation-v2/anselm_advanced_guard_4x4.png` | edge_contact |
| `assets/sprites/roster/anselm/source/animation-v2/anselm_damage_recovery_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/anselm/source/animation-v2/anselm_idle_turn_4x4.png` | edge_contact |
| `assets/sprites/roster/anselm/source/animation-v2/anselm_intro_taunt_victory_defeat_4x4.png` | edge_contact |
| `assets/sprites/roster/anselm/source/animation-v2/anselm_jump_land_recovery_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/anselm/source/animation-v2/anselm_run_start_loop_stop_4x4.png` | edge_contact |
| `assets/sprites/roster/anselm/source/animation-v2/anselm_specials_4x4.png` | edge_contact |
| `assets/sprites/roster/anselm/source/anselm_core_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/anselm/source/anselm_extended_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/aquinas/source/animation-v2/aquinas_advanced_guard_4x4.png` | edge_contact |
| `assets/sprites/roster/aquinas/source/animation-v2/aquinas_damage_recovery_4x4.png` | edge_contact |
| `assets/sprites/roster/aquinas/source/animation-v2/aquinas_idle_turn_4x4.png` | duplicate_cells |
| `assets/sprites/roster/aquinas/source/animation-v2/aquinas_intro_taunt_victory_defeat_4x4.png` | edge_contact |
| `assets/sprites/roster/aquinas/source/animation-v2/aquinas_item_interactions_4x4.png` | edge_contact |
| `assets/sprites/roster/aquinas/source/animation-v2/aquinas_mobility_throw_4x4.png` | edge_contact |
| `assets/sprites/roster/aquinas/source/animation-v2/aquinas_normal_attacks_4x4.png` | edge_contact |
| `assets/sprites/roster/aquinas/source/animation-v2/aquinas_run_start_loop_stop_4x4.png` | edge_contact |
| `assets/sprites/roster/aquinas/source/animation-v2/aquinas_special_effects_4x4.png` | edge_contact |
| `assets/sprites/roster/aquinas/source/animation-v2/aquinas_specials_4x4.png` | edge_contact |
| `assets/sprites/roster/aquinas/source/animation-v2/aquinas_walk_forward_backward_4x4.png` | edge_contact |
| `assets/sprites/roster/aquinas/source/aquinas_core_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/aquinas/source/aquinas_extended_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/aristotle/source/animation-v2/aristotle_advanced_guard_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/aristotle/source/animation-v2/aristotle_damage_recovery_4x4.png` | edge_contact |
| `assets/sprites/roster/aristotle/source/animation-v2/aristotle_idle_turn_4x4.png` | duplicate_cells |
| `assets/sprites/roster/aristotle/source/animation-v2/aristotle_intro_taunt_victory_defeat_4x4.png` | edge_contact |
| `assets/sprites/roster/aristotle/source/animation-v2/aristotle_item_interactions_4x4.png` | edge_contact |
| `assets/sprites/roster/aristotle/source/animation-v2/aristotle_jump_land_recovery_4x4.png` | duplicate_cells |
| `assets/sprites/roster/aristotle/source/animation-v2/aristotle_mobility_throw_4x4.png` | edge_contact |
| `assets/sprites/roster/aristotle/source/animation-v2/aristotle_normal_attacks_4x4.png` | edge_contact |
| `assets/sprites/roster/aristotle/source/animation-v2/aristotle_run_start_loop_stop_4x4.png` | duplicate_cells |
| `assets/sprites/roster/aristotle/source/animation-v2/aristotle_special_effects_4x4.png` | edge_contact |
| `assets/sprites/roster/aristotle/source/animation-v2/aristotle_specials_4x4.png` | edge_contact |
| `assets/sprites/roster/aristotle/source/aristotle_core_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/aristotle/source/aristotle_extended_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/bakunin/source/animation-v2/bakunin_damage_recovery_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/bakunin/source/animation-v2/bakunin_idle_turn_4x4.png` | edge_contact |
| `assets/sprites/roster/bakunin/source/animation-v2/bakunin_intro_taunt_victory_defeat_4x4.png` | edge_contact |
| `assets/sprites/roster/bakunin/source/animation-v2/bakunin_item_interactions_4x4.png` | edge_contact |
| `assets/sprites/roster/bakunin/source/animation-v2/bakunin_jump_land_recovery_4x4.png` | edge_contact |
| `assets/sprites/roster/bakunin/source/animation-v2/bakunin_lane_guard_crouch_4x4.png` | edge_contact |
| `assets/sprites/roster/bakunin/source/animation-v2/bakunin_mobility_throw_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/bakunin/source/animation-v2/bakunin_normal_attacks_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/bakunin/source/animation-v2/bakunin_run_start_loop_stop_4x4.png` | edge_contact |
| `assets/sprites/roster/bakunin/source/animation-v2/bakunin_special_effects_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/bakunin/source/animation-v2/bakunin_specials_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/bakunin/source/animation-v2/bakunin_walk_forward_backward_4x4.png` | edge_contact |
| `assets/sprites/roster/bakunin/source/bakunin_core_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/bakunin/source/bakunin_extended_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/camus/source/animation-v2/camus_advanced_guard_4x4.png` | edge_contact |
| `assets/sprites/roster/camus/source/animation-v2/camus_damage_recovery_4x4.png` | partial_alpha |
| `assets/sprites/roster/camus/source/animation-v2/camus_intro_taunt_victory_defeat_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/camus/source/animation-v2/camus_item_interactions_4x4.png` | edge_contact |
| `assets/sprites/roster/camus/source/animation-v2/camus_mobility_throw_4x4.png` | edge_contact |
| `assets/sprites/roster/camus/source/animation-v2/camus_normal_attacks_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/camus/source/animation-v2/camus_special_effects_4x4.png` | edge_contact |
| `assets/sprites/roster/camus/source/animation-v2/camus_specials_4x4.png` | edge_contact |
| `assets/sprites/roster/camus/source/camus_core_4x4.png` | partial_alpha |
| `assets/sprites/roster/camus/source/camus_extended_4x4.png` | partial_alpha, duplicate_cells, edge_contact |
| `assets/sprites/roster/deleuze_guattari/source/animation-v2/deleuze_guattari_advanced_guard_4x4.png` | edge_contact |
| `assets/sprites/roster/deleuze_guattari/source/animation-v2/deleuze_guattari_damage_recovery_4x4.png` | edge_contact |
| `assets/sprites/roster/deleuze_guattari/source/animation-v2/deleuze_guattari_idle_turn_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/deleuze_guattari/source/animation-v2/deleuze_guattari_intro_taunt_victory_defeat_4x4.png` | edge_contact |
| `assets/sprites/roster/deleuze_guattari/source/animation-v2/deleuze_guattari_item_interactions_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/deleuze_guattari/source/animation-v2/deleuze_guattari_jump_land_recovery_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/deleuze_guattari/source/animation-v2/deleuze_guattari_lane_guard_crouch_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/deleuze_guattari/source/animation-v2/deleuze_guattari_mobility_throw_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/deleuze_guattari/source/animation-v2/deleuze_guattari_normal_attacks_4x4.png` | edge_contact |
| `assets/sprites/roster/deleuze_guattari/source/animation-v2/deleuze_guattari_run_start_loop_stop_4x4.png` | edge_contact |
| `assets/sprites/roster/deleuze_guattari/source/animation-v2/deleuze_guattari_special_effects_4x4.png` | edge_contact |
| `assets/sprites/roster/deleuze_guattari/source/animation-v2/deleuze_guattari_specials_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/deleuze_guattari/source/animation-v2/deleuze_guattari_walk_forward_backward_4x4.png` | edge_contact |
| `assets/sprites/roster/deleuze_guattari/source/deleuze_guattari_core_4x4.png` | partial_alpha, duplicate_cells |
| `assets/sprites/roster/deleuze_guattari/source/deleuze_guattari_extended_4x4.png` | partial_alpha, duplicate_cells, edge_contact |
| `assets/sprites/roster/diogenes/source/animation-v2/diogenes_advanced_guard_4x4.png` | edge_contact |
| `assets/sprites/roster/diogenes/source/animation-v2/diogenes_damage_recovery_4x4.png` | edge_contact |
| `assets/sprites/roster/diogenes/source/animation-v2/diogenes_idle_turn_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/diogenes/source/animation-v2/diogenes_intro_taunt_victory_defeat_4x4.png` | edge_contact |
| `assets/sprites/roster/diogenes/source/animation-v2/diogenes_item_interactions_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/diogenes/source/animation-v2/diogenes_jump_land_recovery_4x4.png` | edge_contact |
| `assets/sprites/roster/diogenes/source/animation-v2/diogenes_lane_guard_crouch_4x4.png` | edge_contact |
| `assets/sprites/roster/diogenes/source/animation-v2/diogenes_mobility_throw_4x4.png` | edge_contact |
| `assets/sprites/roster/diogenes/source/animation-v2/diogenes_normal_attacks_4x4.png` | edge_contact |
| `assets/sprites/roster/diogenes/source/animation-v2/diogenes_run_start_loop_stop_4x4.png` | edge_contact |
| `assets/sprites/roster/diogenes/source/animation-v2/diogenes_special_effects_4x4.png` | partial_alpha, duplicate_cells, edge_contact |
| `assets/sprites/roster/diogenes/source/animation-v2/diogenes_specials_4x4.png` | edge_contact |
| `assets/sprites/roster/diogenes/source/animation-v2/diogenes_walk_forward_backward_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/diogenes/source/diogenes_core_4x4.png` | partial_alpha |
| `assets/sprites/roster/diogenes/source/diogenes_extended_4x4.png` | partial_alpha, duplicate_cells, edge_contact |
| `assets/sprites/roster/foucault/source/animation-v2/foucault_advanced_guard_4x4.png` | edge_contact |
| `assets/sprites/roster/foucault/source/animation-v2/foucault_damage_recovery_4x4.png` | partial_alpha, duplicate_cells, edge_contact |
| `assets/sprites/roster/foucault/source/animation-v2/foucault_intro_taunt_victory_defeat_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/foucault/source/animation-v2/foucault_item_interactions_4x4.png` | partial_alpha, duplicate_cells, edge_contact |
| `assets/sprites/roster/foucault/source/animation-v2/foucault_mobility_throw_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/foucault/source/animation-v2/foucault_normal_attacks_4x4.png` | edge_contact |
| `assets/sprites/roster/foucault/source/animation-v2/foucault_specials_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/foucault/source/animation-v2/foucault_walk_forward_backward_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/foucault/source/foucault_core_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/foucault/source/foucault_extended_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/hegel/source/animation-v2/hegel_advanced_guard_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/hegel/source/animation-v2/hegel_damage_recovery_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/hegel/source/animation-v2/hegel_idle_turn_4x4.png` | edge_contact |
| `assets/sprites/roster/hegel/source/animation-v2/hegel_intro_taunt_victory_defeat_4x4.png` | edge_contact |
| `assets/sprites/roster/hegel/source/animation-v2/hegel_item_interactions_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/hegel/source/animation-v2/hegel_jump_land_recovery_4x4.png` | edge_contact |
| `assets/sprites/roster/hegel/source/animation-v2/hegel_lane_guard_crouch_4x4.png` | edge_contact |
| `assets/sprites/roster/hegel/source/animation-v2/hegel_mobility_throw_4x4.png` | edge_contact |
| `assets/sprites/roster/hegel/source/animation-v2/hegel_normal_attacks_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/hegel/source/animation-v2/hegel_run_start_loop_stop_4x4.png` | edge_contact |
| `assets/sprites/roster/hegel/source/animation-v2/hegel_special_effects_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/hegel/source/animation-v2/hegel_specials_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/hegel/source/animation-v2/hegel_walk_forward_backward_4x4.png` | edge_contact |
| `assets/sprites/roster/hegel/source/hegel_core_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/hegel/source/hegel_extended_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/kant/source/animation-v2/kant_advanced_guard_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/kant/source/animation-v2/kant_damage_recovery_4x4.png` | edge_contact |
| `assets/sprites/roster/kant/source/animation-v2/kant_idle_turn_4x4.png` | duplicate_cells |
| `assets/sprites/roster/kant/source/animation-v2/kant_intro_taunt_victory_defeat_4x4.png` | edge_contact |
| `assets/sprites/roster/kant/source/animation-v2/kant_item_interactions_4x4.png` | edge_contact |
| `assets/sprites/roster/kant/source/animation-v2/kant_lane_guard_crouch_4x4.png` | edge_contact |
| `assets/sprites/roster/kant/source/animation-v2/kant_mobility_throw_4x4.png` | edge_contact |
| `assets/sprites/roster/kant/source/animation-v2/kant_normal_attacks_4x4.png` | edge_contact |
| `assets/sprites/roster/kant/source/animation-v2/kant_special_effects_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/kant/source/animation-v2/kant_specials_4x4.png` | edge_contact |
| `assets/sprites/roster/kant/source/animation-v2/kant_walk_forward_backward_4x4.png` | duplicate_cells |
| `assets/sprites/roster/kant/source/kant_core_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/kant/source/kant_extended_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/kierkegaard/source/animation-v2/kierkegaard_advanced_guard_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/kierkegaard/source/animation-v2/kierkegaard_damage_recovery_4x4.png` | edge_contact |
| `assets/sprites/roster/kierkegaard/source/animation-v2/kierkegaard_intro_taunt_victory_defeat_4x4.png` | edge_contact |
| `assets/sprites/roster/kierkegaard/source/animation-v2/kierkegaard_item_interactions_4x4.png` | edge_contact |
| `assets/sprites/roster/kierkegaard/source/animation-v2/kierkegaard_jump_land_recovery_4x4.png` | edge_contact |
| `assets/sprites/roster/kierkegaard/source/animation-v2/kierkegaard_lane_guard_crouch_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/kierkegaard/source/animation-v2/kierkegaard_mobility_throw_4x4.png` | edge_contact |
| `assets/sprites/roster/kierkegaard/source/animation-v2/kierkegaard_normal_attacks_4x4.png` | edge_contact |
| `assets/sprites/roster/kierkegaard/source/animation-v2/kierkegaard_run_start_loop_stop_4x4.png` | edge_contact |
| `assets/sprites/roster/kierkegaard/source/animation-v2/kierkegaard_special_effects_4x4.png` | edge_contact |
| `assets/sprites/roster/kierkegaard/source/animation-v2/kierkegaard_specials_4x4.png` | edge_contact |
| `assets/sprites/roster/kierkegaard/source/animation-v2/kierkegaard_walk_forward_backward_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/kierkegaard/source/kierkegaard_core_4x4.png` | partial_alpha, duplicate_cells |
| `assets/sprites/roster/kierkegaard/source/kierkegaard_extended_4x4.png` | partial_alpha, duplicate_cells, edge_contact |
| `assets/sprites/roster/leibniz/source/animation-v2/leibniz_advanced_guard_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/leibniz/source/animation-v2/leibniz_damage_recovery_4x4.png` | partial_alpha |
| `assets/sprites/roster/leibniz/source/animation-v2/leibniz_idle_turn_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/leibniz/source/animation-v2/leibniz_intro_taunt_victory_defeat_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/leibniz/source/animation-v2/leibniz_item_interactions_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/leibniz/source/animation-v2/leibniz_jump_land_recovery_4x4.png` | edge_contact |
| `assets/sprites/roster/leibniz/source/animation-v2/leibniz_lane_guard_crouch_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/leibniz/source/animation-v2/leibniz_mobility_throw_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/leibniz/source/animation-v2/leibniz_normal_attacks_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/leibniz/source/animation-v2/leibniz_run_start_loop_stop_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/leibniz/source/animation-v2/leibniz_special_effects_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/leibniz/source/animation-v2/leibniz_specials_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/leibniz/source/animation-v2/leibniz_walk_forward_backward_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/machiavelli/source/animation-v2/machiavelli_advanced_guard_4x4.png` | partial_alpha, duplicate_cells, edge_contact |
| `assets/sprites/roster/machiavelli/source/animation-v2/machiavelli_damage_recovery_4x4.png` | partial_alpha, duplicate_cells, edge_contact |
| `assets/sprites/roster/machiavelli/source/animation-v2/machiavelli_idle_turn_4x4.png` | duplicate_cells |
| `assets/sprites/roster/machiavelli/source/animation-v2/machiavelli_intro_taunt_victory_defeat_4x4.png` | edge_contact |
| `assets/sprites/roster/machiavelli/source/animation-v2/machiavelli_item_interactions_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/machiavelli/source/animation-v2/machiavelli_jump_land_recovery_4x4.png` | partial_alpha, duplicate_cells |
| `assets/sprites/roster/machiavelli/source/animation-v2/machiavelli_mobility_throw_4x4.png` | edge_contact |
| `assets/sprites/roster/machiavelli/source/animation-v2/machiavelli_normal_attacks_4x4.png` | edge_contact |
| `assets/sprites/roster/machiavelli/source/animation-v2/machiavelli_run_start_loop_stop_4x4.png` | edge_contact |
| `assets/sprites/roster/machiavelli/source/animation-v2/machiavelli_special_effects_4x4.png` | edge_contact |
| `assets/sprites/roster/machiavelli/source/animation-v2/machiavelli_specials_4x4.png` | edge_contact |
| `assets/sprites/roster/machiavelli/source/machiavelli_core_4x4.png` | partial_alpha |
| `assets/sprites/roster/machiavelli/source/machiavelli_extended_4x4.png` | partial_alpha, duplicate_cells, edge_contact |
| `assets/sprites/roster/marx/source/animation-v2/marx_advanced_guard_4x4.png` | edge_contact |
| `assets/sprites/roster/marx/source/animation-v2/marx_damage_recovery_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/marx/source/animation-v2/marx_idle_turn_4x4.png` | duplicate_cells |
| `assets/sprites/roster/marx/source/animation-v2/marx_intro_taunt_victory_defeat_4x4.png` | edge_contact |
| `assets/sprites/roster/marx/source/animation-v2/marx_item_interactions_4x4.png` | edge_contact |
| `assets/sprites/roster/marx/source/animation-v2/marx_lane_guard_crouch_4x4.png` | partial_alpha |
| `assets/sprites/roster/marx/source/animation-v2/marx_mobility_throw_4x4.png` | edge_contact |
| `assets/sprites/roster/marx/source/animation-v2/marx_normal_attacks_4x4.png` | edge_contact |
| `assets/sprites/roster/marx/source/animation-v2/marx_run_start_loop_stop_4x4.png` | partial_alpha, duplicate_cells |
| `assets/sprites/roster/marx/source/animation-v2/marx_special_effects_4x4.png` | edge_contact |
| `assets/sprites/roster/marx/source/animation-v2/marx_specials_4x4.png` | edge_contact |
| `assets/sprites/roster/marx/source/marx_core_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/marx/source/marx_extended_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/nietzsche/source/animation-v2/nietzsche_advanced_guard_4x4.png` | edge_contact |
| `assets/sprites/roster/nietzsche/source/animation-v2/nietzsche_damage_recovery_4x4.png` | edge_contact |
| `assets/sprites/roster/nietzsche/source/animation-v2/nietzsche_idle_turn_4x4.png` | duplicate_cells, edge_contact |
| `assets/sprites/roster/nietzsche/source/animation-v2/nietzsche_intro_taunt_victory_defeat_4x4.png` | edge_contact |
| `assets/sprites/roster/nietzsche/source/animation-v2/nietzsche_item_interactions_4x4.png` | edge_contact |
| `assets/sprites/roster/nietzsche/source/animation-v2/nietzsche_jump_land_recovery_4x4.png` | duplicate_cells, edge_contact |
| `assets/sprites/roster/nietzsche/source/animation-v2/nietzsche_mobility_throw_4x4.png` | edge_contact |
| `assets/sprites/roster/nietzsche/source/animation-v2/nietzsche_normal_attacks_4x4.png` | edge_contact |
| `assets/sprites/roster/nietzsche/source/animation-v2/nietzsche_run_start_loop_stop_4x4.png` | edge_contact |
| `assets/sprites/roster/nietzsche/source/animation-v2/nietzsche_special_effects_4x4.png` | partial_alpha, duplicate_cells, edge_contact |
| `assets/sprites/roster/nietzsche/source/animation-v2/nietzsche_specials_4x4.png` | edge_contact |
| `assets/sprites/roster/nietzsche/source/animation-v2/nietzsche_walk_forward_backward_4x4.png` | duplicate_cells |
| `assets/sprites/roster/nietzsche/source/nietzsche_core_4x4.png` | partial_alpha, duplicate_cells |
| `assets/sprites/roster/nietzsche/source/nietzsche_extended_4x4.png` | edge_contact |
| `assets/sprites/roster/schmitt/source/animation-v2/schmitt_advanced_guard_4x4.png` | edge_contact |
| `assets/sprites/roster/schmitt/source/animation-v2/schmitt_damage_recovery_4x4.png` | edge_contact |
| `assets/sprites/roster/schmitt/source/animation-v2/schmitt_idle_turn_4x4.png` | partial_alpha, duplicate_cells, edge_contact |
| `assets/sprites/roster/schmitt/source/animation-v2/schmitt_intro_taunt_victory_defeat_4x4.png` | edge_contact |
| `assets/sprites/roster/schmitt/source/animation-v2/schmitt_item_interactions_4x4.png` | edge_contact |
| `assets/sprites/roster/schmitt/source/animation-v2/schmitt_jump_land_recovery_4x4.png` | partial_alpha, duplicate_cells, edge_contact |
| `assets/sprites/roster/schmitt/source/animation-v2/schmitt_lane_guard_crouch_4x4.png` | partial_alpha, duplicate_cells, edge_contact |
| `assets/sprites/roster/schmitt/source/animation-v2/schmitt_mobility_throw_4x4.png` | edge_contact |
| `assets/sprites/roster/schmitt/source/animation-v2/schmitt_normal_attacks_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/schmitt/source/animation-v2/schmitt_run_start_loop_stop_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/schmitt/source/animation-v2/schmitt_special_effects_4x4.png` | edge_contact |
| `assets/sprites/roster/schmitt/source/animation-v2/schmitt_specials_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/schmitt/source/animation-v2/schmitt_walk_forward_backward_4x4.png` | partial_alpha, duplicate_cells, edge_contact |
| `assets/sprites/roster/schmitt/source/schmitt_core_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/schmitt/source/schmitt_extended_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/socrates/source/animation-v2/socrates_advanced_guard_4x4.png` | edge_contact |
| `assets/sprites/roster/socrates/source/animation-v2/socrates_damage_recovery_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/socrates/source/animation-v2/socrates_idle_turn_4x4.png` | duplicate_cells |
| `assets/sprites/roster/socrates/source/animation-v2/socrates_intro_taunt_victory_defeat_4x4.png` | edge_contact |
| `assets/sprites/roster/socrates/source/animation-v2/socrates_item_interactions_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/socrates/source/animation-v2/socrates_jump_land_recovery_4x4.png` | duplicate_cells |
| `assets/sprites/roster/socrates/source/animation-v2/socrates_lane_guard_crouch_4x4.png` | edge_contact |
| `assets/sprites/roster/socrates/source/animation-v2/socrates_mobility_throw_4x4.png` | edge_contact |
| `assets/sprites/roster/socrates/source/animation-v2/socrates_normal_attacks_4x4.png` | edge_contact |
| `assets/sprites/roster/socrates/source/animation-v2/socrates_run_start_loop_stop_4x4.png` | duplicate_cells |
| `assets/sprites/roster/socrates/source/animation-v2/socrates_specials_4x4.png` | edge_contact |
| `assets/sprites/roster/socrates/source/animation-v2/socrates_walk_forward_backward_4x4.png` | duplicate_cells |
| `assets/sprites/roster/socrates/source/socrates_core_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/socrates/source/socrates_extended_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/stirner/source/animation-v2/stirner_advanced_guard_4x4.png` | partial_alpha, edge_contact |
| `assets/sprites/roster/stirner/source/animation-v2/stirner_damage_recovery_4x4.png` | edge_contact |
| `assets/sprites/roster/stirner/source/animation-v2/stirner_idle_turn_4x4.png` | duplicate_cells |
| `assets/sprites/roster/stirner/source/animation-v2/stirner_intro_taunt_victory_defeat_4x4.png` | edge_contact |
| `assets/sprites/roster/stirner/source/animation-v2/stirner_item_interactions_4x4.png` | edge_contact |
| `assets/sprites/roster/stirner/source/animation-v2/stirner_jump_land_recovery_4x4.png` | edge_contact |
| `assets/sprites/roster/stirner/source/animation-v2/stirner_lane_guard_crouch_4x4.png` | partial_alpha |
| `assets/sprites/roster/stirner/source/animation-v2/stirner_mobility_throw_4x4.png` | edge_contact |
| `assets/sprites/roster/stirner/source/animation-v2/stirner_normal_attacks_4x4.png` | edge_contact |
| `assets/sprites/roster/stirner/source/animation-v2/stirner_run_start_loop_stop_4x4.png` | edge_contact |
| `assets/sprites/roster/stirner/source/animation-v2/stirner_special_effects_4x4.png` | partial_alpha, duplicate_cells, edge_contact |
| `assets/sprites/roster/stirner/source/animation-v2/stirner_specials_4x4.png` | edge_contact |
| `assets/sprites/roster/stirner/source/animation-v2/stirner_walk_forward_backward_4x4.png` | edge_contact |
| `assets/sprites/roster/stirner/source/stirner_core_4x4.png` | partial_alpha, duplicate_cells |
| `assets/sprites/roster/stirner/source/stirner_extended_4x4.png` | partial_alpha, edge_contact |
