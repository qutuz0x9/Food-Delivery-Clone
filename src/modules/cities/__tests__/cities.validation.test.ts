import { describe, expect, it } from "vitest";
import { cityParamsSchema, createCitySchema, updateCitySchema } from "../cities.validation.js";

const fieldsOf = (result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }): string[] =>
  result.success ? [] : [...new Set(result.error?.issues.map((issue) => issue.path.join(".")) ?? [])];

describe("createCitySchema", () => {
  it("trims both fields and capitalizes the first letter of the name only", () => {
    expect(createCitySchema.safeParse({ name: "  new cairo ", country: " egypt " }).data).toStrictEqual({
      name: "New cairo",
      country: "egypt",
    });
  });

  it("keeps a name that already starts with a capital as it is", () => {
    expect(createCitySchema.safeParse({ name: "Sharm El Sheikh", country: "Egypt" }).data?.name).toBe(
      "Sharm El Sheikh",
    );
  });

  it("rejects a body with both fields missing", () => {
    expect(fieldsOf(createCitySchema.safeParse({})).sort()).toEqual(["country", "name"]);
  });

  it.each(["name", "country"])("accepts a 100-character %s and rejects 101, empty or blank", (field) => {
    const valid = { name: "Cairo", country: "Egypt" };
    expect(fieldsOf(createCitySchema.safeParse({ ...valid, [field]: "a".repeat(100) }))).toEqual([]);
    expect(fieldsOf(createCitySchema.safeParse({ ...valid, [field]: "a".repeat(101) }))).toEqual([field]);
    expect(fieldsOf(createCitySchema.safeParse({ ...valid, [field]: "" }))).toEqual([field]);
    expect(fieldsOf(createCitySchema.safeParse({ ...valid, [field]: "   " }))).toEqual([field]);
  });

  it.each(["Ca\u200Biro", "Ca\u0007iro", "Ca\u2028iro"])("rejects a name with an invisible character (%j)", (name) => {
    expect(fieldsOf(createCitySchema.safeParse({ name, country: "Egypt" }))).toEqual(["name"]);
  });

  it("rejects a name that isn't a string", () => {
    expect(fieldsOf(createCitySchema.safeParse({ name: 12, country: "Egypt" }))).toEqual(["name"]);
  });
});

describe("updateCitySchema", () => {
  it("rejects an empty body", () => {
    expect(fieldsOf(updateCitySchema.safeParse({}))).toEqual([""]);
  });

  it("rejects a body with only unknown fields, such as createdAt", () => {
    expect(fieldsOf(updateCitySchema.safeParse({ createdAt: "2020-01-01", id: "x" }))).toEqual([""]);
  });

  it.each(["yes", "false", 0, null])("rejects isActive that isn't true or false (%j)", (isActive) => {
    expect(fieldsOf(updateCitySchema.safeParse({ isActive }))).toEqual(["isActive"]);
  });

  it("accepts isActive alone and capitalizes a new name", () => {
    expect(updateCitySchema.safeParse({ isActive: false }).data).toStrictEqual({ isActive: false });
    expect(updateCitySchema.safeParse({ name: "giza" }).data).toStrictEqual({ name: "Giza" });
  });

  it("rejects a 101-character name", () => {
    expect(fieldsOf(updateCitySchema.safeParse({ name: "a".repeat(101) }))).toEqual(["name"]);
  });
});

describe("cityParamsSchema", () => {
  it("accepts a UUID and rejects anything else", () => {
    expect(fieldsOf(cityParamsSchema.safeParse({ cityId: "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21" }))).toEqual([]);
    expect(fieldsOf(cityParamsSchema.safeParse({ cityId: "cairo" }))).toEqual(["cityId"]);
  });
});
