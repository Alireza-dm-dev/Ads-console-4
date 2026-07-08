/**
 * Normalization for matching Google Ads search terms against Search Console
 * queries. Both sides run through the same pipeline so "Email App!",
 * "email-app", and "  email   app " all collapse to the same comparison key.
 */

/** Common punctuation stripped during normalization — replaced with a space so words don't merge. */
const PUNCTUATION_PATTERN = /[.,!?;:'"()[\]{}\-_/\\|@#$%^&*+=~`<>]/g;

/**
 * Lowercases, removes common punctuation, and collapses whitespace down to
 * single spaces with no leading/trailing padding.
 */
export function normalizeQueryText(text: string): string {
  return text
    .toLowerCase()
    .replace(PUNCTUATION_PATTERN, " ")
    .replace(/\s+/g, " ")
    .trim();
}
