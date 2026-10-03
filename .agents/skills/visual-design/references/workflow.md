# Workflow and deliverables

## Brief

Capture audience, primary tasks, desktop viewport/aspect ratio, desired mood,
information hierarchy, interactive entities, required operations, and explicit
non-goals. Ask only about gaps that materially change the design. Choose
reversible defaults rather than conducting an exhaustive questionnaire.

For a logistics world, a useful initial inventory is cities, identifiable
landmarks, transport links, moving shipment markers, selection, entity details,
camera orbit/pan/zoom, and an accessible list equivalent. Do not add routing,
pricing, compliance, authentication, or live business integrations.

## Exploration

Five initial directions should expose real design choices. For example:

| Direction | Distinct hypothesis |
|---|---|
| Editorial diorama | Light ceramic models, calm palette, low information density |
| Night operations | Dark surroundings, emissive shipment paths, focused panels |
| Architectural atlas | Accurate geographic relationships, restrained geometry |
| Playful miniature | Rounded forms, colorful districts, approachable landmarks |
| Technical model | Transparent overlays, precise labels, analytical hierarchy |

These are examples, not required styles. Derive the actual directions from the
brief. Keep all five at the same output resolution and render quality for a fair
comparison. Scores are preferences, not proof of usability or geometric validity.

An optional within-round agent review can check concrete requirements before
human ratings. Its checks and supporting evidence are brief-specific, not tied
to maps or internet pictures. See `agent-review.md` for the bounded
inspect/report/repair/recheck flow. A reviewer pass is neither a preference
score nor human acceptance; generation caps and missing evidence remain visible.

Use one distinct prompt per image (`n=1`), rather than asking a single image API
call for five outputs of an identical prompt. Subsequent prompts carry the
relevant written feedback and selected reference images. Keep at least one
meaningful exploratory alternative until the user approves the direction.

## Material inventory

A typical first five-view set:

1. Overall desktop screen with all important entities and clear hierarchy.
2. Reverse or rotated view exposing relationships hidden in the overview.
3. Focused city/landmark view with selected-state feedback and detail panel.
4. Alternate screen or density/state scenario.
5. Motion storyboard or a second keyframe of a named camera/shipment sequence.

Additional batches cover missing views, component states, landmark turnarounds,
lighting variants if needed, and accessibility/readability situations. There is
no fixed total image count that guarantees enough material. Stop adding images
when the agreed inventory is approved and sufficient for construction.

Maintain a canonical scene manifest, not just a moodboard. A scene can include:

```json
{
  "schemaVersion": 1,
  "units": "world-units",
  "upAxis": "Y",
  "entities": [
    {
      "id": "harbor-city",
      "kind": "city",
      "position": [-12, 0, 4],
      "landmarks": ["harbor-tower", "harbor-bridge"]
    }
  ],
  "routes": [],
  "cameraConventions": {
    "projection": "perspective",
    "target": [0, 0, 0]
  },
  "resolvedContradictions": []
}
```

This is a design manifest, not a mandated engine serialization format. Record
explicit transforms, scale and camera parameters when they become known; do not
invent them as if recovered accurately from an image.

## Handoff quality

Before implementation, an agent should be able to answer:

- Which references establish the accepted visual direction?
- Which canonical geometry wins when two images disagree?
- Which entities are interactive, and which typed events should they emit?
- Which fixtures, cameras, viewports and animation times can be reproduced?
- Which reference deviations need human approval?
- What functional and visual evidence will block completion?

The framework skill chooses an engine based on the requirements. Three.js is the
default candidate for a browser-integrated desktop UI; other engines require a
clear reason. Mesh production can use procedural geometry or appropriately
licensed assets and tools. Images cannot substitute for navigable geometry.

## Evaluation philosophy

Early review emphasizes reference adherence. Later review emphasizes fidelity
to approved intent plus coherent geometry, usable information hierarchy,
interaction feedback, motion and camera behavior. A better, more consistent
implementation may pass despite minor differences from contradictory concept
art; a visually unrelated implementation must not.

Use a fresh, capable multimodal judge context without builder arguments or prior
scores. Numeric visual thresholds must be calibrated and fixed before a real
acceptance run. The judge records evidence and actionable defects, not a bare
score. It does not replace functional tests or the user's final hands-on review.
