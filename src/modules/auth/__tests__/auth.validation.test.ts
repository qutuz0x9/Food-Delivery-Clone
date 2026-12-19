import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROLE_NAMES } from "../auth.types.js";
import {
  accessTokenClaimsSchema,
  changePasswordSchema,
  loginAdminSchema,
  loginCustomerSchema,
  loginDriverSchema,
  loginRestaurantSchema,
  registerCustomerSchema,
  registerDriverSchema,
  registerRestaurantSchema,
} from "../auth.validation.js";

const valid = {
  email: "John@Example.com",
  password: "StrongPassword123!",
  firstName: "John",
  lastName: "Doe",
  phoneNumber: "+201234567890",
};

const failedFields = (body: unknown): string[] => {
  const result = registerCustomerSchema.safeParse(body);
  return result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
};

const emailOfLength = (length: number): string => {
  const local = "a".repeat(64);
  const labels = ["b".repeat(60), "c".repeat(60), "d".repeat(60)].join(".");
  const tld = "e".repeat(length - local.length - 1 - labels.length - 1);
  return `${local}@${labels}.${tld}`;
};

describe("registerCustomerSchema", () => {
  it("accepts a valid body", () => {
    expect(registerCustomerSchema.safeParse(valid).success).toBe(true);
  });

  it("trims email, names and phone number, and keeps the email's case", () => {
    const result = registerCustomerSchema.parse({
      ...valid,
      email: "  John@Example.com ",
      firstName: " John ",
      lastName: " Doe ",
      phoneNumber: " +201234567890 ",
    });
    expect(result).toEqual(valid);
  });

  it("does not trim the password", () => {
    expect(registerCustomerSchema.parse({ ...valid, password: " secret12 " }).password).toBe(" secret12 ");
  });

  it("rejects a body with every field missing", () => {
    expect(failedFields({}).sort()).toEqual(["email", "firstName", "lastName", "password", "phoneNumber"]);
  });

  it("rejects an invalid email", () => {
    expect(failedFields({ ...valid, email: "not-an-email" })).toEqual(["email"]);
  });

  it("accepts a 254-character email and rejects a 255-character one", () => {
    expect(failedFields({ ...valid, email: emailOfLength(254) })).toEqual([]);
    expect(failedFields({ ...valid, email: emailOfLength(255) })).toEqual(["email"]);
  });

  it("rejects a password shorter than 8 characters", () => {
    expect(failedFields({ ...valid, password: "Short1!" })).toEqual(["password"]);
    expect(failedFields({ ...valid, password: "Exactly8" })).toEqual([]);
  });

  it("rejects a password longer than 128 characters", () => {
    expect(failedFields({ ...valid, password: "a".repeat(128) })).toEqual([]);
    expect(failedFields({ ...valid, password: "a".repeat(129) })).toEqual(["password"]);
  });

  it("rejects a first or last name that is blank after trimming", () => {
    expect(failedFields({ ...valid, firstName: "   " })).toEqual(["firstName"]);
    expect(failedFields({ ...valid, lastName: "" })).toEqual(["lastName"]);
  });

  it("rejects a first or last name longer than 100 characters", () => {
    expect(failedFields({ ...valid, firstName: "a".repeat(100) })).toEqual([]);
    expect(failedFields({ ...valid, firstName: "a".repeat(101) })).toEqual(["firstName"]);
    expect(failedFields({ ...valid, lastName: "a".repeat(101) })).toEqual(["lastName"]);
  });

  it("rejects a phone number that is not E.164", () => {
    expect(failedFields({ ...valid, phoneNumber: "01234567890" })).toEqual(["phoneNumber"]);
    expect(failedFields({ ...valid, phoneNumber: "+01234567890" })).toEqual(["phoneNumber"]);
    expect(failedFields({ ...valid, phoneNumber: "+20 123 456 7890" })).toEqual(["phoneNumber"]);
    expect(failedFields({ ...valid, phoneNumber: "+1234567" })).toEqual(["phoneNumber"]);
    expect(failedFields({ ...valid, phoneNumber: "+1234567890123456" })).toEqual(["phoneNumber"]);
  });

  it("accepts phone numbers of 8 and 15 digits", () => {
    expect(failedFields({ ...valid, phoneNumber: "+12345678" })).toEqual([]);
    expect(failedFields({ ...valid, phoneNumber: "+123456789012345" })).toEqual([]);
  });
});

