# TeleVault

Application Expo/React Native iOS + Android de stockage privé via Telegram MTProto. Ce dépôt est privé. Le projet Manus reste le dépôt canonique de Preview ; `github` est le dépôt source miroir/CI.

## État actuel

Le socle UI comprend l’accueil, la création d’un code aléatoire (160 bits), le QR, la confirmation de sauvegarde, la saisie de restauration, le verrouillage et un écran de paramètres Telegram. Les identifiants saisis dans l’écran Telegram sont stockés dans SecureStore sur l’appareil natif. **La connexion TDLib, la création du disque Telegram, l’index, les transferts chiffrés, les restaurations de fichiers, le test réel sur téléphone et la vidéo de démonstration restent à finaliser.** L’aperçu web ne valide pas SecureStore ni TDLib. Ne pas utiliser de données sensibles dans ce prototype.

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

MTProto demande **un `api_id` et un `api_hash`** d’application, obtenus par le propriétaire sur [my.telegram.org/apps](https://my.telegram.org/apps). L’API ID seul ne suffit pas. Les utilisateurs s’authentifient ensuite avec leur compte Telegram et peuvent devoir confirmer un code et un mot de passe 2FA. Dans le prototype, les champs sont saisis dans l’app et conservés localement dans SecureStore ; aucune valeur n’est fournie par le dépôt ou le workflow CI. Les valeurs ne doivent jamais être écrites dans Git, les logs, un bundle `.env` public ou une capture d’écran. Vérifier les conditions officielles Telegram et la politique de confidentialité avant distribution ; un compte Telegram est requis en plus du code privé.

La session et les données Telegram sont gérées par TDLib. Aucune clé de bot ou configuration backend Telegram n’est utilisée par l’architecture MTProto retenue.

## Builds GitHub

À chaque push sur `main` ou pull request, `.github/workflows/mobile-ci.yml` lance les vérifications, génère un APK Android de débogage et une app iOS Simulator non signée, puis conserve les artefacts 7 jours. Ces builds ne sont pas des livrables Store : un AAB/IPA distribuable exige les certificats, profils et secrets de signature du propriétaire. Les jobs GitHub Actions consomment le quota de minutes de l’espace privé.

## Tests sur téléphone

Après un build Android/iOS réussi, installe l’artefact sur un appareil de test. Vérifie séparément l’entrée API ID/Hash, le flux téléphone/code/2FA, le stockage protégé, l’écran verrouillé et la restauration. Aucun test matériel n’a été exécuté depuis cet environnement.

## Référence

TeleVault est une réimplémentation indépendante. L’architecture et les cas de transfert de [TeleDrive](https://github.com/Mahmud0808/TeleDrive) ont été consultés, mais son code et son interface n’ont pas été copiés. Le projet de référence utilise Kotlin Multiplatform/Compose et TDLib ; TeleVault emploie Expo/React Native avec un wrapper TDLib natif.
