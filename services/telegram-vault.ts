import * as Crypto from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { NativeEventEmitter, NativeModules, Platform } from "react-native";
import type { TdLibUpdateEvent } from "react-native-tdlib";
import { decryptVaultData, decodeVaultManifest, encryptVaultData, encodeVaultManifest, recoveryMarker } from "./vault-crypto";

const MAX_FILE_BYTES = 32 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 30_000;
const UPLOAD_TIMEOUT_MS = 15 * 60_000;
const MANIFEST_SUFFIX = "M";
let requestCounter = 0;

export type VaultFile = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: number;
  messageId: number;
};

type VaultManifest = { version: 1; revision: number; files: VaultFile[] };
type TdObject = Record<string, unknown>;
type ProgressCallback = (progress: number) => void;

function assertNativeClient() {
  if (Platform.OS === "web" || !NativeModules.TdLibModule) {
    throw new Error("Un build natif iOS ou Android est nécessaire pour utiliser le coffre Telegram.");
  }
}

async function getClient() {
  assertNativeClient();
  const module = await import("react-native-tdlib");
  return module.default;
}

function emitter() {
  assertNativeClient();
  return new NativeEventEmitter(NativeModules.TdLibModule);
}

function parseRaw(raw: string): TdObject | undefined {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === "object" && value !== null ? value as TdObject : undefined;
  } catch {
    return undefined;
  }
}

async function tdRequest<T extends TdObject>(method: string, params: TdObject = {}, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
  const client = await getClient();
  const extra = `televault-${++requestCounter}`;
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const finish = (operation: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      subscription.remove();
      operation();
    };
    const subscription = emitter().addListener("tdlib-update", (rawEvent: Object) => {
      const event = rawEvent as unknown as TdLibUpdateEvent;
      const response = parseRaw(event.raw);
      if (!response || response["@extra"] !== extra) return;
      if (response["@type"] === "error") {
        finish(() => reject(new Error(typeof response.message === "string" ? response.message : "La requête Telegram a échoué.")));
        return;
      }
      finish(() => resolve(response as T));
    });
    const timer = setTimeout(() => finish(() => reject(new Error("Telegram ne répond pas. Vérifie ta connexion et réessaie."))), timeoutMs);
    void client.td_json_client_send({ "@type": method, ...params, "@extra": extra }).catch((error: unknown) => {
      finish(() => reject(error instanceof Error ? error : new Error("Impossible d’envoyer la requête Telegram.")));
    });
  });
}

function textFromMessage(message: TdObject) {
  const content = message.content as TdObject | undefined;
  const text = content?.text as TdObject | undefined;
  const caption = content?.caption as TdObject | undefined;
  const formatted = (text ?? caption) as TdObject | undefined;
  return typeof formatted?.text === "string" ? formatted.text : "";
}

function messageDocumentFileId(message: TdObject) {
  const content = message.content as TdObject | undefined;
  const document = content?.document as TdObject | undefined;
  const file = document?.document as TdObject | undefined;
  return typeof file?.id === "number" ? file.id : undefined;
}

async function savedMessagesChatId() {
  const me = await tdRequest<TdObject>("getMe");
  if (typeof me.id !== "number") throw new Error("Telegram n’a pas retourné le compte connecté.");
  try {
    const chat = await tdRequest<TdObject>("getChat", { chat_id: me.id });
    if (typeof chat.id === "number") return chat.id;
  } catch {
    // On an account without a cached self-chat, ask TDLib to initialize Saved Messages.
  }
  const chat = await tdRequest<TdObject>("createPrivateChat", { user_id: me.id, force: false });
  if (typeof chat.id !== "number") throw new Error("Impossible d’ouvrir les messages enregistrés Telegram.");
  return chat.id;
}

async function findVaultMessages(chatId: number, code: string) {
  const marker = recoveryMarker(code);
  const result = await tdRequest<TdObject>("searchChatMessages", {
    chat_id: chatId,
    query: marker,
    sender_id: null,
    from_message_id: 0,
    offset: 0,
    limit: 100,
    filter: null,
    message_thread_id: 0,
    saved_messages_topic_id: 0,
  });
  const messages = Array.isArray(result.messages) ? result.messages.filter((value): value is TdObject => typeof value === "object" && value !== null) : [];
  return messages.filter((message) => textFromMessage(message).includes(marker));
}

async function decryptDocumentWithCode(fileId: number, code: string, purpose: "file" | "manifest") {
  const client = await getClient();
  const downloadedRaw = await client.downloadFile(fileId);
  const result = typeof downloadedRaw === "string" ? parseRaw(downloadedRaw) : parseRaw(downloadedRaw.raw);
  const file = result?.file as TdObject | undefined;
  const local = file?.local as TdObject | undefined;
  if (typeof local?.path !== "string" || local.is_downloading_completed !== true) {
    throw new Error("Le téléchargement Telegram ne s’est pas terminé correctement.");
  }
  const localFile = new File(local.path.startsWith("file://") ? local.path : `file://${local.path}`);
  return decryptVaultData(code, await localFile.bytes(), purpose);
}