describe("loginCustomerSchema", () => {
  const validLogin = { email: "John@Example.com", password: "StrongPassword123!" };

  const failedLoginFields = (body: unknown): string[] => {
    const result = loginCustomerSchema.safeParse(body);
    return result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
  };

  it("accepts a valid body", () => {
    expect(loginCustomerSchema.safeParse(validLogin).success).toBe(true);
  });

  it("trims the email, keeps its case, and does not trim the password", () => {
    const result = loginCustomerSchema.parse({ email: "  John@Example.com ", password: " secret " });
    expect(result).toEqual({ email: "John@Example.com", password: " secret " });
  });

  it("rejects a body with both fields missing", () => {
    expect(failedLoginFields({}).sort()).toEqual(["email", "password"]);
  });

  it("rejects an invalid email", () => {
    expect(failedLoginFields({ ...validLogin, email: "not-an-email" })).toEqual(["email"]);
  });

  it("accepts a 254-character email and rejects a 255-character one", () => {
    expect(failedLoginFields({ ...validLogin, email: emailOfLength(254) })).toEqual([]);
    expect(failedLoginFields({ ...validLogin, email: emailOfLength(255) })).toEqual(["email"]);
  });

  it("rejects an empty password", () => {
    expect(failedLoginFields({ ...validLogin, password: "" })).toEqual(["password"]);
  });

  it("rejects a password longer than 128 characters", () => {
    expect(failedLoginFields({ ...validLogin, password: "a".repeat(128) })).toEqual([]);
    expect(failedLoginFields({ ...validLogin, password: "a".repeat(129) })).toEqual(["password"]);
  });

  it("has no strength rules: a short or simple password still reaches the password check", () => {
    expect(failedLoginFields({ ...validLogin, password: "password" })).toEqual([]);
    expect(failedLoginFields({ ...validLogin, password: "a" })).toEqual([]);
  });
});

describe("accessTokenClaimsSchema", () => {
  const sub = randomUUID();

  it("accepts a payload with a uuid sub and a known role, and keeps only those two claims", () => {
    const result = accessTokenClaimsSchema.safeParse({ sub, role: ROLE_NAMES.customer, iat: 1, exp: 2 });

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ sub, role: ROLE_NAMES.customer });
  });

  it.each(Object.values(ROLE_NAMES))("accepts the role %s", (role) => {
    expect(accessTokenClaimsSchema.safeParse({ sub, role }).success).toBe(true);
  });

  it.each([
    ["no sub", { role: ROLE_NAMES.customer }],
    ["a sub that is not a uuid", { sub: "user-1", role: ROLE_NAMES.customer }],
    ["a number as sub", { sub: 42, role: ROLE_NAMES.customer }],
    ["no role", { sub }],
    ["an unknown role", { sub, role: "SuperAdmin" }],
    ["a role in the wrong case", { sub, role: "customer" }],
    ["a number as role", { sub, role: 1 }],
  ])("rejects a payload with %s", (_case, payload) => {
    expect(accessTokenClaimsSchema.safeParse(payload).success).toBe(false);
  });

  it.each([["a string", "just-a-string"], ["null", null]])("rejects %s instead of an object", (_case, payload) => {
    expect(accessTokenClaimsSchema.safeParse(payload).success).toBe(false);
  });
});

