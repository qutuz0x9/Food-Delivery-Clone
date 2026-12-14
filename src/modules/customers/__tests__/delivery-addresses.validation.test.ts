import { describe, expect, it } from "vitest";
import {
  createDeliveryAddressSchema,
  deliveryAddressParamsSchema,
  updateDeliveryAddressSchema,
} from "../delivery-addresses.validation.js";

const failedFields = (body: unknown): string[] => {
  const result = updateDeliveryAddressSchema.safeParse(body);
  return result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
};

const requiredBody = {
  label: "Home",
  recipientName: "John Doe",
  phoneNumber: "+201234567890",
  streetAddress: "12 Nile Corniche St, Apt 5",
  cityId: "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21",
  latitude: 30.0444,
  longitude: 31.2357,
};

const failedCreateFields = (body: unknown): string[] => {
  const result = createDeliveryAddressSchema.safeParse(body);
  return result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
};

describe("createDeliveryAddressSchema", () => {
  it("accepts the required fields only and fills in the optional ones", () => {
    expect(createDeliveryAddressSchema.safeParse(requiredBody).data).toStrictEqual({
      ...requiredBody,
      state: null,
      postalCode: null,
      isDefault: false,
    });
  });

  it("keeps the optional fields that are sent and trims text", () => {
    const body = { ...requiredBody, label: "  Home ", state: "Cairo Governorate", postalCode: "11511", isDefault: true };

    expect(createDeliveryAddressSchema.safeParse(body).data).toStrictEqual({ ...body, label: "Home" });
  });

  it("accepts null for state and postalCode", () => {
    const result = createDeliveryAddressSchema.safeParse({ ...requiredBody, state: null, postalCode: null });

    expect(result.data).toMatchObject({ state: null, postalCode: null });
  });

  it("rejects an empty body on every required field", () => {
    expect(failedCreateFields({}).toSorted()).toStrictEqual(Object.keys(requiredBody).toSorted());
  });

  it.each(Object.keys(requiredBody))("rejects a body without %s", (field) => {
    const body = Object.fromEntries(Object.entries(requiredBody).filter(([key]) => key !== field));

    expect(failedCreateFields(body)).toStrictEqual([field]);
  });

  it.each([
    ["label", "a".repeat(51)],
    ["recipientName", "a".repeat(101)],
    ["phoneNumber", "01234567890"],
    ["streetAddress", "a".repeat(256)],
    ["cityId", "not-a-uuid"],
    ["state", ""],
    ["postalCode", "a".repeat(21)],
    ["latitude", -90.000001],
    ["longitude", 180.000001],
    ["isDefault", "yes"],
    ["isDefault", null],
  ])("rejects an invalid %s", (field, value) => {
    expect(failedCreateFields({ ...requiredBody, [field]: value })).toStrictEqual([field]);
  });

  it("drops fields a customer must never set", () => {
    const result = createDeliveryAddressSchema.safeParse({
      ...requiredBody,
      id: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
      customerId: "9b2d4f6a-1c3e-4a5b-8d7f-0e1a2b3c4d5e",
      createdAt: "2026-01-01 00:00:00",
    });

    expect(result.data).toStrictEqual({ ...requiredBody, state: null, postalCode: null, isDefault: false });
  });
});

