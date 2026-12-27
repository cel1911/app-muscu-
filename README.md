# Muscu

Appli de musculation perso, minimaliste, pour iPhone (web app installable, fonctionne hors ligne).
Toutes les données restent sur le téléphone (localStorage).

## 📲 Installer la vraie appli iPhone (depuis un PC Windows)

L'appli est compilée automatiquement par GitHub à chaque modification. Il suffit de l'installer avec **Sideloadly** (gratuit) et ton identifiant Apple.

### Une seule fois : préparer le PC
1. Installe **iTunes** et **iCloud** depuis le site d'Apple (versions « Windows », pas celles du Microsoft Store) :
   (sur le site d'Apple : « iTunes pour Windows » et « iCloud pour Windows »). Sideloadly en a besoin pour parler à l'iPhone.
2. Installe **Sideloadly** : sideloadly.io

### Installer / mettre à jour l'appli
1. Télécharge **Muscu.ipa** : github.com/cel1911/app-muscu-/releases/latest
2. Branche ton iPhone au PC en USB, déverrouille-le et appuie sur **Se fier à cet ordinateur**.
3. Ouvre Sideloadly, glisse **Muscu.ipa** dedans, tape ton **identifiant Apple** et clique **Start** (code de vérification Apple si demandé).
4. Sur l'iPhone :
   - **Réglages › Général › VPN et gestion de l'appareil** › ton identifiant Apple › **Faire confiance**.
   - **Réglages › Confidentialité et sécurité › Mode développeur** › activer, puis redémarrer l'iPhone (demandé une seule fois).
5. Lance **Muscu** 🎉

### Tous les 7 jours
Avec un identifiant Apple gratuit, l'appli doit être re-signée tous les 7 jours : rebranche l'iPhone et refais **Start** dans Sideloadly (tes données sont conservées). Astuce : dans Sideloadly, active l'option de **rafraîchissement automatique** (le PC et l'iPhone sur le même Wi-Fi).

### Récupérer tes données de la version web
Dans la version web : **Plus › Sauvegarde & données › Exporter** (enregistre dans Fichiers). Dans l'appli : au premier lancement, **« J'ai une sauvegarde à importer »** (ou Plus › Sauvegarde & données › Importer).

## Version web (sans installation)
1. Ouvrir l'URL GitHub Pages du dépôt dans **Safari**.
2. Bouton Partager → **Sur l'écran d'accueil**.
3. Lancer « Muscu » depuis l'icône : plein écran, hors ligne.

