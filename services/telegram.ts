import { NativeEventEmitter, NativeModules, Platform } from "react-native";
import type { TdLibUpdateEvent } from "react-native-tdlib";
import {
  parseTelegramAuthorizationState,
  type TelegramAuthorizationState,
} from "./telegram-auth-state";

export type AuthorizationStateListener = (state: TelegramAuthorizationState) => void;

function requireNativeTdLib() {
  if (Platform.OS === "web" || !NativeModules.TdLibModule) {
    throw new Error("La connexion Telegram nécessite un build natif iOS ou Android.");
  }
}

async function loadNativeTdLib() {
  requireNativeTdLib();
  const module = await import("react-native-tdlib");
  return module.default;
}

export function subscribeToTelegramAuthorization(listener: AuthorizationStateListener) {
  requireNativeTdLib();
  const emitter = new NativeEventEmitter(NativeModules.TdLibModule);
  const subscription = emitter.addListener("tdlib-update", (rawEvent) => {
    const event = rawEvent as unknown as TdLibUpdateEvent;
    if (event.type !== "updateAuthorizationState") return;
    const state = parseTelegramAuthorizationState(event.raw);
    if (state) listener(state);
  });
  return () => subscription.remove();
}

export async function startTelegramClient(apiId: string, apiHash: string) {
  const parsedApiId = Number(apiId);
  if (!Number.isSafeInteger(parsedApiId) || parsedApiId <= 0 || apiHash.length !== 32) {
    throw new Error("L’API ID ou l’API Hash est invalide.");
  }

  const TdLib = await loadNativeTdLib();
  await TdLib.startTdLib({
    api_id: parsedApiId,
    api_hash: apiHash,
    system_language_code: "fr",
    device_model: Platform.OS === "ios" ? "iPhone" : "Android",
    system_version: String(Platform.Version),
    application_version: "1.0.0",
  });

  const rawState = await TdLib.getAuthorizationState();
  return parseTelegramAuthorizationState(rawState);
}

export async function submitTelegramPhone(countryCode: string, phoneNumber: string) {
  if (!/^\+\d{1,4}$/.test(countryCode) || !/^\d{5,14}$/.test(phoneNumber)) {
    throw new Error("Vérifie l’indicatif et le numéro de téléphone.");
  }
  const TdLib = await loadNativeTdLib();
  await TdLib.login({ countrycode: countryCode, phoneNumber });
}

export async function submitTelegramCode(code: string) {
  const normalized = code.trim().replace(/\s+/g, "");
  if (!/^\d{4,8}$/.test(normalized)) throw new Error("Saisis le code reçu de Telegram.");
  const TdLib = await loadNativeTdLib();
  await TdLib.verifyPhoneNumber(normalized);
}

export async function submitTelegramPassword(password: string) {
  if (!password) throw new Error("Saisis ton mot de passe de vérification en deux étapes.");
  const TdLib = await loadNativeTdLib();
  await TdLib.verifyPassword(password);
}
