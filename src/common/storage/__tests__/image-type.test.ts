import { describe, expect, it } from "vitest";
import { detectImageType } from "../image-type.js";

const jpegStart = [0xff, 0xd8, 0xff];
const pngStart = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

describe("detectImageType", () => {
  it("recognises a JPEG by its first bytes", () => {
    expect(detectImageType(Buffer.from([...jpegStart, 0xe0, 1, 2]))).toStrictEqual({
      contentType: "image/jpeg",
      extension: "jpg",
    });
  });

  it("recognises a PNG by its first bytes", () => {
    expect(detectImageType(Buffer.from([...pngStart, 1, 2]))).toStrictEqual({
      contentType: "image/png",
      extension: "png",
    });
  });

  it.each([
    ["an HTML page", Buffer.from("<html><script>alert(1)</script></html>")],
    ["an SVG", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>')],
    ["a GIF", Buffer.from("GIF89a...")],
    ["an empty file", Buffer.alloc(0)],
    ["a JPEG start cut short", Buffer.from(jpegStart.slice(0, 2))],
    ["a PNG start cut short", Buffer.from(pngStart.slice(0, 7))],
    ["a PNG start that isn't at the beginning", Buffer.from([0, ...pngStart])],
  ])("refuses %s", (_name, file) => {
    expect(detectImageType(file)).toBeNull();
  });
});
