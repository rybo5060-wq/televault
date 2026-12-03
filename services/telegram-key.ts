const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function encodeHexKeyAsBase64(hexKey: string) {
  if (!/^[0-9a-f]{64}$/i.test(hexKey)) {
    throw new Error("La clé locale de la base TDLib doit contenir 32 octets hexadécimaux.");
  }

  const bytes = hexKey.match(/.{2}/g)!.map((pair) => Number.parseInt(pair, 16));
  let encoded = "";

  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index];
    const second = bytes[index + 1];
    const third = bytes[index + 2];
    const chunk = (first << 16) | ((second ?? 0) << 8) | (third ?? 0);
    encoded += BASE64_ALPHABET[(chunk >> 18) & 0x3f];
    encoded += BASE64_ALPHABET[(chunk >> 12) & 0x3f];
    encoded += second === undefined ? "=" : BASE64_ALPHABET[(chunk >> 6) & 0x3f];
    encoded += third === undefined ? "=" : BASE64_ALPHABET[chunk & 0x3f];
  }

  return encoded;
}
