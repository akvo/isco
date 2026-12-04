/**
 * Sanitize an answer value from AntD/akvo-react-form before sending to the API.
 * Strips null/undefined elements from array values (e.g. cascade, multiple_option, tree)
 * and normalizes empty arrays to null so AnswerDict validation never receives [null].
 */
export const sanitizeAnswerValue = (rawValue) => {
  if (typeof rawValue === "undefined" || rawValue === null) {
    return null;
  }
  if (Array.isArray(rawValue)) {
    const cleaned = rawValue.filter(
      (v) => v !== null && typeof v !== "undefined"
    );
    return cleaned.length > 0 ? cleaned : null;
  }
  return rawValue;
};
