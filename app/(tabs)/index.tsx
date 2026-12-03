import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  SafeAreaView,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SvgXml } from "react-native-svg";

const CODE_KEY = "televault.recovery-code.v1";
const API_ID_KEY = "televault.telegram.api-id";
const API_HASH_KEY = "televault.telegram.api-hash";
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
type Screen = "welcome" | "create" | "restore" | "home" | "telegram" | "locked";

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
  const [busy, setBusy] = useState(false);
  const [telegramConnected, setTelegramConnected] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!code) return;
    QRCode.toString(code, { type: "svg", margin: 1, color: { dark: "#171429", light: "#FFFFFF" } })
      .then(setQrXml)
      .catch(() => setQrXml(""));
  }, [code]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    Promise.all([SecureStore.getItemAsync(API_ID_KEY), SecureStore.getItemAsync(API_HASH_KEY)])
      .then(([id, hash]) => {
        if (id && hash) { setApiId(id); setApiHash(hash); }
      })
      .catch(() => undefined);
  }, []);

  const createCode = async () => {
    setBusy(true); setError("");
    try {
      const bytes = await Crypto.getRandomBytesAsync(20);
      setCode(encodeBase32(bytes)); setSaved(false); setScreen("create");
    } catch {
      setError("Impossible de créer un code sûr sur cet appareil.");
    } finally { setBusy(false); }
  };

  const enterWithCode = async () => {
    const normalized = normalizeCode(inputCode);
    if (normalized.length !== 32) { setError("Vérifie le format de ton code privé."); return; }
    setBusy(true); setError("");
    try {
      // Keep only in OS-protected storage; the original code is never sent to TeleVault's server.
      await saveSecret(CODE_KEY, normalized);
      setCode(normalized); setScreen("home"); setInputCode("");
    } catch (e) { setError(e instanceof Error ? e.message : "Stockage sécurisé indisponible."); }
    finally { setBusy(false); }
  };

  const confirmCreate = async () => {
    if (!saved) return;
    setBusy(true); setError("");
    try {
      await saveSecret(CODE_KEY, normalizeCode(code));
      setScreen("home");
    } catch (e) { setError(e instanceof Error ? e.message : "Stockage sécurisé indisponible."); }
    finally { setBusy(false); }
  };

  const storeTelegramCredentials = async () => {
    if (!/^\d+$/.test(apiId.trim()) || apiHash.trim().length !== 32) {
      setError("Saisis un API ID numérique et un API Hash de 32 caractères."); return;
    }
    if (Platform.OS === "web") { setError("La connexion Telegram nécessite le build natif iOS ou Android."); return; }
    setBusy(true); setError("");
    try {
      await SecureStore.setItemAsync(API_ID_KEY, apiId.trim());
      await SecureStore.setItemAsync(API_HASH_KEY, apiHash.trim());
      setError("Identifiants conservés sur cet appareil. La connexion Telegram nécessite le client TDLib natif du build personnalisé.");
    } catch { setError("Impossible de conserver les identifiants dans le stockage sécurisé."); }
    finally { setBusy(false); }
  };

  const lock = async () => {
    setCode(""); setInputCode(""); setScreen("locked");
  };

  const shareCode = async () => {
    if (!code) return;
    await Share.share({ message: code.match(/.{1,4}/g)?.join("-") ?? code });
  };

  const button = (label: string, onPress: () => void, secondary = false, disabled = false) => (
    <TouchableOpacity accessibilityRole="button" disabled={disabled || busy} onPress={onPress} style={[styles.button, secondary && styles.secondaryButton, (disabled || busy) && styles.disabled]}>
      {busy && !secondary ? <ActivityIndicator color="#FFFFFF" /> : <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text>}
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <View style={styles.brand}><View style={styles.mark}><Text style={styles.markText}>◈</Text></View><Text style={styles.brandName}>televault</Text></View>
        {screen === "welcome" && <>
          <Text style={styles.eyebrow}>TON ESPACE PERSONNEL</Text>
          <Text style={styles.title}>Tes fichiers,{"\n"}à l’abri des regards.</Text>
          <Text style={styles.body}>Un code privé pour retrouver ton disque. Pas de liste, pas de compte TeleVault.</Text>
          <View style={styles.spacer} />
          {button("Créer un nouveau disque", createCode)}
          {button("Restaurer un disque existant", () => { setError(""); setScreen("restore"); }, true)}
          {button("Configurer Telegram", () => { setError(""); setScreen("telegram"); }, true)}
          <Text style={styles.note}>La connexion Telegram et un build natif personnalisé sont nécessaires pour les fichiers.</Text>
        </>}
        {screen === "create" && <>
          <Text style={styles.eyebrow}>GARDE CE CODE EN SÉCURITÉ</Text>
          <Text style={styles.title}>Ton disque est prêt.</Text>
          <Text style={styles.body}>Ce code est la seule clé de récupération. Si tu le perds, ton disque ne pourra pas être restauré.</Text>
          <View style={styles.codeCard}><Text selectable style={styles.code}>{code.match(/.{1,4}/g)?.join("-")}</Text></View>
          {qrXml ? <View style={styles.qrBox}><SvgXml xml={qrXml} width={148} height={148} /></View> : null}
          {button("Copier / partager mon code", shareCode, true)}
          <TouchableOpacity style={styles.checkRow} onPress={() => setSaved(!saved)} accessibilityRole="checkbox" accessibilityState={{ checked: saved }}>
            <View style={[styles.checkbox, saved && styles.checked]}>{saved ? <Text style={styles.checkMark}>✓</Text> : null}</View>
            <Text style={styles.checkText}>J’ai bien sauvegardé mon code</Text>
          </TouchableOpacity>
          {button("Entrer dans mon disque", confirmCreate, false, !saved)}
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
          <Text style={styles.eyebrow}>DISQUE PRIVÉ</Text><Text style={styles.title}>Tout est à sa place.</Text>
          <Text style={styles.body}>Connecte ton compte Telegram pour synchroniser les fichiers dans ton espace privé.</Text>
          {button("Envoyer un fichier", () => { setError("Le transfert nécessite TDLib natif et une session Telegram active."); setScreen("telegram"); })}
          {button("Voir mes fichiers", () => setError("Aucun index Telegram n’a encore été synchronisé sur cet appareil."), true)}
          {button("Restaurer", () => setScreen("restore"), true)}
          {button("Verrouiller / changer de disque", lock, true)}
          {button("Paramètres Telegram", () => setScreen("telegram"), true)}
        </>}
        {screen === "telegram" && <>
          <Text style={styles.eyebrow}>CONNEXION SÉCURISÉE</Text><Text style={styles.title}>Relie ton compte Telegram.</Text>
          <Text style={styles.body}>Saisis l’API ID et l’API Hash de ton application Telegram. Ils sont gardés sur cet appareil. Ensuite, le build natif affichera la connexion Telegram.</Text>
          <TextInput value={apiId} onChangeText={setApiId} keyboardType="number-pad" placeholder="API ID" placeholderTextColor="#9895A4" style={styles.input} />
          <TextInput value={apiHash} onChangeText={setApiHash} autoCapitalize="none" autoCorrect={false} secureTextEntry placeholder="API Hash (32 caractères)" placeholderTextColor="#9895A4" style={styles.input} />
          {button("Enregistrer sur cet appareil", storeTelegramCredentials)}
          {button("Connexion Telegram", () => setError("Étape TDLib native à finaliser : code Telegram/2FA non simulé."), true)}
          {button("Retour", () => setScreen(code ? "home" : "welcome"), true)}
        </>}
        {screen === "locked" && <>
          <Text style={styles.eyebrow}>DISQUE MASQUÉ</Text><Text style={styles.title}>Rien n’est visible.</Text>
          <Text style={styles.body}>Saisis ton code privé pour déverrouiller ton disque.</Text>
          <TextInput value={inputCode} onChangeText={setInputCode} autoCapitalize="characters" autoCorrect={false} placeholder="Code privé" placeholderTextColor="#9895A4" style={styles.input} />
          {button("Déverrouiller", enterWithCode)}
          {button("Changer de disque", () => setScreen("restore"), true)}
        </>}
        {!!error && <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View>}
        <View style={styles.footer}><Text style={styles.footerText}>Privé par conception · La clé reste chez toi</Text></View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F7F6F3" }, page: { flexGrow: 1, padding: 24, paddingTop: 32, maxWidth: 520, width: "100%", alignSelf: "center" },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 54 }, mark: { width: 36, height: 36, borderRadius: 13, backgroundColor: "#7155E8", alignItems: "center", justifyContent: "center" }, markText: { color: "white", fontSize: 22 }, brandName: { fontSize: 18, fontWeight: "700", color: "#24212D", letterSpacing: -0.5 },
  eyebrow: { color: "#6E5ADC", fontSize: 12, fontWeight: "800", letterSpacing: 1.4, marginBottom: 12 }, title: { color: "#1E1B26", fontSize: 34, lineHeight: 41, letterSpacing: -1.1, fontWeight: "700", marginBottom: 14 }, body: { color: "#726F7D", fontSize: 16, lineHeight: 24, marginBottom: 20 }, spacer: { flex: 1, minHeight: 90 },
  button: { minHeight: 56, borderRadius: 18, backgroundColor: "#7155E8", alignItems: "center", justifyContent: "center", paddingHorizontal: 18, marginTop: 10 }, buttonText: { color: "white", fontSize: 16, fontWeight: "700" }, secondaryButton: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#EAE8EF" }, secondaryText: { color: "#393544" }, disabled: { opacity: 0.45 },
  note: { color: "#9895A4", fontSize: 12, lineHeight: 18, textAlign: "center", marginTop: 16 }, codeCard: { padding: 18, backgroundColor: "white", borderRadius: 20, borderWidth: 1, borderColor: "#EAE8EF", marginVertical: 12 }, code: { textAlign: "center", color: "#2C244E", fontWeight: "800", fontSize: 17, letterSpacing: 1, lineHeight: 27 }, qrBox: { alignSelf: "center", padding: 12, margin: 8, backgroundColor: "white", borderRadius: 18 }, checkRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 16 }, checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: "#B6B2C0", alignItems: "center", justifyContent: "center" }, checked: { backgroundColor: "#7155E8", borderColor: "#7155E8" }, checkMark: { color: "white", fontWeight: "800" }, checkText: { color: "#393544", fontSize: 14, flex: 1 }, input: { backgroundColor: "white", borderWidth: 1, borderColor: "#EAE8EF", borderRadius: 16, padding: 17, color: "#201D29", fontSize: 16, marginVertical: 8 }, errorBox: { backgroundColor: "#FFF0EE", borderRadius: 14, padding: 13, marginTop: 16 }, errorText: { color: "#A43A32", fontSize: 14, lineHeight: 20 }, footer: { marginTop: 38, alignItems: "center" }, footerText: { fontSize: 12, color: "#A19EAA" },
});
