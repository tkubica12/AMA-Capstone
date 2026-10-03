import assert from 'node:assert/strict';
import { getArtifactIdentity } from '../../../.agents/skills/ui-framework-loop/scripts/run.mjs';

export function verifyObservationArtifact(options, binding) {
  const identity = getArtifactIdentity(options);
  assert.equal(identity.artifactHash, binding.artifactHash, 'Observation artifact no longer matches the cycle binding');
  return identity;
}
