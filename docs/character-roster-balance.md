# Character roster balance pass

The first four release-roster anchors use the existing sprite pipeline and authored normal/special data. Their common control grammar deliberately stays small enough for keyboard, pad, and mobile touch.

| Fighter | Light | Heavy | Grab (Block+Attack) | Super (Block+Special) |
| --- | --- | --- | --- | --- |
| Camus | Absurd Jab, 9 dmg, 5/4/11 | Sisyphus Heel, 16 dmg, 9/6/18 | Absurd Clinch, 12 dmg, 7/3/20 | highest affordable authored Camus command move |
| Leibniz | Monad Jab, 8 dmg, 5/4/11 | Possible Worlds Arc, 14 dmg | Monad Bind, 10 dmg, 6/4/19 | highest affordable authored Leibniz command move |
| Machiavelli | Court Feint, 8 dmg, 5/4/10 | Palace Coup, 17 dmg, 8/6/19 | Court Seizure, 14 dmg, 8/3/22 | highest affordable authored Machiavelli command move |
| Diogenes | Barrel Flick, 8 dmg | Dog's Kick, 14 dmg | Cynic Hook, 11 dmg, 7/4/18 | highest affordable authored Diogenes command move |

Frame triples are startup/active/recovery. Grabs are intentionally short-range (44–50 world units), grounded-only, and unblockable; their longer recovery makes a whiff punishable. Supers reuse the most expensive authored command move each fighter's base meter can fund, so meter cost, cooldown, projectile/field/status behavior, and animation/VFX provenance remain data-driven rather than duplicated.

Conviction is bounded by each fighter's energy-derived maximum. Command moves and supers spend it; successful hits restore 3 to the attacker and 2 to the defender, ordinary blocks restore 1/2, and a perfect block restores 4 to the defender. This gives both pressure and defense a deterministic route back to a super without allowing values above the meter maximum.

Mobile uses the same semantic actions as desktop: Attack, Block, Special, Jump, and the virtual joystick. Neutral Block+Attack performs a grab; Block+Special performs the super; directional Block+Attack/Jump chords remain command moves. No mobile-only combat rules are introduced.
