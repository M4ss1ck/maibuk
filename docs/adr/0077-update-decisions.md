---
status: accepted
---

# Update decisions

Decisions in Update (src/features/update/), recovered from code comments under ADR 0045. They refine ADR 0037.

## Decisions

### loadBundleType reads the bundle type once at startup

loadBundleType in src/features/update/store.ts UpdateState reads the bundle type once at startup; bundleType stays unknown until that read and no Update UI shows before it.

Governs: `src/features/update/store.ts`

### start refuses a second in-flight Update

start in src/features/update/store.ts UpdateState downloads the Release and installs it on Linux; a second start call while an Update is in flight does nothing.

Governs: `src/features/update/store.ts`

### restart maps installed and downloaded phases to shutdown paths

restart in src/features/update/store.ts UpdateState runs the shutdown routine for Linux installed or Windows downloaded; a failed Flush keeps the app running and a failed Windows install becomes failed.

Governs: `src/features/update/store.ts`

### BUSY blocks clicks during running or restart-waiting phases

BUSY in src/features/update/store.ts lists checking, downloading, installed, downloaded, and restarting phases that an Update click must not interrupt.

Governs: `src/features/update/store.ts`

### Restart catch separates install failures from Flush failures

restart in src/features/update/store.ts maps an UpdateError from the install step to failed and maps any other error, the Flush, to the prior phase with notSaved; the Flush stops the routine before install or restart.

Governs: `src/features/update/store.ts`

### installed phase records a Linux install awaiting launch

The installed variant of UpdatePhase in src/features/update/types.ts records a Linux Release installed for the next launch; its notSaved flag records a restart stopped by a failed Flush.

Governs: `src/features/update/types.ts`

### downloaded phase records a Windows installer awaiting restart

The downloaded variant of UpdatePhase in src/features/update/types.ts records a Windows installer downloaded for Restart to update; its notSaved flag records a restart stopped by a failed Flush.

Governs: `src/features/update/types.ts`
