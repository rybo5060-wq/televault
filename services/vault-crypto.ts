import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { bytesToHex, bytesToUtf8, utf8ToBytes } from "@noble/ciphers/utils.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";

const CODE_PATTERN = /^[A-HJ-NP-Z2-9]{32}$/;
const NONCE_LENGTH = 24;
const KEY_LENGTH = 32;
const KDF_SALT = utf8ToBytes("TeleVault recovery code v1");
const KDF_INFO = utf8ToBytes("XChaCha20-Poly1305 file and manifest key");

export function normalizeRecoveryCode(value: string) {
  return value.toUpperCase().replace(/[^A-Z2-9]/g, "");
}

export function isValidRecoveryCode(value: string) {
  return CODE_PATTERN.test(value);
}

function recoveryKey(code: string) {
  const normalized = normalizeRecoveryCode(code);
  if (!isValidRecoveryCode(normalized)) throw new Error("Le code privé est invalide.");
  return hkdf(sha256, utf8ToBytes(normalized), KDF_SALT, KDF_INFO, KEY_LENGTH);
}

export function recoveryMarker(code: string) {
  const normalized = normalizeRecoveryCode(code);
  if (!isValidRecoveryCode(normalized)) throw new Error("Le code privé est invalide.");
  const digest = sha256(utf8ToBytes(`televault-marker-v1:${normalized}`));
  return `TELEVAULT${bytesToHex(digest)}`;
}

export function encryptVaultData(code: string, plaintext: Uint8Array, nonce: Uint8Array, purpose: "file" | "manifest") {
  if (nonce.length !== NONCE_LENGTH) throw new Error("Nonce de chiffrement invalide.");
  const key = recoveryKey(code);
  const aad = utf8ToBytes(`televault:${purpose}:v1`);
  const ciphertext = xchacha20poly1305(key, nonce, aad).encrypt(plaintext);
  const result = new Uint8Array(nonce.length + ciphertext.length);
  result.set(nonce, 0);
  result.set(ciphertext, nonce.length);
  return result;
}

export function decryptVaultData(code: string, payload: Uint8Array, purpose: "file" | "manifest") {
  if (payload.length < NONCE_LENGTH + 16) throw new Error("Le fichier chiffré est incomplet.");
  const key = recoveryKey(code);
  const nonce = payload.slice(0, NONCE_LENGTH);
  const ciphertext = payload.slice(NONCE_LENGTH);
  const aad = utf8ToBytes(`televault:${purpose}:v1`);
  return xchacha20poly1305(key, nonce, aad).decrypt(ciphertext);
}

export function encodeVaultManifest(value: unknown) {
  return utf8ToBytes(JSON.stringify(value));
}

export function decodeVaultManifest(value: Uint8Array) {
  return JSON.parse(bytesToUtf8(value)) as unknown;
}