describe("changePasswordSchema", () => {
  const validChange = {
    currentPassword: "StrongPassword123!",
    newPassword: "NewStrongPassword123!",
    confirmPassword: "NewStrongPassword123!",
  };

  it("accepts a valid body", () => {
    expect(changePasswordSchema.safeParse(validChange).success).toBe(true);
  });

  it("rejects a different confirmPassword on the confirmPassword field", () => {
    const result = changePasswordSchema.safeParse({ ...validChange, confirmPassword: "newStrongPassword123!" });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => ({ path: issue.path, message: issue.message }))).toStrictEqual([
      { path: ["confirmPassword"], message: "Passwords do not match" },
    ]);
  });
});

const validVehicle = {
  vehicleType: "motorcycle",
  brand: "Honda",
  model: "CB125",
  color: "Red",
  plateNumber: "ABC 1234",
  manufactureYear: 2021,
  insuranceExpiryDate: "2027-12-31",
};

const validDriver = {
  email: "Omar.Hassan@Example.com",
  password: "StrongPassword123!",
  phoneNumber: "+201001234567",
  firstName: "Omar",
  lastName: "Hassan",
  dateOfBirth: "1992-04-18",
  nationalId: "29204180101234",
  licenseNumber: "LIC-559213",
  licenseExpiryDate: "2027-08-30",
  workingCityId: "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21",
  vehicle: validVehicle,
};

const failedDriverFields = (body: unknown): string[] => {
  const result = registerDriverSchema.safeParse(body);
  return result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
};

const withVehicle = (changes: Record<string, unknown>) => ({ ...validDriver, vehicle: { ...validVehicle, ...changes } });

