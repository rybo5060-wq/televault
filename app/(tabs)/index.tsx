import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import {
  Alert,
  ActivityIndicator,
  Platform,
  SafeAreaView,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SvgXml } from "react-native-svg";
import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import {
  startTelegramClient,
  submitTelegramCode,
  submitTelegramPassword,
  submitTelegramPhone,
  subscribeToTelegramAuthorization,
} from "@/services/telegram";
import { deleteVaultFile, downloadVaultFile, ensureVault, listVaultFiles, uploadVaultFile, type VaultFile } from "@/services/telegram-vault";
import { isValidRecoveryCode } from "@/services/vault-crypto";

const CODE_KEY = "televault.recovery-code.v1";
const API_ID_KEY = "televault.telegram.api-id";
const API_HASH_KEY = "televault.telegram.api-hash";
const API_START_PENDING_KEY = "televault.telegram.start-pending";
const API_START_BLOCKED_KEY = "televault.telegram.start-blocked";
const STABLE_TELEGRAM_STATES = new Set([
  "authorizationStateWaitPhoneNumber",
  "authorizationStateWaitCode",
  "authorizationStateWaitPassword",
  "authorizationStateWaitOtherDeviceConfirmation",
  "authorizationStateWaitRegistration",
  "authorizationStateWaitEmailAddress",
  "authorizationStateWaitEmailCode",
  "authorizationStateReady",
]);
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
type Screen = "welcome" | "create" | "restore" | "home" | "files" | "telegram" | "locked";

async function clearTelegramStartGuard() {
  await Promise.all([
    SecureStore.deleteItemAsync(API_START_PENDING_KEY),
    SecureStore.deleteItemAsync(API_START_BLOCKED_KEY),
  ]);
}

async function blockTelegramAutoStart() {
  await SecureStore.setItemAsync(API_START_BLOCKED_KEY, "true");
  await SecureStore.deleteItemAsync(API_START_PENDING_KEY);
}

function encodeBase32(bytes: Uint8Array) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += ALPHABET[(value << (5 - bits)) & 31];
  return output.match(/.{1,4}/g)?.join("-") ?? output;
}

