// Reject control characters in user-provided labels and search text before
// they reach storage, logs, or UI. Printable Unicode remains supported.
export function hasControlCharacters(value) {
  return /[\u0000-\u001f\u007f]/.test(value);
}