describe("registerDriverSchema", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-17T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("accepts a valid body", () => {
    expect(failedDriverFields(validDriver)).toEqual([]);
  });

  it("accepts a vehicle with only its required fields", () => {
    expect(failedDriverFields({ ...validDriver, vehicle: { vehicleType: "car", brand: "Kia", model: "Rio" } })).toEqual([]);
  });

  it("accepts null for every optional vehicle field", () => {
    const body = withVehicle({ color: null, plateNumber: null, manufactureYear: null, insuranceExpiryDate: null });

    expect(failedDriverFields(body)).toEqual([]);
  });

  it("trims the text fields, keeps the email's case and doesn't touch the password", () => {
    const result = registerDriverSchema.parse({
      ...validDriver,
      email: " Omar.Hassan@Example.com ",
      password: " StrongPassword123! ",
      firstName: " Omar ",
      nationalId: " 29204180101234 ",
      licenseNumber: " LIC-559213 ",
      vehicle: { ...validVehicle, brand: " Honda ", plateNumber: " ABC 1234 " },
    });

    expect(result).toStrictEqual({ ...validDriver, password: " StrongPassword123! " });
  });

  it("rejects a body with every field missing", () => {
    expect(failedDriverFields({}).sort()).toEqual([
      "dateOfBirth",
      "email",
      "firstName",
      "lastName",
      "licenseExpiryDate",
      "licenseNumber",
      "nationalId",
      "password",
      "phoneNumber",
      "vehicle",
      "workingCityId",
    ]);
  });

  it("rejects a vehicle with its required fields missing", () => {
    expect(failedDriverFields({ ...validDriver, vehicle: {} }).sort()).toEqual([
      "vehicle.brand",
      "vehicle.model",
      "vehicle.vehicleType",
    ]);
  });

  it("rejects an invalid email, phone number or password", () => {
    expect(failedDriverFields({ ...validDriver, email: "not-an-email" })).toEqual(["email"]);
    expect(failedDriverFields({ ...validDriver, phoneNumber: "01001234567" })).toEqual(["phoneNumber"]);
    expect(failedDriverFields({ ...validDriver, password: "Short1!" })).toEqual(["password"]);
  });

  it.each([
    ["firstName", 100],
    ["lastName", 100],
    ["nationalId", 30],
    ["licenseNumber", 50],
  ])("accepts %s at %i characters and rejects one more", (field, max) => {
    expect(failedDriverFields({ ...validDriver, [field]: "a".repeat(max) })).toEqual([]);
    expect(failedDriverFields({ ...validDriver, [field]: "a".repeat(max + 1) })).toEqual([field]);
  });

  it.each(["firstName", "lastName", "nationalId", "licenseNumber"])("rejects %s when blank after trimming", (field) => {
    expect(failedDriverFields({ ...validDriver, [field]: "   " })).toEqual([field]);
  });

  it.each([
    ["brand", 100],
    ["model", 100],
    ["color", 50],
    ["plateNumber", 30],
  ])("accepts vehicle.%s at %i characters and rejects one more", (field, max) => {
    expect(failedDriverFields(withVehicle({ [field]: "a".repeat(max) }))).toEqual([]);
    expect(failedDriverFields(withVehicle({ [field]: "a".repeat(max + 1) }))).toEqual([`vehicle.${field}`]);
  });

  it.each(["brand", "model", "color", "plateNumber"])("rejects vehicle.%s when blank after trimming", (field) => {
    expect(failedDriverFields(withVehicle({ [field]: "  " }))).toEqual([`vehicle.${field}`]);
  });

  it("rejects a vehicle type outside the contract's enum", () => {
    expect(failedDriverFields(withVehicle({ vehicleType: "boat" }))).toEqual(["vehicle.vehicleType"]);
  });

  it("accepts a manufacture year from 1900 to next year and rejects the years around them", () => {
    expect(failedDriverFields(withVehicle({ manufactureYear: 1900 }))).toEqual([]);
    expect(failedDriverFields(withVehicle({ manufactureYear: 2027 }))).toEqual([]);
    expect(failedDriverFields(withVehicle({ manufactureYear: 1899 }))).toEqual(["vehicle.manufactureYear"]);
    expect(failedDriverFields(withVehicle({ manufactureYear: 2028 }))).toEqual(["vehicle.manufactureYear"]);
  });

  it("rejects a manufacture year that isn't a whole number", () => {
    expect(failedDriverFields(withVehicle({ manufactureYear: 2020.5 }))).toEqual(["vehicle.manufactureYear"]);
    expect(failedDriverFields(withVehicle({ manufactureYear: "2020" }))).toEqual(["vehicle.manufactureYear"]);
  });

  it("accepts today as the date of birth and rejects tomorrow", () => {
    expect(failedDriverFields({ ...validDriver, dateOfBirth: "2026-12-17" })).toEqual([]);
    expect(failedDriverFields({ ...validDriver, dateOfBirth: "2026-12-18" })).toEqual(["dateOfBirth"]);
  });

  it("accepts an expired licence or insurance date, because the admin review decides", () => {
    const body = { ...withVehicle({ insuranceExpiryDate: "2020-01-01" }), licenseExpiryDate: "2020-01-01" };

    expect(failedDriverFields(body)).toEqual([]);
  });

  it.each(["dateOfBirth", "licenseExpiryDate"])("rejects %s when it isn't a real YYYY-MM-DD date", (field) => {
    expect(failedDriverFields({ ...validDriver, [field]: "2026-02-30" })).toEqual([field]);
    expect(failedDriverFields({ ...validDriver, [field]: "18/04/1992" })).toEqual([field]);
  });

  it("rejects an insurance expiry date that isn't a real YYYY-MM-DD date", () => {
    expect(failedDriverFields(withVehicle({ insuranceExpiryDate: "2027-13-01" }))).toEqual(["vehicle.insuranceExpiryDate"]);
  });

  it("rejects a working city id that isn't a UUID", () => {
    expect(failedDriverFields({ ...validDriver, workingCityId: "cairo" })).toEqual(["workingCityId"]);
  });
});

describe("loginDriverSchema", () => {
  it("accepts a valid body and trims the email", () => {
    expect(loginDriverSchema.parse({ email: " omar@example.com ", password: "x" })).toStrictEqual({
      email: "omar@example.com",
      password: "x",
    });
  });

  it("rejects a missing or empty password and an invalid email", () => {
    const result = loginDriverSchema.safeParse({ email: "nope", password: "" });

    expect(result.success ? [] : result.error.issues.map((issue) => issue.path.join(".")).sort()).toEqual([
      "email",
      "password",
    ]);
  });
});

