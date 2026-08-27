# Ethic Brawl Roster Sprite Pack

This compatibility pack mirrors the canonical 18-fighter runtime/content roster. The playable coded roster is intentionally broader than the 13-character polished release-selection contract in `src/content/characters/release-roster.ts`.

Canonical IDs:

- `camus`, `leibniz`, `machiavelli`, `diogenes`
- `aristotle`, `aquinas`, `anselm`, `hegel`
- `nietzsche`, `foucault`, `deleuze_guattari`, `marx`
- `bakunin`, `schmitt`, `socrates`, `kant`
- `kierkegaard`, `stirner`

The former 10-character prompt subset and historical 16-fighter target are not current roster contracts. `foucault` is canonical; the misspelled `focault` name survives only where immutable historical render provenance requires the original source filename.

## Files

- `roster.sprite-spec.yml`: canonical roster list plus legacy 4x4 compatibility layout and command grammar.
- `../characters/<id>/`: authoritative per-character datasheet, prompts, manifests, and render metadata.
- `assets/sprites/roster/<id>/source/`: runtime source sprite banks.

## Animation standard

The compatibility grid keeps the original Little Fighter-style vocabulary: defend, directional movement, jump, attack, directional combos, run attacks, and run+jump attacks. New Animation-v2 sheets may use richer semantic banks; their runtime descriptors must map those frames explicitly instead of assuming the legacy extended layout.
