# TeleVault

Application Expo/React Native iOS + Android de stockage privé via Telegram MTProto. Ce dépôt est privé. Le projet Manus reste le dépôt canonique de Preview ; `github` est le dépôt source miroir/CI.

## État actuel

L’application comprend l’accueil, la création locale d’un code aléatoire (160 bits), son QR, la confirmation de sauvegarde, le verrouillage et un écran Telegram. Le flux d’autorisation TDLib réactif (téléphone, code, 2FA) est implémenté et compile pour iOS/Android, mais n’a pas été testé avec un compte réel. **La recherche distante du disque, les manifestes, les transferts chiffrés, la restauration de fichiers, le test sur un vrai téléphone et la vidéo de démonstration restent à finaliser.** Un code syntaxiquement valide ne prouve pas qu’un disque distant existe ; l’interface ne doit pas prétendre l’avoir restauré. L’aperçu web ne valide pas SecureStore ni TDLib.

## Installation

Prérequis : Node.js, pnpm 9, Xcode/macOS pour iOS et Android Studio/SDK pour Android.

```bash
git clone https://github.com/rybo5060-wq/televault.git
cd televault
pnpm install --frozen-lockfile
pnpm check
pnpm test
```

La librairie `react-native-tdlib` contient TDLib natif : une build personnalisée (Expo prebuild/EAS ou GitHub Actions) est requise. Expo Go et Expo Web ne peuvent pas autoriser Telegram par ce module.

## Identifiants Telegram

MTProto demande **un `api_id` et un `api_hash`** d’application, obtenus par le propriétaire sur [my.telegram.org/apps](https://my.telegram.org/apps). L’API ID seul ne suffit pas. Les utilisateurs s’authentifient ensuite avec leur compte Telegram et peuvent devoir confirmer un code et un mot de passe 2FA. Les champs sont conservés localement dans SecureStore ; ils ne sont pas fournis par le dépôt ou le workflow CI. SecureStore protège le stockage au repos, mais ne peut pas empêcher l’inspection des identifiants dans un binaire natif distribué. Ne jamais les écrire dans Git, les logs, un bundle `.env` public ou une capture. Vérifier les conditions Telegram et la politique de confidentialité avant toute distribution ; un compte Telegram est requis en plus du code privé.

La session et les données Telegram sont gérées par TDLib. Aucune clé de bot ou configuration backend Telegram n’est utilisée par l’architecture MTProto retenue.

## Builds GitHub

À chaque push sur `main` ou pull request, `.github/workflows/mobile-ci.yml` lance les vérifications, génère un APK Android autonome de test (bundle JavaScript intégré, installable sans Metro ni Expo Go) et une app iOS Simulator non signée, puis conserve les artefacts 7 jours. L’APK de test est signé avec la clé debug du projet et n’est pas un livrable Play Store : un AAB/IPA distribuable exige les certificats, profils et secrets de signature du propriétaire. Les jobs GitHub Actions consomment le quota de minutes de l’espace privé.

## Tests sur téléphone

Après un build Android/iOS réussi, installe l’artefact sur un appareil de test. Vérifie séparément l’entrée API ID/Hash, le flux téléphone/code/2FA, le stockage protégé, l’écran verrouillé et la restauration. Aucun test matériel n’a été exécuté depuis cet environnement.

## Référence

TeleVault est une réimplémentation indépendante. L’architecture et les cas de transfert de [TeleDrive](https://github.com/Mahmud0808/TeleDrive) ont été consultés, mais son code et son interface n’ont pas été copiés. Le projet de référence utilise Kotlin Multiplatform/Compose et TDLib ; TeleVault emploie Expo/React Native avec un wrapper TDLib natif.