const validBranch = {
  label: "Ramses Branch",
  cityId: "5e2a9c14-7b3d-4f68-8a01-9c4d6e8f0b21",
  street: "15 Ramses St",
  building: "Building 4",
  latitude: 30.0561,
  longitude: 31.2394,
};

const validRestaurant = {
  name: "Nile Grill House",
  email: "contact@nilegrill.example.com",
  password: "StrongPassword123!",
  phoneNumber: "+201234567890",
  description: "Authentic Egyptian grills and mezze.",
  branch: validBranch,
};

const failedRestaurantFields = (body: unknown): string[] => {
  const result = registerRestaurantSchema.safeParse(body);
  return result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
};

const withBranch = (changes: Record<string, unknown>) => ({ ...validRestaurant, branch: { ...validBranch, ...changes } });

describe("registerRestaurantSchema", () => {
  it("accepts a valid body", () => {
    expect(failedRestaurantFields(validRestaurant)).toEqual([]);
  });

  it("accepts a body without a description or a building, and null for both", () => {
    const { description: _description, ...withoutDescription } = validRestaurant;
    const { building: _building, ...branchWithoutBuilding } = validBranch;

    expect(failedRestaurantFields({ ...withoutDescription, branch: branchWithoutBuilding })).toEqual([]);
    expect(failedRestaurantFields({ ...withBranch({ building: null }), description: null })).toEqual([]);
  });

  it("trims the text fields, keeps the email's case and doesn't touch the password", () => {
    const result = registerRestaurantSchema.parse({
      ...validRestaurant,
      name: " Nile Grill House ",
      email: " Contact@NileGrill.example.com ",
      password: " StrongPassword123! ",
      branch: { ...validBranch, label: " Ramses Branch ", street: " 15 Ramses St " },
    });

    expect(result).toStrictEqual({
      ...validRestaurant,
      email: "Contact@NileGrill.example.com",
      password: " StrongPassword123! ",
    });
  });

  it("rejects a body with every field missing", () => {
    expect(failedRestaurantFields({}).sort()).toEqual(["branch", "email", "name", "password", "phoneNumber"]);
  });

  it("rejects a branch with its required fields missing", () => {
    expect(failedRestaurantFields({ ...validRestaurant, branch: {} }).sort()).toEqual([
      "branch.cityId",
      "branch.label",
      "branch.latitude",
      "branch.longitude",
      "branch.street",
    ]);
  });

  it("rejects an invalid email, phone number or password", () => {
    expect(failedRestaurantFields({ ...validRestaurant, email: "not-an-email" })).toEqual(["email"]);
    expect(failedRestaurantFields({ ...validRestaurant, phoneNumber: "01001234567" })).toEqual(["phoneNumber"]);
    expect(failedRestaurantFields({ ...validRestaurant, password: "Short1!" })).toEqual(["password"]);
  });

  it.each([
    ["name", 150],
    ["description", 1000],
  ])("accepts %s at %i characters and rejects one more", (field, max) => {
    expect(failedRestaurantFields({ ...validRestaurant, [field]: "a".repeat(max) })).toEqual([]);
    expect(failedRestaurantFields({ ...validRestaurant, [field]: "a".repeat(max + 1) })).toEqual([field]);
  });

  it.each([
    ["label", 100],
    ["street", 255],
    ["building", 100],
  ])("accepts branch.%s at %i characters and rejects one more", (field, max) => {
    expect(failedRestaurantFields(withBranch({ [field]: "a".repeat(max) }))).toEqual([]);
    expect(failedRestaurantFields(withBranch({ [field]: "a".repeat(max + 1) }))).toEqual([`branch.${field}`]);
  });

  it.each(["name", "description"])("rejects %s when blank after trimming", (field) => {
    expect(failedRestaurantFields({ ...validRestaurant, [field]: "   " })).toEqual([field]);
  });

  it.each(["label", "street", "building"])("rejects branch.%s when blank after trimming", (field) => {
    expect(failedRestaurantFields(withBranch({ [field]: "  " }))).toEqual([`branch.${field}`]);
  });

  it.each([
    ["name", "Nile\u202EGrill"],
    ["description", "Line one\nLine two"],
  ])("rejects %s with an invisible or control character", (field, value) => {
    expect(failedRestaurantFields({ ...validRestaurant, [field]: value })).toEqual([field]);
  });

  it("rejects branch.label with an invisible character", () => {
    expect(failedRestaurantFields(withBranch({ label: "Ramses\u200BBranch" }))).toEqual(["branch.label"]);
  });

  it.each([
    ["latitude", 90],
    ["longitude", 180],
  ])("accepts branch.%s at -%i and %i and rejects the values just past them", (field, limit) => {
    expect(failedRestaurantFields(withBranch({ [field]: -limit }))).toEqual([]);
    expect(failedRestaurantFields(withBranch({ [field]: limit }))).toEqual([]);
    expect(failedRestaurantFields(withBranch({ [field]: -limit - 0.000001 }))).toEqual([`branch.${field}`]);
    expect(failedRestaurantFields(withBranch({ [field]: limit + 0.000001 }))).toEqual([`branch.${field}`]);
  });

  it("rejects a coordinate sent as a string", () => {
    expect(failedRestaurantFields(withBranch({ latitude: "30.05" }))).toEqual(["branch.latitude"]);
  });

  it("rejects a branch city id that isn't a UUID", () => {
    expect(failedRestaurantFields(withBranch({ cityId: "cairo" }))).toEqual(["branch.cityId"]);
  });
});

