import { describe, expect, it } from "vitest";
import { encodeHexKeyAsBase64 } from "../services/telegram-key";

describe("encodeHexKeyAsBase64", () => {
  it("encodes the exact 32-byte key as standard padded Base64", () => {
    expect(
      encodeHexKeyAsBase64("000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f"),
    ).toBe("AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=");
  });

  it("rejects malformed, incomplete, or oversized stored keys", () => {
    expect(() => encodeHexKeyAsBase64("xyz")).toThrow();
    expect(() => encodeHexKeyAsBase64("00".repeat(31))).toThrow();
    expect(() => encodeHexKeyAsBase64("00".repeat(33))).toThrow();
  });
});
