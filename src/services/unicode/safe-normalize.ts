/**
 * @fileoverview Unicode normalization for caller text matched against bundled names.
 * @module services/unicode/safe-normalize
 */

/** A run past the Stream-Safe limit of 30 marks (UAX #15). NFKC turns the halfwidth sound marks into marks. */
const UNSAFE_MARK_RUN = /[\p{M}\uFF9E\uFF9F]{31}/u;

/** Normalizes text in Stream-Safe Format. Other text matches no bundled name and is returned as sent. */
export function safeNormalize(text: string, form: 'NFC' | 'NFKC'): string {
  return UNSAFE_MARK_RUN.test(text) ? text : text.normalize(form);
}
