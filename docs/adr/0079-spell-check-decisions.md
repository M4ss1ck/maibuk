---
status: accepted
---

# Spell Check decisions

Decisions in Spell Check Dictionaries (src/features/spell-check-dictionaries/), recovered from code comments under ADR 0045.

## Decisions

### DICTIONARY_CATALOG lists only languages inside the Hunspell WASM budget and pins upstream files.

DICTIONARY_CATALOG in src/features/spell-check-dictionaries/catalog.ts lists only languages within the #708 Hunspell WASM budget. The file helper builds every URL under the upstream wooorm dictionaries repository at DICTIONARY_COMMIT and never mirrors a file locally. Mirroring files breaks the #663 decision 7 pinning rule, and repinning in catalog.ts makes an older on-device copy read as not installed through the pin marker.

Governs: `src/features/spell-check-dictionaries/catalog.ts`

### installDictionary verifies downloads and writes the pin marker last.

installDictionary in src/features/spell-check-dictionaries/install.ts fetches and verifies both files with fetchVerified before any write, then writes aff, dic, and the pin marker last. isDictionaryInstalled in the same file treats a missing or stale marker as not installed. Writing the marker earlier or writing files before verification lets a partial or wrong download read as installed.

Governs: `src/features/spell-check-dictionaries/install.ts`

### useSpellCheckDictionaries stays unpersisted because installed files hold the truth.

useSpellCheckDictionaries in src/features/spell-check-dictionaries/store.ts keeps installed state in memory and rebuilds it in refresh from isDictionaryInstalled checks. The dictionary files on the device are the source of truth for installed state. Persisting the installed list lets it diverge from files that a user deletes or a repin invalidates outside the store.

Governs: `src/features/spell-check-dictionaries/store.ts`
