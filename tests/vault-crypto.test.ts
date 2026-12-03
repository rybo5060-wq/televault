import { describe, expect, it } from "vitest";
import {
  decryptVaultData,
  encryptVaultData,
  isValidRecoveryCode,
  normalizeRecoveryCode,
  recoveryMarker,
} from "../services/vault-crypto";

const code = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const nonce = Uint8Array.from({ length: 24 }, (_, index) => index);

describe("vault encryption", () => {
  it("encrypts and decrypts a payload with the recovery code", () => {
    const plaintext = new TextEncoder().encode("private manifest");
    const encrypted = encryptVaultData(code, plaintext, nonce, "manifest");
    expect(encrypted).not.toEqual(plaintext);
    expect(decryptVaultData(code, encrypted, "manifest")).toEqual(plaintext);
  });

  it("rejects a wrong code, wrong purpose, and modified ciphertext", () => {
    const encrypted = encryptVaultData(code, new Uint8Array([1, 2, 3]), nonce, "file");
    expect(() => decryptVaultData(`${code.slice(0, -1)}2`, encrypted, "file")).toThrow();
    expect(() => decryptVaultData(code, encrypted, "manifest")).toThrow();
    const changed = encrypted.slice();
    changed[changed.length - 1] ^= 1;
    expect(() => decryptVaultData(code, changed, "file")).toThrow();
  });

  it("normalizes separators but rejects ambiguous characters and wrong lengths", () => {
    expect(normalizeRecoveryCode("abcd-efgh jklm")).toBe("ABCDEFGHJKLM");
    expect(isValidRecoveryCode(code)).toBe(true);
    expect(isValidRecoveryCode("I" + code.slice(1))).toBe(false);
    expect(isValidRecoveryCode(code.slice(1))).toBe(false);
  });

  it("derives a deterministic opaque marker without embedding the recovery code", () => {
    const marker = recoveryMarker(code);
    expect(marker).toMatch(/^TELEVAULT[0-9a-f]{64}$/);
    expect(marker).not.toContain(code);
    expect(recoveryMarker(code)).toBe(marker);
    expect(recoveryMarker(`${code.slice(0, -1)}2`)).not.toBe(marker);
  });
});
