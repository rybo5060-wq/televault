# TeleVault — architecture et plan

## Architecture retenue

Application iOS/Android Expo Router, React Native et TypeScript, complétée par `react-native-tdlib` (TDLib native) pour l’authentification MTProto de chaque utilisateur et les transferts Telegram. Le démarrage exige `api_id` et `api_hash` saisis dans l’app, puis le flux Telegram réactif (téléphone, code de connexion et éventuellement mot de passe 2FA). Ces identifiants sont conservés par appareil dans SecureStore, jamais journalisés ni envoyés au serveur TeleVault. L’utilisateur se connecte à son propre compte Telegram ; la session MTProto et sa base locale sont gérées par TDLib.

Le code de disque reste un secret aléatoire de 160 bits, encodé en Base32 sans caractères ambigus en huit groupes de quatre caractères. Il sert de clé de récupération et à dériver localement les clés de chiffrement. Les noms, manifestes et contenus sensibles ne doivent pas être transmis en clair. Les opérations sur Telegram passent par TDLib ; le serveur TeleVault ne connaît pas le `api_hash`, le code, ni la session. Aucun bot ou jeton Bot API n’est requis. Le code doit être sauvegardé ; une perte de code ou de compte Telegram peut rendre les données irrécupérables. Aucune liste publique ou requête de découverte de disque ne sera ajoutée.

Le compte Telegram constitue désormais une dépendance explicite en plus du code privé, contrairement à l’objectif initial « sans compte ». Le choix MTProto est confirmé. Le flux natif réactif des états TDLib, téléphone, code et 2FA est maintenant implémenté, mais n’a pas encore été essayé avec un compte réel. Le wrapper n’expose pas encore un parcours complet d’envoi/récupération de fichiers : la recherche de disque, les manifestes, le chiffrement par blocs et les opérations sur fichiers doivent rester désactivés jusqu’à leur intégration. TDLib est une dépendance native : Expo Go/Web Preview ne prouve pas l’authentification MTProto ; il faut un build natif personnalisé.

Le dépôt GitHub privé `rybo5060-wq/televault` sert de dépôt source/CI, tandis que le dépôt Manus reste canonique pour Preview et checkpoints. GitHub Actions vérifiera TypeScript/tests puis produira un APK de débogage et une app iOS Simulator non signée. Les artefacts Store nécessitent les certificats/profils du propriétaire.

## Structure

- `app/` : accueil, création du code, restauration, connexion Telegram, fichiers, paramètres et verrouillage.
- `components/` : contrôles de code, boutons, cartes, filtres et éléments de progression.
- `services/` : format et dérivation du code, SecureStore, wrapper MTProto/TDLib, fichiers, cache et chiffrement.
- `server/`, `shared/`, `drizzle/` : infrastructure déjà présente, conservée mais sans secret Telegram côté serveur pour MTProto.
- `tests/` : génération/normalisation, réponses invalides, politiques de secret et logique de code.
- `.github/workflows/` : contrôles et builds natifs reproductibles.

## Conception et cinq écrans principaux

1. **Accueil** : marque discrète, boutons « Créer un disque privé » et « Restaurer un disque » avant déverrouillage ; après entrée, « Envoyer un fichier », « Voir mes fichiers », « Restaurer ».
2. **Créer** : code affiché une fois en grand, Copier/Partager et QR code, avertissement de perte irréversible, case « J’ai bien sauvegardé mon code », puis « Entrer dans mon disque ».
3. **Restaurer** : champ code qui normalise les tirets/espaces, action « Déverrouiller mon disque », message générique « Code introuvable. Vérifie ton code. » pour un code incorrect.
4. **Fichiers** : recherche, filtres Tout/Photos/Vidéos/Documents/Musique/Récents, liste/grille, favoris, tri et espace utilisé ; état sans connexion clair.
5. **Connexion/paramètres/verrouillage** : saisie initiale API ID/API Hash puis connexion Telegram par téléphone/code/2FA, révélation du code après biométrie, verrouiller/changer de disque, apparence, cache et aide.

Direction visuelle : iOS 17/Material You épuré, ivoire en mode clair, noir profond en sombre, dégradé violet-bleu, cartes souples, icônes colorées par type de fichier, espaces généreux et actions à une main. Animations courtes uniquement pour confirmer un état ou une navigation. Typographie système iOS/Android avec hiérarchie de tailles et messages directs. Marque : « le coffre de fichiers qui ne s’ouvre qu’avec votre clé », personnalité calme, précise, protectrice ; exemples : « Ton disque est prêt. Garde ce code à l’abri. » et « Rien n’est visible tant que tu ne le déverrouilles pas. »

## Parcours exact du code

Créer → tirer 20 octets aléatoires cryptographiquement sûrs → convertir en code lisible → afficher le code et son QR → demander confirmation de sauvegarde → chiffrer les métadonnées et garder la clé dans SecureStore/TDLib → entrer dans le disque. Restaurer → demander le code → normaliser puis dériver localement les clés → vérifier l’accès au compte Telegram connecté → trouver uniquement les éléments dont le manifeste est authentifiable → renvoyer une erreur générique si rien ne correspond. Verrouiller → effacer l’état en mémoire et masquer les noms/aperçus ; le déverrouillage exige le code, et toute révélation ultérieure exige la biométrie si disponible.

## Limites à traiter sans les masquer

Les identifiants Telegram API ID/API Hash doivent être obtenus par le développeur de l’application ; ce ne sont pas les identifiants de compte utilisateur. L’app demande téléphone/code Telegram et peut demander le mot de passe 2FA. Le paquet TDLib React Native annonce des binaires iOS/Android précompilés et une API de connexion, mais ne documente pas toutes les opérations de TeleDrive ; la création de canal, l’upload, le chiffrement par blocs, la reprise, la corbeille et les liens temporaires doivent être intégrés/testés avant de déclarer la sauvegarde complète. La compatibilité Expo Go n’est pas attendue. Un vrai test sur téléphone nécessite un build natif et un compte Telegram de test ; aucun appareil réel n’est attaché à cette session.

## Références techniques

Le README TeleDrive décrit un codebase Kotlin Multiplatform/Compose avec `shared` pour stockage, crypto, synchronisation et transferts, `ui` pour présentation et des adaptateurs TDLib par plateforme. TeleDrive exige un compte Telegram et `api_id` + `api_hash`, chiffre optionnellement le contenu et reconstruit un index local depuis les messages/manifests. TeleVault ne reprend pas son code ni son interface ; il conserve seulement les enseignements d’architecture et remplace la pile par Expo/React Native/TDLib.

- [Documentation officielle Telegram — créer une application](https://core.telegram.org/api/obtaining_api_id)
- [Documentation officielle TDLib — démarrage et autorisation](https://core.telegram.org/tdlib/getting-started)
- [Wrapper React Native TDLib — méthodes et exemple](https://github.com/vladlenskiy/react-native-tdlib)
- [Dépôt de référence TeleDrive](https://github.com/Mahmud0808/TeleDrive)