## Nouveautés v2
- Nouveau design (dégradé orange → rose, cartes arrondies, barre d'onglets flottante)
- **Programme sur mesure** : questionnaire (objectif, ancienneté, jours, durée, salle/maison/les deux, matériel, priorités, douleurs, cardio) → semaine complète générée
- **Widgets** personnalisables sur l'accueil : séance du jour, semaine, série, eau, récupération musculaire, salle, poids, volume, records, calories, citation
- **Salles de sport** : horaires (ouvert/fermé), code casier, abonnement et coût par séance, itinéraire Plans, détection automatique par GPS
- Suggestions de progression en séance, séries d'échauffement auto
- Chrono HIIT / Tabata / EMOM, calories & macros, mensurations, sac de sport, partage de séance

## Rotation
Pas de jours fixes : la prochaine séance dépend de la dernière terminée. La rotation se modifie dans l'onglet Séances (ordre, répétitions, ajout, prochaine séance).

## Dynamic Island et Liquid Glass
- `ios-native/` : extension Live Activity en Swift (Dynamic Island, écran verrouillé) et son pont Capacitor, ajoutés au projet Xcode par `ios-native/setup.rb`. Dans Sideloadly, ne pas cocher la suppression des extensions.
- `glass.js` : goutte de verre de la barre d'onglets, reflets et étirement qui suivent le doigt.

## Style
Verre transparent façon iOS. `lens.js` dessine l'image de fond et chaque surface de verre en WebGL (déformation au bord, liseré) ; la teinte et le flou de chaque élément se règlent en CSS avec `--gl`. Sans WebGL 2, un verre CSS plus simple prend le relais. L'icône iOS en couches est dans `ios-native/AppIcon.icon`. `--kb` (hauteur du clavier) et `--foot` (pied de page fixe) sont tenus à jour par `app.js`.

## Mises à jour dans l'appli
L'appli iPhone compare sa version avec `maj.json` (généré à chaque publication du site), télécharge les fichiers modifiés, vérifie leur empreinte et redémarre dessus. Si la nouvelle version ne s'affiche pas, l'ancienne revient toute seule.
À chaque publication : augmenter `version` et `nouveautes` dans `version.json`, et `VERSION` dans `sw.js`. Si du code Swift change : augmenter `natif` (l'appli propose alors de réinstaller l'IPA), et `min` si la partie web en dépend.
Les données sont aussi copiées dans le trousseau de l'iPhone, conservé même si l'appli est supprimée.

## Venir d'une autre appli
`import.js` lit un export CSV avec une ligne par série (Hevy, Strong ou autre, d'après le nom des colonnes) et ajoute les séances sans doublon. Chemin : Données › Venir d'une autre appli.

## Classement entre potes
`potes.js` + base Supabase gratuite (projet « muscu », historique des migrations dans Supabase). Un groupe = un code de 8 caractères ; chaque téléphone a une clé secrète. Les tables sont dans le schéma `prive`, accessibles seulement par les fonctions `muscu_*`, qui vérifient la clé. `potesData` liste tout ce qui est envoyé.

## Rangs
`rank.js` classe un exercice au choix, de Bronze à Légende, avec la meilleure série (séances ou test saisi à la main). Repères dans `RANK_EX`, faits pour l'appli. Blasons (`img/rangs`) créés avec un générateur d'images.

## Fin du repos
`ios-native/RestSoundPlugin.swift` joue `sons/repos.wav` à la fin du repos, écran verrouillé compris : l'appli reste éveillée grâce à un son vide (mode audio en arrière-plan). La notification prend le relais si iOS a fermé l'appli.

## Salle ou street
Au lancement, on choisit Salle (avec poids) ou Street (poids du corps). La rotation est la même ; `buildStreet()` dans `gen.js` remplace les exercices selon le niveau et les douleurs, et chaque routine peut avoir sa version street personnalisée.

## Widgets d'écran d'accueil
Prochaine séance, semaine, récupération, eau et tableau de bord (`ios-native/MuscuWidgetViews.swift`). L'appli leur envoie son état via `widgetState()` dans `glass.js`, par un groupe partagé ou, à défaut, le trousseau (`MuscuStore.swift`). Lancé à la main sur une branche, le workflow iOS photographie widgets et Dynamic Island dans un simulateur.

## Crédits
- Photos des exercices : [free-exercise-db](https://github.com/yuhonas/free-exercise-db), domaine public (Unlicense).
- Musique : `ios-native/MusicPlugin.swift` (Spotify Web API, Apple Music par MediaPlayer) et `music.js`. L'appli Spotify se déclare une fois sur developer.spotify.com ; son Client ID peut être mis dans `SP_DEFAULT_ID` (5 personnes au plus, à inscrire sur le site).

## Fonctionnalités
- **Séances** : routines (Push / Pull / Legs fournies, modifiables), séance libre, chrono de séance
- **Saisie rapide** : charge × reps, valeurs de la séance précédente pré-remplies, séries d'échauffement / drop set / échec, notes par exercice et par séance
- **Repos automatique** après chaque série, ±15 s, son à la fin, réglable par exercice
- **Records** détectés automatiquement (1RM estimé, charge max, reps)
- **Historique** : calendrier 16 semaines, recherche, modification, « refaire cette séance »
- **Progrès** : volume et fréquence hebdo, répartition par muscle, courbes par exercice, meilleures charges par reps
- **Poids corporel** avec courbe
- **Outils** : calculateur 1RM (+ pourcentages), calculateur de disques, chrono libre
- **~80 exercices** + exercices perso (poids×reps, poids du corps, durée)
- **Sauvegarde** : export / import JSON, export CSV
- Thème sombre / clair / auto, écran maintenu allumé en séance

## Développement
- Web : `python3 -m http.server` puis http://localhost:8000. Après une modification, incrémenter `VERSION` dans `sw.js`.
- iOS : `npm ci && npm run build:web && npx cap add ios && npx cap open ios` (sur Mac). Sinon le workflow `.github/workflows/ios.yml` compile `Muscu.ipa` et le publie dans les Releases.
