import { describe, expect, it } from "vitest";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function encodeBase32(bytes: Uint8Array) {
  let bits = 0; let value = 0; let output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { output += alphabet[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) output += alphabet[(value << (5 - bits)) & 31];
  return output.match(/.{1,4}/g)?.join("-") ?? output;
}
function normalizeCode(input: string) { return input.toUpperCase().replace(/[^A-Z2-9]/g, ""); }

describe("private recovery code format", () => {
  it("encodes 160 bits as 32 unambiguous Base32 characters", () => {
    const result = encodeBase32(Uint8Array.from({ length: 20 }, (_, i) => i));
    expect(normalizeCode(result)).toHaveLength(32);
    expect(result.split("-")).toHaveLength(8);
    expect(normalizeCode(result)).toMatch(/^[A-HJ-NP-Z2-9]{32}$/);
  });
  it("accepts codes copied with hyphens or spaces", () => {
    expect(normalizeCode("ABCD EFGH-JKLM")).toBe("ABCDEFGHJKLM");
  });
});
