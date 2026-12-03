# TeleVault

Application Expo/React Native iOS + Android de stockage privé via Telegram MTProto. Ce dépôt est privé. Le projet Manus reste le dépôt canonique de Preview ; `github` est le dépôt source miroir/CI.

## État actuel

L’application comprend la création d’un code aléatoire (160 bits), son QR, la confirmation de sauvegarde, le verrouillage, l’autorisation TDLib et une première interface de coffre. Les fonctions de service ajoutées permettent de chercher/créer un manifeste opaque dans les messages enregistrés Telegram, d’envoyer plusieurs fichiers chiffrés, de les lister, restaurer/partager et supprimer. Le chiffrement authentifié XChaCha20-Poly1305 dérive sa clé du code privé ; les noms et le manifeste sont chiffrés. Un code syntaxiquement valide ne prouve pas qu’un coffre distant existe : seule la lecture réelle de son manifeste confirme la restauration.

**Limites et validation :** le transfert actuel est limité à 32 Mio par fichier, dépend du réseau et du stockage Telegram, et n’offre pas de reprise en arrière-plan, synchronisation multi-appareil concurrente, corbeille, biométrie ou gestion avancée des conflits. Un échec après envoi du fichier mais avant mise à jour du manifeste peut laisser un document orphelin dans Saved Messages. Les opérations TDLib n’ont pas été validées avec un compte réel sur téléphone ; aucune promesse de fonctionnement natif complet n’est donc faite. L’aperçu web ne valide ni SecureStore ni TDLib et ne peut utiliser le coffre.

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

À chaque push sur `main` ou pull request, `.github/workflows/mobile-ci.yml` lance le lint, le contrôle TypeScript, les tests et le build serveur, puis génère un APK Android autonome de test (bundle JavaScript intégré, installable sans Metro ni Expo Go) conservé 7 jours. Le workflow ne produit pas actuellement d’artefact iOS : un build iOS nécessite encore une vérification séparée sur macOS/Xcode. L’APK de test est signé avec une clé de test et n’est pas un livrable Play Store ; un AAB/IPA distribuable exige les certificats, profils et secrets de signature du propriétaire. Les jobs GitHub Actions consomment le quota de minutes de l’espace privé.

## Tests sur téléphone

Après un build Android/iOS réussi, installe l’artefact sur un appareil de test avec un compte Telegram de test. Vérifie l’entrée API ID/Hash, le flux téléphone/code/2FA, la création, l’envoi puis la lecture du manifeste, l’upload multi-sélection, le verrouillage et la réouverture par code, la restauration/partage et la suppression. Contrôle également les messages réellement enregistrés dans Telegram : les documents doivent apparaître comme fichiers binaires chiffrés et un manifeste doit rester accessible. Aucun test matériel ni test avec compte réel n’a été exécuté depuis cet environnement ; ne déploie pas des données importantes avant cette validation.

## Référence

TeleVault est une réimplémentation indépendante. L’architecture et les cas de transfert de [TeleDrive](https://github.com/Mahmud0808/TeleDrive) ont été consultés, mais son code et son interface n’ont pas été copiés. Le projet de référence utilise Kotlin Multiplatform/Compose et TDLib ; TeleVault emploie Expo/React Native avec un wrapper TDLib natif.
