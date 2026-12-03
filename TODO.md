# TODO — TeleVault

## Parcours de création et récupération du disque privé
- [ ] Sans le code, le disque n’existe pas dans l’interface ; il n’apparaît dans aucune liste, n’est pas devinable et n’est pas visible dans l’app.
- [ ] Le code est l’unique clé d’accès ; aucun compte email, mot de passe classique ou catalogue de disques n’est demandé.
- [ ] Le code est long, unique, généré automatiquement et facile à copier ; son format reste lisible (`XXXX-XXXX-XXXX-XXXX` comme exemple).
- [ ] L’utilisateur peut copier, partager en QR code et exporter/sauvegarder son code. La perte du code est expliquée clairement comme perte d’accès au disque.
- [ ] Au premier lancement natif, l’app demande l’API ID/API Hash MTProto, puis l’authentification Telegram si nécessaire ; après cette configuration, l’écran de bienvenue propose « Créer un nouveau disque » et « Restaurer un disque existant ».
- [ ] La création génère un code privé, l’affiche en grand, donne les actions Copier et QR Code, exige la case « J’ai bien sauvegardé mon code », puis permet « Entrer dans mon disque ».
- [ ] La restauration offre un champ pour le code, le bouton « Déverrouiller mon disque », le message générique « Code introuvable. Vérifie ton code. » en cas d’échec, et ouvre les fichiers en cas de succès.
- [ ] Le disque déverrouillé peut être mémorisé localement ; Paramètres propose « Verrouiller / Changer de disque ».

## Interface et navigation principales
- [ ] L’accueil expose seulement trois actions principales : « Envoyer un fichier », « Voir mes fichiers », « Restaurer ».
- [ ] L’interface n’emploie pas de jargon technique visible, notamment « bot », « chat ID », « API » ou « Telegram ».
- [ ] Le style est moderne et simple, iOS/Material You, fond clair/sombre, boutons arrondis, cartes, icônes douces et animations fluides.
- [ ] L’onboarding ne dépasse pas trois écrans et inclut des illustrations.
- [ ] Toute action courante est réalisable en deux clics maximum autant que le flux de sécurité le permet.

## Envoi et sauvegarde
- [ ] Le bouton « + » est très visible. Les choix proposés sont Photos, Vidéos, Documents, Fichiers, Musique et Tout fichier ; la sélection multiple est disponible.
- [ ] L’envoi montre une progression lisible avec pourcentage et temps restant ; l’upload peut continuer en arrière-plan.
- [ ] La compression photos/vidéos est optionnelle, avec « Qualité originale » et « Qualité optimisée ».
- [ ] La fin d’envoi confirme « Sauvegardé dans ton disque privé » uniquement si le transfert distant a réussi.

## Consultation et classement des fichiers
- [ ] Les fichiers s’affichent en grille ou en liste, au choix.
- [ ] Les filtres sont Tout, Photos, Vidéos, Documents, Musique et Récents ; la recherche porte sur le nom.
- [ ] Les aperçus rapides couvrent image, vidéo et PDF.
- [ ] Le tri propose Plus récents, Plus anciens, Plus gros et Par nom.
- [ ] Les favoris sont marqués par une étoile ; l’espace utilisé est affiché, par exemple « 2,4 Go utilisés ».
- [ ] Le cache local permet de voir la liste hors-ligne avec des icônes d’état.

## Restauration sélective sur le téléphone
- [ ] Chaque fichier a une case à cocher ; « Tout sélectionner / Tout désélectionner » est disponible.
- [ ] « Restaurer la sélection sur mon téléphone » télécharge uniquement les éléments choisis.
- [ ] La destination propose Galerie, Dossier Téléchargements ou Choisir un dossier.
- [ ] Photos/vidéos peuvent être restaurées dans la Galerie ; les autres éléments dans Fichiers.
- [ ] La progression est indiquée fichier par fichier et la fin affiche « X fichiers restaurés avec succès ».
- [ ] Depuis l’aperçu d’un élément, un bouton Télécharger restaure un seul fichier en un clic.

## Gestion des fichiers
- [ ] L’utilisateur peut renommer un fichier.
- [ ] La suppression utilise une corbeille de 30 jours avec restauration.
- [ ] Le partage utilise un lien temporaire de 24 h et un code optionnel.
- [ ] L’utilisateur peut télécharger, ouvrir dans une autre app et consulter taille, date et type.

## Sécurité, confidentialité et réglages
- [ ] Le code privé n’est jamais affiché en clair dans l’UI après le premier affichage ; la révélation ultérieure exige une authentification prévue.
- [ ] « Masquer mon disque » verrouille l’app et efface la session ; aucun nom ni contenu n’est visible tant que l’app est verrouillée.
- [ ] Le verrouillage Face ID/empreinte/code PIN est pris en charge selon l’appareil.
- [ ] Les codes ne sont jamais journalisés ; l’accès distant ne fournit aucun parcours de listage des disques.
- [ ] Paramètres > Mon disque : Voir mon code (après biométrie), Changer de disque, Verrouiller.
- [ ] Paramètres > Apparence : Clair, Sombre ou Automatique.
- [ ] Paramètres > Sauvegarde auto : On/Off et Wi-Fi uniquement.
- [ ] Paramètres > Stockage : espace utilisé et Vider le cache.
- [ ] Paramètres > Aide : Tutoriel, FAQ et Contacter support.

## Backend Telegram et intégrité
- [ ] L’API ID/API Hash du client MTProto sont saisis dans l’app et conservés localement ; ils ne sont jamais envoyés au serveur TeleVault ni journalisés. La documentation explique que SecureStore protège le stockage au repos mais n’empêche pas l’inspection d’un binaire distribué.
- [ ] Chaque utilisateur s’authentifie à son compte Telegram par le flux TDLib réactif : numéro, code reçu, puis mot de passe 2FA si demandé. Les étapes d’inscription/courriel non prises en charge sont annoncées clairement.
- [ ] Les fichiers et noms de fichiers sont chiffrés côté client avant envoi ; les clés de contenu restent sur l’appareil/le code de récupération.
- [ ] Les gros fichiers sont découpés et reconstitués avec intégrité vérifiée ; les transferts gèrent reprise et état clairement.
- [ ] Une sauvegarde automatique optionnelle peut cibler la galerie ou un dossier choisi.
- [ ] Tant que la recherche de disque, les manifestes et les opérations distantes Telegram ne sont pas implémentés et testés, l’app n’affirme pas qu’un code a restauré un disque ni qu’un fichier a été sauvegardé.

## GitHub, documentation et livrables
- [ ] Un dépôt GitHub privé `rybo5060-wq/televault` contient le code source et une GitHub Action de validation/build Android+iOS.
- [ ] Le dépôt Manus canonique reste séparé pour Preview et les checkpoints du starter mobile.
- [ ] Le code source est structuré, lisible et commenté dans `screens / components / services / models` ou leurs équivalents Expo.
- [ ] Le README indique installation, configuration des secrets Telegram côté backend, limites du service, et commandes pour APK/IPA.
- [ ] Une maquette Figma-like ou des captures des cinq écrans principaux sont livrées.
- [ ] Une vidéo de démonstration de 30 secondes illustre Créer disque → Envoyer → Verrouiller → Restaurer avec code → Restaurer des fichiers sélectionnés.
- [ ] Les vérifications automatisées passent ; l’essai sur vrai téléphone est signalé séparément et n’est pas prétendu sans preuve d’un appareil réel.
