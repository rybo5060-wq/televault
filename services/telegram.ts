import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { NativeEventEmitter, NativeModules, Platform } from "react-native";
import type { TdLibUpdateEvent } from "react-native-tdlib";
import {
  parseTelegramAuthorizationState,
  type TelegramAuthorizationState,
} from "./telegram-auth-state";
import { encodeHexKeyAsBase64 } from "./telegram-key";

export type AuthorizationStateListener = (state: TelegramAuthorizationState) => void;

const DATABASE_ENCRYPTION_KEY_STORAGE_KEY = "televault.telegram.database-key.v1";
const AUTHORIZATION_STATE_WAIT_ENCRYPTION_KEY = "authorizationStateWaitEncryptionKey";
const AUTHORIZATION_STATE_WAIT_TDLIB_PARAMETERS = "authorizationStateWaitTdlibParameters";
const START_TIMEOUT_MS = 30_000;
const AUTHORIZATION_STATE_TIMEOUT_MS = 15_000;

let databaseEncryptionKeyPromise: Promise<string> | null = null;
let startTelegramClientPromise: Promise<TelegramAuthorizationState> | null = null;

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

type NativeTdLib = Awaited<ReturnType<typeof loadNativeTdLib>>;

async function getDatabaseEncryptionKey() {
  if (!databaseEncryptionKeyPromise) {
    databaseEncryptionKeyPromise = (async () => {
      const savedKey = await SecureStore.getItemAsync(DATABASE_ENCRYPTION_KEY_STORAGE_KEY);
      if (savedKey !== null) return savedKey;

      const bytes = await Crypto.getRandomBytesAsync(32);
      const generatedKey = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
      await SecureStore.setItemAsync(DATABASE_ENCRYPTION_KEY_STORAGE_KEY, generatedKey, {
        requireAuthentication: false,
      });
      return generatedKey;
    })().catch((error: unknown) => {
      databaseEncryptionKeyPromise = null;
      throw error;
    });
  }
  return databaseEncryptionKeyPromise;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function waitForAuthorizationStateChange(
  TdLib: NativeTdLib,
  currentState: TelegramAuthorizationState,
  timeoutMs: number,
  timeoutMessage: string,
  beforeQuery?: () => Promise<void>,
) {
  return new Promise<TelegramAuthorizationState>((resolve, reject) => {
    const emitter = new NativeEventEmitter(NativeModules.TdLibModule);
    let subscription: { remove: () => void } | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let settled = false;

    const finish = (complete: () => void) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      subscription?.remove();
      complete();
    };

    subscription = emitter.addListener("tdlib-update", (rawEvent) => {
      const event = rawEvent as unknown as TdLibUpdateEvent;
      if (event.type !== "updateAuthorizationState") return;
      const state = parseTelegramAuthorizationState(event.raw);
      if (state && state !== currentState) finish(() => resolve(state));
    });

    timer = setTimeout(
      () => finish(() => reject(new Error(timeoutMessage))),
      timeoutMs,
    );

    void (async () => {
      try {
        await beforeQuery?.();
      } catch (error) {
        finish(() => reject(error));
        return;
      }
      if (settled) return;
      try {
        const rawState = await withTimeout(
          TdLib.getAuthorizationState(),
          5_000,
          "TDLib n’a pas retourné l’état courant de la connexion.",
        );
        const state = parseTelegramAuthorizationState(rawState);
        if (state && state !== currentState) finish(() => resolve(state));
      } catch {
        // Keep the update listener active until the bounded state timeout.
      }
    })();
  });
}

export function subscribeToTelegramAuthorization(listener: AuthorizationStateListener) {
  requireNativeTdLib();
  const emitter = new NativeEventEmitter(NativeModules.TdLibModule);
  const subscription = emitter.addListener("tdlib-update", (rawEvent) => {
    const event = rawEvent as unknown as TdLibUpdateEvent;
    if (event.type !== "updateAuthorizationState") return;
    const state = parseTelegramAuthorizationState(event.raw);
    if (!state) return;

    listener(state);
  });
  return () => subscription.remove();
}

export function startTelegramClient(apiId: string, apiHash: string) {
  if (startTelegramClientPromise) return startTelegramClientPromise;

  const pendingStart = startTelegramClientOnce(apiId, apiHash);
  const sharedStart = pendingStart.finally(() => {
    if (startTelegramClientPromise === sharedStart) startTelegramClientPromise = null;
  });
  startTelegramClientPromise = sharedStart;
  return sharedStart;
}

async function startTelegramClientOnce(apiId: string, apiHash: string) {
  const parsedApiId = Number(apiId);
  if (!Number.isSafeInteger(parsedApiId) || parsedApiId <= 0 || apiHash.length !== 32) {
    throw new Error("L’API ID ou l’API Hash est invalide.");
  }

  const TdLib = await loadNativeTdLib();
  const databaseEncryptionKey = await getDatabaseEncryptionKey();

  try {
    await withTimeout(
      TdLib.startTdLib({
        api_id: parsedApiId,
        api_hash: apiHash,
        database_encryption_key: encodeHexKeyAsBase64(databaseEncryptionKey),
        system_language_code: "fr",
        device_model: Platform.OS === "ios" ? "iPhone" : "Android",
        system_version: String(Platform.Version),
        application_version: "1.0.0",
      }),
      START_TIMEOUT_MS,
      "TDLib n’a pas répondu pendant l’initialisation. Appuie sur « Enregistrer et continuer » pour relancer la connexion.",
    );

    const rawState = await withTimeout(
      TdLib.getAuthorizationState(),
      5_000,
      "TDLib n’a pas retourné l’état de la connexion après son initialisation.",
    );
    let state = parseTelegramAuthorizationState(rawState);
    if (!state) throw new Error("TDLib n’a retourné aucun état d’autorisation.");

    if (state === AUTHORIZATION_STATE_WAIT_TDLIB_PARAMETERS) {
      state = await waitForAuthorizationStateChange(
        TdLib,
        state,
        AUTHORIZATION_STATE_TIMEOUT_MS,
        "TDLib n’a pas confirmé ses paramètres dans le délai prévu. La connexion a été arrêtée pour éviter un blocage.",
      );
    }
    if (state === AUTHORIZATION_STATE_WAIT_ENCRYPTION_KEY) {
      throw new Error(
        "TDLib attend encore une clé de base après l’envoi de ses paramètres. La tentative a été arrêtée pour éviter un blocage.",
      );
    }
    return state;
  } catch (error) {
    await TdLib.td_json_client_send({ "@type": "close" }).catch(() => undefined);
    throw error;
  }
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
