import { describe, expect, it } from "vitest";
import { containsPattern, exactPattern } from "../like-pattern.js";

describe("exactPattern", () => {
  it("escapes %, _ and the backslash itself, and adds no wildcard", () => {
    expect(exactPattern("Cairo")).toBe("Cairo");
    expect(exactPattern("100%_a\\b")).toBe("100\\%\\_a\\\\b");
  });
});

describe("containsPattern", () => {
  it("escapes the text, then wraps it in % on both sides", () => {
    expect(containsPattern("nile")).toBe("%nile%");
    expect(containsPattern("50%")).toBe("%50\\%%");
  });
});