function normalizeCode(value: string) {
  return value.toUpperCase().replace(/[^A-Z2-9]/g, "");
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

async function saveSecret(key: string, value: string) {
  if (Platform.OS === "web") {
    throw new Error("Le stockage sécurisé est disponible dans le build mobile, pas dans l’aperçu web.");
  }
  await SecureStore.setItemAsync(key, value, { requireAuthentication: false });
}

export default function HomeScreen() {
  const [screen, setScreen] = useState<Screen>("welcome");
  const [code, setCode] = useState("");
  const [inputCode, setInputCode] = useState("");
  const [saved, setSaved] = useState(false);
  const [qrXml, setQrXml] = useState("");
  const [apiId, setApiId] = useState("");
  const [apiHash, setApiHash] = useState("");
  const [countryCode, setCountryCode] = useState("+33");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [telegramCode, setTelegramCode] = useState("");
  const [telegramPassword, setTelegramPassword] = useState("");
  const [authState, setAuthState] = useState("");
  const [busy, setBusy] = useState(false);
  const [telegramStarted, setTelegramStarted] = useState(false);
  const [telegramConnected, setTelegramConnected] = useState(false);
  const [error, setError] = useState("");
  const [files, setFiles] = useState<VaultFile[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [pendingVaultAction, setPendingVaultAction] = useState<{ kind: "create" | "restore"; code: string } | null>(null);

  useEffect(() => {
    if (!code) return;
    QRCode.toString(code, {
      type: "svg",
      margin: 1,
      color: { dark: "#171429", light: "#FFFFFF" },
    })
      .then(setQrXml)
      .catch(() => setQrXml(""));
  }, [code]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    try {
      return subscribeToTelegramAuthorization((state) => {
        setAuthState(state);
        if (STABLE_TELEGRAM_STATES.has(state)) {
          void clearTelegramStartGuard().catch(() => undefined);
        } else if (state === "authorizationStateClosed") {
          void blockTelegramAutoStart().catch(() => undefined);
          setTelegramStarted(false);
        }
        const connected = state === "authorizationStateReady";
        setTelegramConnected(connected);
        if (connected) {
          setError("");
          const pending = pendingVaultAction;
          setPendingVaultAction(null);
          const codeToUse = pending?.code ?? code;
          if (pending || codeToUse) {
            setBusy(true);
            void (async () => {
              try {
                if (pending?.kind === "create") await ensureVault(codeToUse);
                const loadedFiles = await listVaultFiles(codeToUse);
                await saveSecret(CODE_KEY, codeToUse);
                setCode(codeToUse);
                setFiles(loadedFiles);
                setScreen("home");
              } catch (e) {
                setError(errorMessage(e, "Impossible d’ouvrir le coffre Telegram."));
                setScreen(pending?.kind === "restore" ? "restore" : "welcome");
              } finally {
                setBusy(false);
              }
            })();
          } else {
            setScreen("welcome");
          }
        }
      });
    } catch {
      // The native module is absent in Expo Web/Go; native builds register it through autolinking.
      return undefined;
    }
  }, [code, pendingVaultAction]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    let cancelled = false;
    void SecureStore.getItemAsync(CODE_KEY).then((stored) => {
      if (!cancelled && stored && isValidRecoveryCode(stored)) setScreen("locked");
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (Platform.OS === "web") return;
    let cancelled = false;
    void (async () => {
      try {
        const [storedId, storedHash, pendingStart, startBlocked] = await Promise.all([
          SecureStore.getItemAsync(API_ID_KEY),
          SecureStore.getItemAsync(API_HASH_KEY),
          SecureStore.getItemAsync(API_START_PENDING_KEY),
          SecureStore.getItemAsync(API_START_BLOCKED_KEY),
        ]);
        if (cancelled) return;
        if (storedId) setApiId(storedId);
        if (storedHash) setApiHash(storedHash);
        if (!storedId || !storedHash) return;
        if (pendingStart === "true") await blockTelegramAutoStart();
        if (pendingStart === "true" || startBlocked === "true") {
          if (!cancelled) {
            setError(
              "La dernière tentative de connexion Telegram a été interrompue. Les identifiants restent enregistrés ; appuie sur « Enregistrer et continuer » pour réessayer.",
            );
          }
          return;
        }
        await SecureStore.setItemAsync(API_START_PENDING_KEY, "true");
        const state = await startTelegramClient(storedId, storedHash);
        if (state && STABLE_TELEGRAM_STATES.has(state)) {
          await clearTelegramStartGuard();
        } else if (state === "authorizationStateClosed") {
          await blockTelegramAutoStart();
        }
        if (cancelled) return;
        setTelegramStarted(true);
        if (state) {
          setAuthState(state);
          setTelegramConnected(state === "authorizationStateReady");
          if (state === "authorizationStateReady") setScreen("welcome");
          if (state === "authorizationStateClosed") setTelegramStarted(false);
        }
      } catch {
        await blockTelegramAutoStart().catch(() => undefined);
        if (!cancelled)
          setError(
            "La session Telegram enregistrée n’a pas pu démarrer. Vérifie les paramètres de connexion avant de réessayer.",
          );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const createCode = async () => {
    setBusy(true);
    setError("");
    try {
      const bytes = await Crypto.getRandomBytesAsync(20);
      setCode(encodeBase32(bytes));
      setSaved(false);
      setScreen("create");
    } catch {
      setError("Impossible de créer un code sûr sur cet appareil.");
    } finally {
      setBusy(false);
    }
  };

  const enterWithCode = () => {
    const normalized = normalizeCode(inputCode);
    if (!isValidRecoveryCode(normalized)) {
      setError("Vérifie le format de ton code privé.");
      return;
    }
    setError("");
    setPendingVaultAction({ kind: "restore", code: normalized });
    if (telegramConnected) {
      setBusy(true);
      void listVaultFiles(normalized).then(async (loaded) => {
        await saveSecret(CODE_KEY, normalized);
        setCode(normalized); setFiles(loaded); setInputCode(""); setScreen("home");
      }).catch((e) => setError(errorMessage(e, "Impossible de restaurer le coffre."))).finally(() => { setPendingVaultAction(null); setBusy(false); });
    } else setScreen("telegram");
  };

  const unlockLocalCode = async () => {
    const normalized = normalizeCode(inputCode);
    if (normalized.length !== 32) {
      setError("Vérifie le format de ton code privé.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (!telegramConnected) {
        setPendingVaultAction({ kind: "restore", code: normalized });
        setScreen("telegram");
        return;
      }
      const loaded = await listVaultFiles(normalized);
      await saveSecret(CODE_KEY, normalized);
      setFiles(loaded); setCode(normalized); setInputCode(""); setScreen("home");
    } catch {
      setError("Impossible de vérifier le code sur cet appareil.");
    } finally {
      setBusy(false);
    }
  };

  const confirmCreate = async () => {
    if (!saved) return;
    setError("");
    const normalized = normalizeCode(code);
    setPendingVaultAction({ kind: "create", code: normalized });
    if (telegramConnected) {
      setBusy(true);
      void ensureVault(normalized).then(async () => {
        await saveSecret(CODE_KEY, normalized); setCode(normalized); setFiles(await listVaultFiles(normalized)); setScreen("home");
      }).catch((e) => setError(errorMessage(e, "Impossible de créer le coffre."))).finally(() => { setPendingVaultAction(null); setBusy(false); });
    } else setScreen("telegram");
  };

  const pickAndUpload = async () => {
    if (!code) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: true });
      if (result.canceled) return;
      setBusy(true); setError("");
      for (const asset of result.assets) {
        setUploadProgress(0);
        await uploadVaultFile(code, asset.uri, asset.name, asset.mimeType ?? "application/octet-stream", setUploadProgress);
      }
      setFiles(await listVaultFiles(code));
    } catch (e) { setError(errorMessage(e, "Échec du transfert.")); }
    finally { setBusy(false); setUploadProgress(null); }
  };

  const refreshFiles = async () => {
    if (!code) return;
    setBusy(true); setError("");
    try { setFiles(await listVaultFiles(code)); }
    catch (e) { setError(errorMessage(e, "Impossible de lire les fichiers.")); }
    finally { setBusy(false); }
  };

  const restoreFile = async (entry: VaultFile) => {
    if (!code) return;
    setBusy(true); setError("");
    try {
      const uri = await downloadVaultFile(code, entry);
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: entry.mimeType, dialogTitle: entry.name });
      else setError("Fichier restauré dans le stockage de l’application, mais le partage n’est pas disponible.");
    } catch (e) { setError(errorMessage(e, "Impossible de restaurer le fichier.")); }
    finally { setBusy(false); }
  };

  const removeFile = async (entry: VaultFile) => {
    if (!code) return;
    const performDelete = async () => {
      setBusy(true); setError("");
      try { await deleteVaultFile(code, entry); setFiles(await listVaultFiles(code)); }
      catch (e) { setError(errorMessage(e, "Impossible de supprimer le fichier.")); }
      finally { setBusy(false); }
    };
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && window.confirm(`Supprimer « ${entry.name} » du coffre ?`)) await performDelete();
    } else {
      Alert.alert("Supprimer le fichier ?", `« ${entry.name} » sera retiré du coffre.`, [
        { text: "Annuler", style: "cancel" },
        { text: "Supprimer", style: "destructive", onPress: () => void performDelete() },
      ]);
    }
  };

  const storeTelegramCredentials = async () => {
    if (!/^\d+$/.test(apiId.trim()) || apiHash.trim().length !== 32) {
      setError("Saisis un API ID numérique et un API Hash de 32 caractères.");
      return;
    }
    if (Platform.OS === "web") {
      setError("La connexion Telegram nécessite le build natif iOS ou Android.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await SecureStore.setItemAsync(API_START_PENDING_KEY, "true");
      await SecureStore.setItemAsync(API_ID_KEY, apiId.trim());
      await SecureStore.setItemAsync(API_HASH_KEY, apiHash.trim());
      await SecureStore.deleteItemAsync(API_START_BLOCKED_KEY);
      const state = await startTelegramClient(apiId.trim(), apiHash.trim());
      if (state && STABLE_TELEGRAM_STATES.has(state)) {
        await clearTelegramStartGuard();
      } else if (state === "authorizationStateClosed") {
        await blockTelegramAutoStart();
      }
      setTelegramStarted(true);
      if (state) {
        setAuthState(state);
        setTelegramConnected(state === "authorizationStateReady");
        if (state === "authorizationStateReady") setScreen("welcome");
        if (state === "authorizationStateClosed") setTelegramStarted(false);
      }
    } catch (e) {
      await blockTelegramAutoStart().catch(() => undefined);
      setError(errorMessage(e, "Impossible de démarrer TDLib."));
    } finally {
      setBusy(false);
    }
  };

  const runTelegramStep = async (operation: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await operation();
    } catch (e) {
      setError(errorMessage(e, "La demande Telegram n’a pas abouti."));
    } finally {
      setBusy(false);
    }
  };

  const lock = () => {
    setCode("");
    setInputCode("");
    setScreen("locked");
  };

  const shareCode = async () => {
    if (!code) return;
    await Share.share({ message: code.match(/.{1,4}/g)?.join("-") ?? code });
  };

  const button = (label: string, onPress: () => void, secondary = false, disabled = false) => (
    <TouchableOpacity
      accessibilityRole="button"
      disabled={disabled || busy}
      onPress={onPress}
      style={[styles.button, secondary && styles.secondaryButton, (disabled || busy) && styles.disabled]}
    >
      {busy && !secondary ? (
        <ActivityIndicator color="#FFFFFF" />
      ) : (
        <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text>
      )}
    </TouchableOpacity>
  );

  const stateLabel: Record<string, string> = {
    authorizationStateWaitTdlibParameters: "Préparation de la connexion sécurisée…",
    authorizationStateWaitEncryptionKey: "Initialisation du stockage Telegram…",
    authorizationStateWaitPhoneNumber: "Saisis ton numéro pour recevoir un code Telegram.",
    authorizationStateWaitCode: "Saisis le code de connexion envoyé par Telegram.",
    authorizationStateWaitPassword: "Ton compte demande le mot de passe de vérification en deux étapes.",
    authorizationStateWaitOtherDeviceConfirmation: "Confirme la connexion depuis Telegram sur ton autre appareil.",
    authorizationStateWaitRegistration: "Telegram demande une étape d’inscription qui n’est pas encore prise en charge.",
    authorizationStateWaitEmailAddress: "Cette méthode d’authentification par courriel n’est pas encore prise en charge.",
    authorizationStateWaitEmailCode: "Cette vérification par courriel n’est pas encore prise en charge.",
    authorizationStateReady: "Compte Telegram connecté sur cet appareil.",
    authorizationStateClosed: "La session Telegram est fermée. Relance la connexion.",
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <View style={styles.brand}>
          <View style={styles.mark}><Text style={styles.markText}>◈</Text></View>
          <Text style={styles.brandName}>televault</Text>
        </View>
        {screen === "welcome" && <>
          <Text style={styles.eyebrow}>TON ESPACE PERSONNEL</Text>
          <Text style={styles.title}>Tes fichiers,{"\n"}à l’abri des regards.</Text>
          <Text style={styles.body}>Un code privé pour définir ton disque. Pas de liste publique, pas de compte TeleVault.</Text>
          <View style={styles.spacer} />
          {button("Créer un nouveau disque", createCode)}
          {button("Restaurer un disque existant", () => { setError(""); setScreen("restore"); }, true)}
          <Text style={styles.note}>Un compte Telegram sera nécessaire pour synchroniser ou restaurer tes fichiers.</Text>
        </>}
        {screen === "create" && <>
          <Text style={styles.eyebrow}>GARDE CE CODE EN SÉCURITÉ</Text>
          <Text style={styles.title}>Ton code privé est prêt.</Text>
          <Text style={styles.body}>Ce code est la clé de récupération. Si tu le perds, l’accès sera impossible. Les fichiers seront chiffrés avant leur envoi vers tes messages enregistrés Telegram.</Text>
          <View style={styles.codeCard}><Text selectable style={styles.code}>{code.match(/.{1,4}/g)?.join("-")}</Text></View>
          {qrXml ? <View style={styles.qrBox}><SvgXml xml={qrXml} width={148} height={148} /></View> : null}
          {button("Partager mon code", shareCode, true)}
          <TouchableOpacity style={styles.checkRow} onPress={() => setSaved(!saved)} accessibilityRole="checkbox" accessibilityState={{ checked: saved }}>
            <View style={[styles.checkbox, saved && styles.checked]}>{saved ? <Text style={styles.checkMark}>✓</Text> : null}</View>
            <Text style={styles.checkText}>J’ai bien sauvegardé mon code</Text>
          </TouchableOpacity>
          {button("Continuer", confirmCreate, false, !saved)}
          {button("Retour", () => setScreen("welcome"), true)}
        </>}
        {screen === "restore" && <>
          <Text style={styles.eyebrow}>RESTAURER</Text><Text style={styles.title}>Entre ton code privé.</Text>
          <Text style={styles.body}>Saisis les 32 caractères de ton code. Les tirets et espaces sont facultatifs.</Text>
          <TextInput value={inputCode} onChangeText={setInputCode} autoCapitalize="characters" autoCorrect={false} placeholder="ABCD-EFGH-…" placeholderTextColor="#9895A4" style={styles.input} accessibilityLabel="Code privé" />
          {button("Déverrouiller mon disque", enterWithCode)}
          {button("Retour", () => { setError(""); setScreen("welcome"); }, true)}
        </>}
        {screen === "home" && <>
          <Text style={styles.eyebrow}>DISQUE PRIVÉ</Text><Text style={styles.title}>Ton espace est prêt.</Text>
          <Text style={styles.body}>{telegramConnected ? `Telegram est connecté. ${files.length} fichier${files.length === 1 ? "" : "s"} dans ce coffre.` : "Connecte le compte Telegram associé au coffre pour accéder à tes fichiers."}</Text>
          {uploadProgress !== null ? <Text style={styles.authStatus}>Envoi en cours : {uploadProgress}%</Text> : null}
          {button("Envoyer des fichiers", () => void pickAndUpload(), false, !telegramConnected)}
          {button("Voir mes fichiers", () => { setScreen("files"); void refreshFiles(); }, true, !telegramConnected)}
          {button("Restaurer", () => { setError(""); setScreen("restore"); }, true)}
          {button("Verrouiller / changer de disque", lock, true)}
          {button(telegramConnected ? "Compte Telegram connecté" : "Configurer Telegram", () => { setError(""); setScreen("telegram"); }, true)}
        </>}
        {screen === "files" && <>
          <Text style={styles.eyebrow}>COFFRE CHIFFRÉ</Text><Text style={styles.title}>Tes fichiers.</Text>
          {button("Actualiser", () => void refreshFiles(), true)}
          {files.length === 0 ? <Text style={styles.body}>Aucun fichier dans ce coffre.</Text> : files.map((entry) => <View key={entry.id} style={styles.fileCard}>
            <Text style={styles.fileName}>{entry.name}</Text>
            <Text style={styles.fileMeta}>{(entry.size / 1024 / 1024).toFixed(2)} Mio · {entry.mimeType}</Text>
            {button("Restaurer / partager", () => void restoreFile(entry))}
            {button("Supprimer du coffre", () => void removeFile(entry), true)}
          </View>)}
          {button("Retour au coffre", () => setScreen("home"), true)}
        </>}
        {screen === "telegram" && <>
          <Text style={styles.eyebrow}>CONNEXION SÉCURISÉE</Text><Text style={styles.title}>Relie ton compte Telegram.</Text>
          <Text style={styles.body}>La connexion utilise le client Telegram natif TDLib. L’API ID et l’API Hash sont conservés sur cet appareil ; un binaire distribué peut toutefois être inspecté. Ne mets jamais ces valeurs dans Git, les logs ou des captures.</Text>
          {!telegramStarted && <>
            <TextInput value={apiId} onChangeText={setApiId} keyboardType="number-pad" placeholder="API ID" placeholderTextColor="#9895A4" style={styles.input} accessibilityLabel="API ID de l’application Telegram" />
            <TextInput value={apiHash} onChangeText={setApiHash} autoCapitalize="none" autoCorrect={false} secureTextEntry placeholder="API Hash (32 caractères)" placeholderTextColor="#9895A4" style={styles.input} accessibilityLabel="API Hash de l’application Telegram" />
            {button("Enregistrer et continuer", storeTelegramCredentials)}
          </>}
          {telegramStarted && <>
            <Text style={styles.authStatus}>{stateLabel[authState] ?? "Connexion Telegram en cours…"}</Text>
            {authState === "authorizationStateWaitPhoneNumber" && <>
              <View style={styles.phoneRow}>
                <TextInput value={countryCode} onChangeText={setCountryCode} keyboardType="phone-pad" placeholder="+33" placeholderTextColor="#9895A4" style={[styles.input, styles.countryInput]} accessibilityLabel="Indicatif pays" />
                <TextInput value={phoneNumber} onChangeText={setPhoneNumber} keyboardType="phone-pad" placeholder="Numéro de téléphone" placeholderTextColor="#9895A4" style={[styles.input, styles.phoneInput]} accessibilityLabel="Numéro de téléphone" />
              </View>
              {button("Envoyer le code Telegram", () => void runTelegramStep(() => submitTelegramPhone(countryCode, phoneNumber)))}
            </>}
            {authState === "authorizationStateWaitCode" && <>
              <TextInput value={telegramCode} onChangeText={setTelegramCode} keyboardType="number-pad" autoComplete="one-time-code" placeholder="Code de connexion" placeholderTextColor="#9895A4" style={styles.input} accessibilityLabel="Code reçu de Telegram" />
              {button("Vérifier le code", () => void runTelegramStep(() => submitTelegramCode(telegramCode)))}
            </>}
            {authState === "authorizationStateWaitPassword" && <>
              <TextInput value={telegramPassword} onChangeText={setTelegramPassword} secureTextEntry autoCapitalize="none" placeholder="Mot de passe 2FA" placeholderTextColor="#9895A4" style={styles.input} accessibilityLabel="Mot de passe de vérification en deux étapes" />
              {button("Vérifier le mot de passe", () => void runTelegramStep(() => submitTelegramPassword(telegramPassword)))}
            </>}
            {authState === "authorizationStateReady" && <Text style={styles.connected}>Connexion établie sur cet appareil.</Text>}
          </>}
          {(code || telegramConnected) ? button("Retour", () => setScreen(pendingVaultAction?.kind === "create" ? "create" : pendingVaultAction?.kind === "restore" ? "restore" : code ? "home" : "welcome"), true) : null}
        </>}
        {screen === "locked" && <>
          <Text style={styles.eyebrow}>DISQUE MASQUÉ</Text><Text style={styles.title}>Rien n’est visible.</Text>
          <Text style={styles.body}>Saisis ton code privé pour rouvrir le coffre. Une connexion Telegram au compte d’origine est nécessaire.</Text>
          <TextInput value={inputCode} onChangeText={setInputCode} autoCapitalize="characters" autoCorrect={false} placeholder="Code privé" placeholderTextColor="#9895A4" style={styles.input} accessibilityLabel="Code privé" />
          {button("Déverrouiller", () => void unlockLocalCode())}
          {button("Changer de disque", () => setScreen("restore"), true)}
        </>}
        {!!error && <View style={styles.errorBox} accessibilityRole="alert"><Text style={styles.errorText}>{error}</Text></View>}
        <View style={styles.footer}><Text style={styles.footerText}>Privé par conception · La clé reste chez toi</Text></View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F7F6F3" },
  page: { flexGrow: 1, padding: 24, paddingTop: 32, maxWidth: 520, width: "100%", alignSelf: "center" },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 54 },
  mark: { width: 36, height: 36, borderRadius: 13, backgroundColor: "#7155E8", alignItems: "center", justifyContent: "center" },
  markText: { color: "white", fontSize: 22 },
  brandName: { fontSize: 18, fontWeight: "700", color: "#24212D", letterSpacing: -0.5 },
  eyebrow: { color: "#6E5ADC", fontSize: 12, fontWeight: "800", letterSpacing: 1.4, marginBottom: 12 },
  title: { color: "#1E1B26", fontSize: 34, lineHeight: 41, letterSpacing: -1.1, fontWeight: "700", marginBottom: 14 },
  body: { color: "#726F7D", fontSize: 16, lineHeight: 24, marginBottom: 20 },
  spacer: { flex: 1, minHeight: 90 },
  button: { minHeight: 56, borderRadius: 18, backgroundColor: "#7155E8", alignItems: "center", justifyContent: "center", paddingHorizontal: 18, marginTop: 10 },
  buttonText: { color: "white", fontSize: 16, fontWeight: "700" },
  secondaryButton: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#EAE8EF" },
  secondaryText: { color: "#393544" },
  disabled: { opacity: 0.45 },
  note: { color: "#9895A4", fontSize: 12, lineHeight: 18, textAlign: "center", marginTop: 16 },
  fileCard: { padding: 14, marginVertical: 8, backgroundColor: "white", borderRadius: 18, borderWidth: 1, borderColor: "#EAE8EF" },
  fileName: { color: "#24212D", fontSize: 16, fontWeight: "700" },
  fileMeta: { color: "#726F7D", fontSize: 12, marginTop: 5 },
  codeCard: { padding: 18, backgroundColor: "white", borderRadius: 20, borderWidth: 1, borderColor: "#EAE8EF", marginVertical: 12 },
  code: { textAlign: "center", color: "#2C244E", fontWeight: "800", fontSize: 17, letterSpacing: 1, lineHeight: 27 },
  qrBox: { alignSelf: "center", padding: 12, margin: 8, backgroundColor: "white", borderRadius: 18 },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 16 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: "#B6B2C0", alignItems: "center", justifyContent: "center" },
  checked: { backgroundColor: "#7155E8", borderColor: "#7155E8" },
  checkMark: { color: "white", fontWeight: "800" },
  checkText: { color: "#393544", fontSize: 14, flex: 1 },
  input: { backgroundColor: "white", borderWidth: 1, borderColor: "#EAE8EF", borderRadius: 16, padding: 17, color: "#201D29", fontSize: 16, marginVertical: 8 },
  phoneRow: { flexDirection: "row", gap: 8 },
  countryInput: { flex: 0.32 },
  phoneInput: { flex: 0.68 },
  authStatus: { backgroundColor: "#FFFFFF", borderRadius: 14, padding: 14, color: "#393544", fontSize: 14, lineHeight: 20, marginBottom: 8 },
  connected: { color: "#247A54", fontSize: 15, fontWeight: "700", paddingVertical: 12 },
  errorBox: { backgroundColor: "#FFF0EE", borderRadius: 14, padding: 13, marginTop: 16 },
  errorText: { color: "#A43A32", fontSize: 14, lineHeight: 20 },
  footer: { marginTop: 38, alignItems: "center" },
  footerText: { fontSize: 12, color: "#A19EAA" },
});
