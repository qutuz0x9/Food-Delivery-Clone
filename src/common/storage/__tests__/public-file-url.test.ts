import { describe, expect, it, vi } from "vitest";
import { isExternalUrl, publicFileUrl, publicFileUrlOrNull } from "../public-file-url.js";

vi.mock("../../../config/public-files-env.js", () => ({
  publicFilesEnv: { STORAGE_PUBLIC_URL: "https://files.example.com/public" },
}));

describe("publicFileUrl", () => {
  it("puts the public address before a key", () => {
    expect(publicFileUrl("restaurants/1/logo/a.png")).toBe("https://files.example.com/public/restaurants/1/logo/a.png");
  });

  it.each(["https://images.example.com/logo.png", "http://images.example.com/logo.png"])(
    "returns the full URL %s unchanged",
    (url) => {
      expect(publicFileUrl(url)).toBe(url);
    },
  );
});

describe("publicFileUrlOrNull", () => {
  it("keeps null and builds the URL of a key", () => {
    expect(publicFileUrlOrNull(null)).toBeNull();
    expect(publicFileUrlOrNull("a.png")).toBe("https://files.example.com/public/a.png");
  });
});

describe("isExternalUrl", () => {
  it("is true for an http or https URL and false for a key", () => {
    expect(isExternalUrl("https://images.example.com/logo.png")).toBe(true);
    expect(isExternalUrl("http://images.example.com/logo.png")).toBe(true);
    expect(isExternalUrl("restaurants/1/logo/http.png")).toBe(false);
  });
});