function parseManifest(bytes: Uint8Array): VaultManifest {
  const value = decodeVaultManifest(bytes) as Partial<VaultManifest> | null;
  if (!value || value.version !== 1 || !Array.isArray(value.files) || !Number.isSafeInteger(value.revision)) {
    throw new Error("Le manifeste du coffre n’a pas le format attendu.");
  }
  const files = value.files.filter((file): file is VaultFile => Boolean(file)
    && typeof file.id === "string" && typeof file.name === "string"
    && typeof file.mimeType === "string" && Number.isFinite(file.size)
    && Number.isFinite(file.createdAt) && Number.isSafeInteger(file.messageId));
  if (files.length !== value.files.length) throw new Error("Le manifeste du coffre est incomplet.");
  return { version: 1, revision: value.revision as number, files };
}

async function findManifest(chatId: number, code: string) {
  const marker = recoveryMarker(code);
  const messages = await findVaultMessages(chatId, code);
  for (const message of messages) {
    if (!textFromMessage(message).includes(`${marker}${MANIFEST_SUFFIX}`)) continue;
    const fileId = messageDocumentFileId(message);
    if (fileId === undefined) continue;
    try {
      return {
        manifest: parseManifest(await decryptDocumentWithCode(fileId, code, "manifest")),
        messageId: typeof message.id === "number" ? message.id : undefined,
      };
    } catch {
      // Ignore unrelated/corrupt messages with the same opaque marker; try older versions.
    }
  }
  return undefined;
}

function createUploadWaiter(chatId: number, onProgress?: ProgressCallback) {
  let messageId: number | undefined;
  const queued: TdObject[] = [];
  let settled = false;
  let resolvePromise: (() => void) | undefined;
  let rejectPromise: ((error: Error) => void) | undefined;
  const promise = new Promise<void>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });
  void promise.catch(() => undefined);
  const timer = setTimeout(() => finish(new Error("L’envoi Telegram a expiré. Vérifie ta connexion avant de relancer.")), UPLOAD_TIMEOUT_MS);
  const subscription = emitter().addListener("tdlib-update", (rawEvent: Object) => {
    const event = rawEvent as unknown as TdLibUpdateEvent;
    const update = parseRaw(event.raw);
    if (!update) return;
    if (update["@type"] === "updateFile") {
      const file = update.file as TdObject | undefined;
      const local = file?.local as TdObject | undefined;
      if (typeof local?.size === "number" && local.size > 0 && typeof local.uploaded_size === "number") {
        onProgress?.(Math.min(99, Math.round((local.uploaded_size / local.size) * 100)));
      }
    }
    if (update["@type"] === "updateMessageSendSucceeded" || update["@type"] === "updateMessageSendFailed") {
      const message = update.message as TdObject | undefined;
      if (message?.chat_id !== chatId) return;
      if (messageId === undefined) queued.push(update);
      else handleTerminal(update);
    }
  });

  function handleTerminal(update: TdObject) {
    const message = update.message as TdObject | undefined;
    if (message?.chat_id !== chatId || (message.id !== messageId && update.old_message_id !== messageId)) return;
    if (update["@type"] === "updateMessageSendSucceeded") finish();
    else {
      const error = update.error as TdObject | undefined;
      finish(new Error(typeof error?.message === "string" ? error.message : "L’envoi Telegram a échoué."));
    }
  }

  function finish(error?: Error) {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    subscription.remove();
    if (error) rejectPromise?.(error);
    else resolvePromise?.();
  }

  return {
    promise,
    setMessageId(id: number) {
      messageId = id;
      for (const update of queued) handleTerminal(update);
      queued.length = 0;
    },
    cancel(error: Error) { finish(error); },
  };
}