describe("updateDeliveryAddressSchema", () => {
  it("accepts a body with one field and trims it", () => {
    const result = updateDeliveryAddressSchema.safeParse({ label: "  Home  " });

    expect(result.success).toBe(true);
    expect(result.data).toStrictEqual({ label: "Home" });
  });

  it("accepts every field together", () => {
    const body = {
      label: "Work",
      recipientName: "John Doe",
      phoneNumber: "+201234567890",
      streetAddress: "45 Tahrir Square",
      cityId: "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21",
      state: "Cairo Governorate",
      postalCode: "11511",
      latitude: 30.0444,
      longitude: 31.2357,
      isDefault: false,
    };

    expect(updateDeliveryAddressSchema.safeParse(body).data).toStrictEqual(body);
  });

  it("rejects an empty body", () => {
    expect(failedFields({})).toStrictEqual([""]);
  });

  it("drops fields a customer must never set and rejects a body left empty", () => {
    expect(failedFields({ customerId: "9b2d4f6a-1c3e-4a5b-8d7f-0e1a2b3c4d5e", id: "x" })).toStrictEqual([""]);
  });

  it("drops fields a customer must never set next to a valid one", () => {
    const result = updateDeliveryAddressSchema.safeParse({
      label: "Home",
      customerId: "9b2d4f6a-1c3e-4a5b-8d7f-0e1a2b3c4d5e",
      updatedAt: "2026-01-01 00:00:00",
    });

    expect(result.data).toStrictEqual({ label: "Home" });
  });

  it.each([
    ["label", 50],
    ["recipientName", 100],
    ["streetAddress", 255],
    ["state", 100],
    ["postalCode", 20],
  ])("accepts %s at 1 and %i characters", (field, max) => {
    expect(failedFields({ [field]: "a" })).toStrictEqual([]);
    expect(failedFields({ [field]: "a".repeat(max) })).toStrictEqual([]);
  });

  it.each([
    ["label", 50],
    ["recipientName", 100],
    ["streetAddress", 255],
    ["state", 100],
    ["postalCode", 20],
  ])("rejects %s over %i characters, empty, only spaces, with invisible characters or line separators", (field, max) => {
    expect(failedFields({ [field]: "a".repeat(max + 1) })).toStrictEqual([field]);
    expect(failedFields({ [field]: "" })).toStrictEqual([field]);
    expect(failedFields({ [field]: "   " })).toStrictEqual([field]);
    expect(failedFields({ [field]: "Ho\u200Bme" })).toStrictEqual([field]);
    expect(failedFields({ [field]: "Ho\u2028me" })).toStrictEqual([field]);
    expect(failedFields({ [field]: "Ho\u2029me" })).toStrictEqual([field]);
  });

  it.each(["state", "postalCode"])("accepts null for %s to clear it", (field) => {
    expect(updateDeliveryAddressSchema.safeParse({ [field]: null }).data).toStrictEqual({ [field]: null });
  });

  it.each([
    "label",
    "recipientName",
    "phoneNumber",
    "streetAddress",
    "cityId",
    "latitude",
    "longitude",
    "isDefault",
  ])("rejects null for %s", (field) => {
    expect(failedFields({ [field]: null })).toStrictEqual([field]);
  });

  it.each(["01234567890", "+0123456789", "+20123", "+2012345678901234", "+20 123 456 7890"])(
    "rejects the phone number %s",
    (phoneNumber) => {
      expect(failedFields({ phoneNumber })).toStrictEqual(["phoneNumber"]);
    },
  );

  it("trims the phone number before checking it", () => {
    expect(updateDeliveryAddressSchema.safeParse({ phoneNumber: " +201234567890 " }).data).toStrictEqual({
      phoneNumber: "+201234567890",
    });
  });

  it.each(["not-a-uuid", "", 42])("rejects the cityId %j", (cityId) => {
    expect(failedFields({ cityId })).toStrictEqual(["cityId"]);
  });

  it.each([
    ["latitude", -90, 90],
    ["longitude", -180, 180],
  ])("accepts %s at both ends of its range", (field, min, max) => {
    expect(failedFields({ [field]: min })).toStrictEqual([]);
    expect(failedFields({ [field]: max })).toStrictEqual([]);
  });

  it.each([
    ["latitude", -90.000001, 90.000001],
    ["longitude", -180.000001, 180.000001],
  ])("rejects %s just outside its range", (field, below, above) => {
    expect(failedFields({ [field]: below })).toStrictEqual([field]);
    expect(failedFields({ [field]: above })).toStrictEqual([field]);
  });

  it.each(["latitude", "longitude"])("rejects %s sent as text", (field) => {
    expect(failedFields({ [field]: "30.0444" })).toStrictEqual([field]);
  });

  it.each(["yes", "true", 1])("rejects isDefault %j", (isDefault) => {
    expect(failedFields({ isDefault })).toStrictEqual(["isDefault"]);
  });
});

describe("deliveryAddressParamsSchema", () => {
  it("accepts a UUID addressId", () => {
    const params = { addressId: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d" };

    expect(deliveryAddressParamsSchema.safeParse(params).data).toStrictEqual(params);
  });

  it.each(["123", "not-a-uuid", "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5"])("rejects the addressId %s", (addressId) => {
    const result = deliveryAddressParamsSchema.safeParse({ addressId });

    expect(result.error?.issues.map((issue) => issue.path.join("."))).toStrictEqual(["addressId"]);
  });
});
