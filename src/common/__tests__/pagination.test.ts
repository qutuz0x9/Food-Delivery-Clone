import { describe, expect, it } from "vitest";
import { offsetOf, paginationQuerySchema, toPagination } from "../pagination.js";

describe("paginationQuerySchema", () => {
  it("defaults to page 1 and 20 items, and coerces numeric text", () => {
    expect(paginationQuerySchema.parse({})).toStrictEqual({ page: 1, limit: 20 });
    expect(paginationQuerySchema.parse({ page: "3", limit: "50" })).toStrictEqual({ page: 3, limit: 50 });
  });

  it.each([
    ["page", "0"],
    ["page", "-1"],
    ["page", "1.5"],
    ["page", "abc"],
    ["limit", "0"],
    ["limit", "101"],
    ["limit", "2.5"],
    ["limit", "abc"],
  ])("rejects %s=%s", (field, value) => {
    const result = paginationQuerySchema.safeParse({ [field]: value });

    expect(result.success ? [] : result.error.issues.map((issue) => issue.path.join("."))).toEqual([field]);
  });

  it("accepts limit 1 and 100", () => {
    expect(paginationQuerySchema.parse({ limit: "1" }).limit).toBe(1);
    expect(paginationQuerySchema.parse({ limit: "100" }).limit).toBe(100);
  });
});

describe("offsetOf", () => {
  it("skips the rows of the earlier pages", () => {
    expect(offsetOf({ page: 1, limit: 20 })).toBe(0);
    expect(offsetOf({ page: 3, limit: 20 })).toBe(40);
  });
});

describe("toPagination", () => {
  it.each([
    [0, 0],
    [20, 1],
    [21, 2],
    [57, 3],
  ])("counts %i items as %i pages of 20", (totalItems, totalPages) => {
    expect(toPagination({ page: 1, limit: 20 }, totalItems)).toStrictEqual({ page: 1, limit: 20, totalItems, totalPages });
  });
});
