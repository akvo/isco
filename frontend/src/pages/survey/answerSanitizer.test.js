import { sanitizeAnswerValue } from "./answerSanitizer";

describe("sanitizeAnswerValue", () => {
  test("returns null for undefined or null", () => {
    expect(sanitizeAnswerValue(void 0)).toBeNull();
    expect(sanitizeAnswerValue(null)).toBeNull();
  });

  test("returns null for array containing only null or undefined", () => {
    expect(sanitizeAnswerValue([null])).toBeNull();
    expect(sanitizeAnswerValue([null, void 0])).toBeNull();
    expect(sanitizeAnswerValue([])).toBeNull();
  });

  test("strips null and undefined elements from mixed arrays", () => {
    expect(sanitizeAnswerValue([1, null, 2])).toEqual([1, 2]);
    expect(sanitizeAnswerValue(["Option 1", null, void 0])).toEqual([
      "Option 1",
    ]);
  });

  test("preserves falsy numeric zero as scalar and inside array", () => {
    expect(sanitizeAnswerValue(0)).toBe(0);
    expect(sanitizeAnswerValue([0])).toEqual([0]);
    expect(sanitizeAnswerValue([0, null])).toEqual([0]);
  });

  test("preserves scalar strings, booleans, and objects", () => {
    expect(sanitizeAnswerValue("hello")).toBe("hello");
    expect(sanitizeAnswerValue(false)).toBe(false);
    expect(sanitizeAnswerValue({ a: 1 })).toEqual({ a: 1 });
  });
});
