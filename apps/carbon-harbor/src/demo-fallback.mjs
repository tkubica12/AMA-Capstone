// Visible, honest fallbacks for the guided demo. The backend offers a prepared result only after a live step
// failed or exceeded its timeout; these helpers only word that offer and the recorded marker.
export const PREPARED_LABEL = 'Complete with prepared result';
export const PREPARED_SOURCE = 'prepared-demo-result';
const STAGE = { extraction: 'AI extraction', calculation: 'The calculation', filing: 'The filing receipt', scan: 'The AI opportunity scan' };

export function fallbackReason(offer) {
  return offer.reason === 'timeout' ? `did not finish within ${offer.limitSeconds} s` : `failed${offer.code ? ` (${offer.code})` : ''}`;
}

export function fallbackSentence(offer, subject = '') {
  return `${STAGE[offer.stage] ?? 'This step'}${subject ? ` for ${subject}` : ''} ${fallbackReason(offer)}.`;
}

export const PREPARED_EXPLANATION = 'The prepared result is the known-good outcome of the prepared demo step, recorded through the same process and marked in the trace.';

export function preparedMarker(item) {
  return item?.evidence?.preparedResult ?? (item?.exception?.source === PREPARED_SOURCE ? item.exception.preparedResult : null)
    ?? item?.calculation?.preparedResult ?? item?.receipt?.completion ?? item?.preparedResult ?? null;
}

export function preparedNote(marker) {
  if (!marker) return '';
  return `Prepared demo result after ${marker.reason === 'timeout' ? `a timeout (${marker.waitedSeconds ?? marker.limitSeconds} s)` : `an error${marker.code ? ` (${marker.code})` : ''}`}; marked in the trace.`;
}