async function sendEncryptedDocument(chatId: number, code: string, purpose: "file" | "manifest", plaintext: Uint8Array, caption: string, onProgress?: ProgressCallback) {
  const nonce = await Crypto.getRandomBytesAsync(24);
  const encrypted = encryptVaultData(code, plaintext, nonce, purpose);
  const tempName = `tvlt_${Array.from(await Crypto.getRandomBytesAsync(12), (byte) => byte.toString(16).padStart(2, "0")).join("")}.bin`;
  const temporaryFile = new File(Paths.cache, tempName);
  temporaryFile.create({ intermediates: true });
  await temporaryFile.write(encrypted);
  const path = decodeURIComponent(temporaryFile.uri.replace(/^file:\/\//, ""));
  const upload = createUploadWaiter(chatId, onProgress);
  try {
    const message = await tdRequest<TdObject>("sendMessage", {
      chat_id: chatId,
      message_thread_id: 0,
      reply_to: null,
      options: { "@type": "messageSendOptions", disable_notification: true },
      reply_markup: null,
      input_message_content: {
        "@type": "inputMessageDocument",
        document: { "@type": "inputFileLocal", path },
        thumbnail: null,
        disable_content_type_detection: true,
        caption: { "@type": "formattedText", text: caption, entities: [] },
      },
    });
    if (typeof message.id !== "number") throw new Error("Telegram n’a pas accepté le fichier.");
    upload.setMessageId(message.id);
    await upload.promise;
    return message.id;
  } catch (error) {
    upload.cancel(error instanceof Error ? error : new Error("L’envoi Telegram a échoué."));
    throw error;
  } finally {
    try { temporaryFile.delete(); } catch { /* cache cleanup is best effort */ }
  }
}

export async function ensureVault(code: string) {
  const chatId = await savedMessagesChatId();
  const current = await findManifest(chatId, code);
  if (current) return current.manifest;
  const manifest: VaultManifest = { version: 1, revision: 0, files: [] };
  const marker = recoveryMarker(code);
  await sendEncryptedDocument(chatId, code, "manifest", encodeVaultManifest(manifest), `${marker}${MANIFEST_SUFFIX}`);
  return manifest;
}

export async function listVaultFiles(code: string): Promise<VaultFile[]> {
  const chatId = await savedMessagesChatId();
  const result = await findManifest(chatId, code);
  if (!result) throw new Error("Coffre introuvable. Vérifie le code et le compte Telegram utilisé lors de la création.");
  return result.manifest.files.slice().sort((left, right) => right.createdAt - left.createdAt);
}

export async function uploadVaultFile(code: string, sourceUri: string, name: string, mimeType: string, onProgress?: ProgressCallback): Promise<VaultFile> {
  const source = new File(sourceUri);
  if (!source.exists) throw new Error("Le fichier sélectionné n’est plus accessible.");
  const info = source.info();
  if (typeof info.size === "number" && info.size > MAX_FILE_BYTES) throw new Error("Ce premier mode de sauvegarde est limité à 32 Mio par fichier.");
  const bytes = await source.bytes();
  const chatId = await savedMessagesChatId();
  const old = await findManifest(chatId, code);
  const manifest = old?.manifest ?? { version: 1 as const, revision: 0, files: [] };
  const id = Array.from(await Crypto.getRandomBytesAsync(16), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const marker = recoveryMarker(code);
  const messageId = await sendEncryptedDocument(chatId, code, "file", bytes, `${marker}${id}`, onProgress);
  const entry: VaultFile = { id, name: name.replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 180) || "Fichier", mimeType: mimeType || "application/octet-stream", size: bytes.length, createdAt: Date.now(), messageId };
  const next: VaultManifest = { version: 1, revision: manifest.revision + 1, files: [...manifest.files, entry] };
  await sendEncryptedDocument(chatId, code, "manifest", encodeVaultManifest(next), `${marker}${MANIFEST_SUFFIX}`);
  onProgress?.(100);
  return entry;
}

export async function downloadVaultFile(code: string, entry: VaultFile, destinationDirectoryUri?: string, onProgress?: ProgressCallback) {
  const chatId = await savedMessagesChatId();
  const messageResponse = await tdRequest<TdObject>("getMessage", { chat_id: chatId, message_id: entry.messageId });
  const fileId = messageDocumentFileId(messageResponse);
  if (fileId === undefined) throw new Error("Le fichier n’est plus disponible dans Telegram.");
  const plaintext = await decryptDocumentWithCode(fileId, code, "file");
  if (plaintext.length !== entry.size) throw new Error("La taille du fichier restauré ne correspond pas au manifeste.");
  const safeName = entry.name.replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 180) || "Fichier";
  const dir = destinationDirectoryUri ? new (await import("expo-file-system")).Directory(destinationDirectoryUri) : Paths.document;
  const target = new File(dir, `${Date.now()}_${safeName}`);
  target.create({ intermediates: true });
  await target.write(plaintext);
  onProgress?.(100);
  return target.uri;
}

export async function deleteVaultFile(code: string, entry: VaultFile) {
  const chatId = await savedMessagesChatId();
  const current = await findManifest(chatId, code);
  if (!current) throw new Error("Coffre introuvable.");
  const next: VaultManifest = {
    version: 1,
    revision: current.manifest.revision + 1,
    files: current.manifest.files.filter((file) => file.id !== entry.id),
  };
  const marker = recoveryMarker(code);
  await sendEncryptedDocument(chatId, code, "manifest", encodeVaultManifest(next), `${marker}${MANIFEST_SUFFIX}`);
  await tdRequest<TdObject>("deleteMessages", { chat_id: chatId, message_ids: [entry.messageId], revoke: true });
}
