import { PORT_PROFILE as sines } from './port-profile-sines.mjs';
import { PORT_PROFILE as barcelona } from './port-profile-barcelona.mjs';
import { PORT_PROFILE as tangier } from './port-profile-tangier.mjs';
import { PORT_PROFILE as odesa } from './port-profile-odesa.mjs';
import { PORT_PROFILE as sokhna } from './port-profile-ain-sokhna.mjs';
import { validatePortProfile } from './port-profile-contract.mjs';
export { PORT_SPATIAL_PROFILES, portSpatialProfile } from './port-profile-spatial.mjs';

export const PORT_PROFILES = Object.freeze(Object.fromEntries(
  [sines, barcelona, tangier, odesa, sokhna].map(profile => [profile.portId, validatePortProfile(profile)]),
));

export function portProfile(portId) {
  if (typeof portId !== 'string' || !Object.hasOwn(PORT_PROFILES, portId))
    throw new TypeError('Unknown port profile');
  return PORT_PROFILES[portId];
}