describe("loginAdminSchema", () => {
  const validAdminLogin = { email: "nour.adel@example.com", password: "StrongPassword123!" };

  const failedAdminLoginFields = (body: unknown): string[] => {
    const result = loginAdminSchema.safeParse(body);
    return result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
  };

  it("trims the email, keeps its case and doesn't touch the password", () => {
    expect(loginAdminSchema.safeParse({ email: " Nour.Adel@Example.com ", password: " secret " }).data).toStrictEqual({
      email: "Nour.Adel@Example.com",
      password: " secret ",
    });
  });

  it("rejects a body with both fields missing", () => {
    expect(failedAdminLoginFields({}).sort()).toEqual(["email", "password"]);
  });

  it("rejects an invalid email", () => {
    expect(failedAdminLoginFields({ ...validAdminLogin, email: "not-an-email" })).toEqual(["email"]);
  });

  it("accepts a 254-character email and rejects a 255-character one", () => {
    expect(failedAdminLoginFields({ ...validAdminLogin, email: emailOfLength(254) })).toEqual([]);
    expect(failedAdminLoginFields({ ...validAdminLogin, email: emailOfLength(255) })).toEqual(["email"]);
  });

  it("rejects an empty password and accepts a 1-character one", () => {
    expect(failedAdminLoginFields({ ...validAdminLogin, password: "" })).toEqual(["password"]);
    expect(failedAdminLoginFields({ ...validAdminLogin, password: "a" })).toEqual([]);
  });

  it("accepts a 128-character password and rejects a 129-character one", () => {
    expect(failedAdminLoginFields({ ...validAdminLogin, password: "a".repeat(128) })).toEqual([]);
    expect(failedAdminLoginFields({ ...validAdminLogin, password: "a".repeat(129) })).toEqual(["password"]);
  });
});

describe("loginRestaurantSchema", () => {
  it("accepts a valid body and trims the email", () => {
    expect(loginRestaurantSchema.parse({ email: " contact@nilegrill.example.com ", password: "x" })).toStrictEqual({
      email: "contact@nilegrill.example.com",
      password: "x",
    });
  });

  it("rejects a missing or empty password and an invalid email", () => {
    const result = loginRestaurantSchema.safeParse({ email: "nope", password: "" });

    expect(result.success ? [] : result.error.issues.map((issue) => issue.path.join(".")).sort()).toEqual([
      "email",
      "password",
    ]);
  });
});
