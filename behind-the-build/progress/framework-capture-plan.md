# Framework evolution: capture and preservation

## Checkpoint: 2026-10-04

The live Carbon Harbor implementation run is now `RUNNING`:
`48800438-6e68-4c84-9375-1a56a1a5af88`, started
`2026-10-04T17:30:04.099Z`. At this inspection, `run.json` contains **no started
cycles and no recorded cycle captures yet**. Its frozen contract declares
**27 frames**, including overview, reverse angle, installation, selected
shipment, animation times, a held-out view and twenty material-scenario views.

This is a new implementation milestone after the revision-595 design snapshot.
Do not alter that snapshot or describe its reference images as runtime captures.

## Human feedback and immediate archival request

The user reported that the first visible implementation was poor and explicitly
asked to preserve its evolution for the making-of story. This is attributed
human feedback, not an independent measured quality score.

The active framework session was sent a user-directed request to preserve the
**current rough version before improvement**, followed by evidence for every
evaluated cycle. At this checkpoint the request has been delivered, but the
baseline file paths have **not yet been confirmed**. A configured capture
contract is not proof that screenshots already exist.

If the first rough state is outside a valid frozen cycle, archive it as
**pre-cycle / unvalidated baseline**. Record actual artifact identity, timestamp,
scenario, viewport, camera and rendering conditions. Preserve the corresponding
deployable build or reconstructible source/build snapshot; a hash alone does
not preserve the version.

Do not recreate a later version and label it the first attempt.

## Required capture cadence

Capture **each evaluated build/cycle**, not merely on a wall-clock timer:

1. Freeze the exact deployable artifact and begin its cycle.
2. Capture every frame required by the approved contract, with reproducible
   viewport, camera, seed, time and selection.
3. Exercise real inputs and retain raw functional observations.
4. Record the screenshots and reports under unique incoming/evaluation paths,
   bound to the cycle, artifact and accepted input/contract identities.
5. Retain the independent judge report and computed evaluation, including
   failures, regressions and invalid cycles.
6. Repair the implementation and open a new cycle; never replace old captures
   with images from the new build.

Keep stable overview, installation-detail, Finance and Story comparisons for
the editorial sequence **without reducing the required 27-frame inventory**.
Optional clips can illustrate motion; stills do not prove fluid interaction,
performance or hands-on acceptance.

## Retention and editorial use

Keep originals in the framework's evidence directories. The making-of package
will add a later source-bound inventory and small editorial derivatives after
paths are confirmed. Do not copy an actively changing `artifact` folder as if
it were an immutable historical build.

Every selected runtime frame should identify:

| Field | Purpose |
|---|---|
| Run and cycle IDs | Locate the real iteration |
| Artifact/input/acceptance hashes | Identify the exact build and approved contract |
| Original path and image SHA-256 | Preserve the inspected bytes |
| Capture timestamp and frame/scenario ID | Order the sequence without guessing |
| Viewport, camera, seed, simulation time, selection | Make comparisons reproducible |
| Renderer/backend and launch conditions | Explain capture or performance differences |
| Judge/evaluation identity and outstanding findings | Distinguish progress from a pass |
| Human comments, separately attributed | Preserve taste and acceptance authority |

The eventual story should show the first rough build, at least one targeted
repair, a regression if one occurs, the best verified implementation and final
human acceptance if achieved. Until then, the endpoint is the actual current
state, not a promised "perfect" result.
