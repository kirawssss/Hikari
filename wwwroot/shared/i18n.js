// Hikari — English for people whose Windows is not in French.
// The pages are written in French; this layer swaps every visible text (and tooltips / placeholders) for its English
// version as it appears on screen. Language: "auto" (Windows language), "fr" or "en", stored in localStorage.
(function () {
  "use strict";
  const pref = (() => { try { return localStorage.getItem("hikari.lang") || "auto"; } catch { return "auto"; } })();
  const sys = (navigator.languages && navigator.languages[0]) || navigator.language || "fr";
  const lang = pref === "auto" ? (/^fr\b/i.test(sys) ? "fr" : "en") : pref;
  window.HIKARI_LANG = lang;
  window.HikariI18n = {
    lang, pref,
    set(v) { try { localStorage.setItem("hikari.lang", v); } catch { } },
    t: (s) => s,
  };
  document.documentElement.lang = lang;
  if (lang === "fr") return;

  // ------------------------------------------------------------------ dictionary (French → English)
  const D = {
    "Erreur": "Error", "Écran": "Screen", "écran": "screen", "tous les écrans": "all screens",
    "Découvrir": "Discover", "Bibliothèque": "Library", "Écrans": "Screens", "Widgets": "Widgets", "Playlists": "Playlists", "Réglages": "Settings",
    "Appliquer sur": "Apply to", "Tous": "All", "En pause": "Paused", "En ce moment": "Now showing", "PAUSE": "PAUSED", "Reprendre": "Resume", "Pause": "Pause", "Suivant": "Next",
    "Appliqué sur {0}": "Applied to {0}", "Anime": "Anime",
    "Des centaines de milliers d'illustrations anime et manga, animées par Hikari : parallaxe, pétales de sakura, pluie, lucioles…": "Hundreds of thousands of anime and manga artworks, brought to life by Hikari: parallax, sakura petals, rain, fireflies…",
    "Vidéos HD et 4K libres de droits : nature, villes, néons, espace, abstrait.": "Royalty-free HD and 4K videos: nature, cities, neon, space, abstract.",
    "Encore des milliers de vidéos libres de droits, idéales en boucle.": "Thousands more royalty-free videos, made for looping.",
    "Mon catalogue": "My catalog", "Tes propres liens vidéo et les catalogues partagés que tu as ajoutés dans les réglages.": "Your own video links and the shared catalogs you added in the settings.",
    "Rechercher : personnage, anime, ambiance…": "Search: character, anime, mood…", "Rechercher des vidéos…": "Search videos…",
    "Paysage": "Landscape", "Portrait": "Portrait", "Top": "Top", "Récents": "Latest", "Populaires": "Popular", "Aléatoire": "Random",
    "Lien YouTube": "YouTube link", "Ajouter un lien": "Add a link",
    "Images : wallhaven.cc (filtre tout public actif)": "Images: wallhaven.cc (safe-for-work filter on)",
    "Trouve un fond": "Find a wallpaper", "Choisis Images ou Vidéos, cherche un thème, puis clique « Appliquer » sur une carte. C'est tout.": "Pick Images or Videos, search a theme, then click \"Apply\" on a card. That's it.",
    "Choisis l'écran": "Pick the screen", "Ici, tu décides quel écran reçoit le fond : tous, ou un seul.": "Here you choose which screen gets the wallpaper: all of them, or just one.",
    "Ta bibliothèque": "Your library", "Tous tes fonds sont rangés ici. Glisse tes propres vidéos et images dans la fenêtre pour les ajouter.": "All your wallpapers live here. Drop your own videos and pictures on the window to add them.",
    "Ajoute des widgets": "Add widgets", "Horloge, musique, météo… posés sur ton fond d'écran, là où tu veux.": "Clock, music, weather… placed on your wallpaper, wherever you like.",
    "Hikari se met en pause tout seul quand tu joues. Tu peux aussi le lancer avec Windows et revoir ce guide.": "Hikari pauses by itself while you play. You can also start it with Windows and replay this guide.",
    "Passer": "Skip", "Suivant": "Next", "C'est parti": "Let's go", "Guide de démarrage": "Getting started", "Revoir la visite rapide de Hikari": "Replay the quick tour of Hikari", "Revoir le guide": "Replay the guide",
    "Clique sur un widget pour le régler": "Click a widget to adjust it", "Raccourcis": "Shortcuts",
    "Glisser : déplacer · Coins : agrandir · Rond du haut : tourner · Ctrl+Z annuler · Ctrl+D dupliquer · Suppr effacer · Maj+clic : plusieurs · Alt : sans aimant": "Drag: move · Corners: resize · Top dot: rotate · Ctrl+Z undo · Ctrl+D duplicate · Del remove · Shift+click: several · Alt: no snapping",
    "Des milliers de fonds animés en 4K : anime, jeux, villes la nuit, nature, cyberpunk… Sans compte ni clé.": "Thousands of 4K live wallpapers: anime, games, cities at night, nature, cyberpunk… No account, no key.",
    "Fonds animés fournis par MotionBGs, avec leur accord": "Live wallpapers provided by MotionBGs, with their permission", "Vient de MotionBGs": "From MotionBGs",
    "Tous les fonds d'écran en une seule recherche : paysages, villes, espace, art, anime…": "Every wallpaper in one search: landscapes, cities, space, art, anime…",
    "Tous les fonds animés en une seule recherche : MotionBGs, MoeWalls, DesktopHut, Wallpaper Waifu (et Pexels, Pixabay si tu as une clé).": "Every live wallpaper in one search: MotionBGs, MoeWalls, DesktopHut, Wallpaper Waifu (and Pexels, Pixabay if you have a key).",
    "Fonds animés de MotionBGs, MoeWalls, DesktopHut et Wallpaper Waifu, avec leur accord. Chaque fond indique d'où il vient.": "Live wallpapers from MotionBGs, MoeWalls, DesktopHut and Wallpaper Waifu, with their permission. Each one shows where it comes from.",
    "Tous les sites": "All sites", "Site": "Site",
    "Pour toi": "For you",
    "Choisis pour toi d'après ce que tu regardes, ouvres, télécharges et gardes. Plus tu explores, plus c'est juste. Tout reste sur ton PC.": "Picked for you from what you look at, open, download and keep. The more you explore, the better it gets. Everything stays on your PC.",
    "Hikari apprend de ce que tu regardes, sur ce PC uniquement. Rien n'est envoyé. Tu peux tout effacer dans les réglages.": "Hikari learns from what you look at, on this PC only. Nothing is sent. You can erase it all in Settings.",
    "Rien encore : explore « Pour toi » ou Découvrir, Hikari apprendra.": "Nothing yet: explore For you or Discover and Hikari will learn.",
    "Recommandations « Pour toi »": "For you recommendations",
    "Hikari retient les fonds que tu regardes, ouvres, télécharges et gardes pour t'en proposer d'autres. Tout reste sur ce PC, rien n'est envoyé.": "Hikari remembers the wallpapers you look at, open, download and keep to suggest others. Everything stays on this PC, nothing is sent.",
    "Ce que Hikari pense que tu aimes": "What Hikari thinks you like",
    "Oublier mes goûts": "Forget my tastes",
    "Efface tout ce que Hikari a appris. « Pour toi » repart de zéro.": "Erases everything Hikari has learned. For you starts over.",
    "Oublier": "Forget",
    "Thème : {0}": "Theme: {0}",
    "Hikari a tout oublié": "Hikari forgot everything",
    "Tous les fonds d'écran en une seule recherche : wallhaven, UHDPaper, WallpapersCraft, WallpaperCave, Desktop Nexus, Wallpapers.com.": "Every wallpaper in one search: wallhaven, UHDPaper, WallpapersCraft, WallpaperCave, Desktop Nexus, Wallpapers.com.",
    "Tous les fonds animés en une seule recherche : MotionBGs, MoeWalls, DesktopHut, Wallpaper Waifu, LiveWallpapers4Free (et Pexels, Pixabay si tu as une clé).": "Every live wallpaper in one search: MotionBGs, MoeWalls, DesktopHut, Wallpaper Waifu, LiveWallpapers4Free (and Pexels, Pixabay if you have a key).",
    "Les sites partenaires ont donné leur accord. Chaque fond indique d'où il vient.": "The partner sites gave their permission. Each wallpaper shows where it comes from.",
    "Plus de 4 000 fonds animés jusqu'en 4K : anime, jeux, nature, films… Sans compte ni clé.": "Over 4,000 live wallpapers up to 4K: anime, games, nature, movies… No account, no key.",
    "Fonds 4K et versions téléphone : anime, jeux, science-fiction, paysages. Animés par Hikari.": "4K wallpapers with phone versions: anime, games, sci-fi, landscapes. Animated by Hikari.",
    "Des centaines de milliers de fonds de tous les genres, recadrés à la taille de ton écran. Animés par Hikari.": "Hundreds of thousands of wallpapers of every kind, cut to your screen size. Animated by Hikari.",
    "Des albums entiers par thème : cherche un mot, Hikari ouvre les meilleurs albums. Animés par Hikari.": "Whole albums by theme: search a word, Hikari opens the best albums. Animated by Hikari.",
    "Une très grande communauté de fonds d'écran, dans toutes les catégories. Animés par Hikari.": "A huge wallpaper community, in every category. Animated by Hikari.",
    "Un immense catalogue de fonds par thème, pour ordinateur et téléphone. Animés par Hikari.": "A huge catalogue of wallpapers by theme, for desktop and phone. Animated by Hikari.",
    "Vient de LiveWallpapers4Free": "From LiveWallpapers4Free", "Vient de UHDPaper": "From UHDPaper", "Vient de WallpapersCraft": "From WallpapersCraft",
    "Vient de WallpaperCave": "From WallpaperCave", "Vient de Desktop Nexus": "From Desktop Nexus", "Vient de Wallpapers.com": "From Wallpapers.com",
    "Fonds animés fournis par LiveWallpapers4Free, avec leur accord": "Live wallpapers provided by LiveWallpapers4Free, with their permission",
    "Fonds d'écran fournis par UHDPaper, avec leur accord": "Wallpapers provided by UHDPaper, with their permission",
    "Fonds d'écran fournis par WallpapersCraft, avec leur accord": "Wallpapers provided by WallpapersCraft, with their permission",
    "Fonds d'écran fournis par WallpaperCave, avec leur accord": "Wallpapers provided by WallpaperCave, with their permission",
    "Fonds d'écran fournis par Desktop Nexus, avec leur accord": "Wallpapers provided by Desktop Nexus, with their permission",
    "Fonds d'écran fournis par Wallpapers.com, avec leur accord": "Wallpapers provided by Wallpapers.com, with their permission",
    "Fonds animés fournis par MoeWalls, avec leur accord": "Live wallpapers provided by MoeWalls, with their permission", "Vient de MoeWalls": "From MoeWalls",
    "Fonds animés fournis par DesktopHut, avec leur accord": "Live wallpapers provided by DesktopHut, with their permission", "Vient de DesktopHut": "From DesktopHut",
    "Fonds animés fournis par Wallpaper Waifu, avec leur accord": "Live wallpapers provided by Wallpaper Waifu, with their permission", "Vient de Wallpaper Waifu": "From Wallpaper Waifu",
    "Fonds animés anime et jeux vidéo, souvent en 4K. Sans compte ni clé.": "Anime and video game live wallpapers, often in 4K. No account, no key.",
    "Fonds animés de tous les genres : jeux, anime, nature, voitures, espace… Sans compte ni clé.": "Live wallpapers of every kind: games, anime, nature, cars, space… No account, no key.",
    "Fonds animés anime, fantasy et jeux. Sans compte ni clé.": "Anime, fantasy and game live wallpapers. No account, no key.",
    "Fonds d'écran": "Wallpapers", "Auto": "Auto", "Entier + flou": "Whole + blur",
    "Auto : un fond pensé pour l'autre sens d'écran (horizontal sur un écran vertical, ou l'inverse) est montré en entier sur une copie floutée de lui-même.": "Auto: a wallpaper made for the other screen shape (landscape on a portrait screen, or the reverse) is shown whole over a blurred copy of itself.", "Rechercher : montagne, ville, espace…": "Search: mountain, city, space…",
    "Paysages, villes, espace, nature, art numérique, minimalisme : des centaines de milliers de fonds en haute définition, animés par Hikari.": "Landscapes, cities, space, nature, digital art, minimalism: hundreds of thousands of HD wallpapers, brought to life by Hikari.",
    "Tes propres liens et les catalogues partagés que tu as ajoutés dans les réglages.": "Your own links and the shared catalogs you added in the settings.",
    "Fond d'écran": "Wallpaper",
    "Vidéos fournies par Pexels": "Videos provided by Pexels", "Vidéos fournies par Pixabay": "Videos provided by Pixabay",
    "Format d'un catalogue : liste JSON de { title, url, thumb, type, tags }": "Catalog format: JSON list of { title, url, thumb, type, tags }",
    "Ton catalogue est vide": "Your catalog is empty", "Aucun résultat": "No results",
    "Ajoute des liens directs vers des vidéos (.mp4, .webm) ou des images : Hikari les télécharge et les anime.": "Add direct links to videos (.mp4, .webm) or images: Hikari downloads and animates them.",
    "Essaie un autre mot-clé, en anglais de préférence.": "Try another keyword.",
    "Colle ta clé {0} ici": "Paste your {0} key here", "Une clé gratuite {0} est nécessaire": "A free {0} key is required",
    "Crée un compte gratuit sur {0}, copie ta clé d'API et colle-la ici. Elle reste sur ton PC.": "Create a free account on {0}, copy your API key and paste it here. It stays on your PC.",
    "Obtenir ma clé {0}": "Get my {0} key", "Enregistrer": "Save", "Clé enregistrée": "Key saved", "Impossible de charger": "Could not load", "Réessayer": "Retry",
    "Vidéo": "Video", "Image": "Image", "Téléchargé": "Downloaded", "Ajouter à la bibliothèque": "Add to library", "Appliquer": "Apply",
    "Ajouté à ta bibliothèque": "Added to your library", "Téléchargement impossible :": "Download failed:", "Source": "Source", "Appliquer sur {0}": "Apply to {0}",
    "Ruelle sous la pluie": "Alley in the rain", "anime, pluie, nuit": "anime, rain, night",
    "Colle un lien direct vers une vidéo (.mp4, .webm) ou une image. Il sera ajouté à « Mon catalogue ».": "Paste a direct link to a video (.mp4, .webm) or an image. It will be added to “My catalog”.",
    "Lien du fichier": "File link", "Titre": "Title", "Miniature (facultatif)": "Thumbnail (optional)", "Mots-clés (séparés par des virgules)": "Keywords (comma separated)",
    "Type": "Type", "Annuler": "Cancel", "Ajouter": "Add", "Le lien doit commencer par https://": "The link must start with https://", "Ajouté à ton catalogue": "Added to your catalog",
    "Importer depuis YouTube": "Import from YouTube",
    "Colle le lien d'une vidéo, choisis le passage à garder. Hikari ne conserve que ce passage, découpé proprement pour tourner en boucle sur ton bureau.": "Paste a video link and pick the part to keep. Hikari only keeps that part, cut cleanly to loop on your desktop.",
    "Analyser": "Analyze", "Impossible de lire cette vidéo": "Can't read this video", "Deux outils gratuits sont nécessaires": "Two free tools are needed",
    "Hikari utilise": "Hikari uses", "(lecture YouTube) et": "(YouTube reading) and",
    "(découpe vidéo). Manquant : {0}. Ils seront installés avec winget, l'installateur officiel de Windows.": "(video cutting). Missing: {0}. They will be installed with winget, the official Windows installer.",
    "Installer les outils": "Install the tools", "Installation en cours…": "Installing…", "Outils installés": "Tools installed",
    "Placer le début à la position du lecteur": "Set the start at the player position", "Placer la fin à la position du lecteur": "Set the end at the player position",
    "Qualité max": "Max quality", "Garder le son": "Keep the sound", "Sinon la vidéo est muette (plus léger)": "Otherwise the video is silent (lighter)",
    "Début": "Start", "Ici": "Here", "sélection": "selection", "Fin": "End", "Voir le passage en boucle": "Preview the loop", "Télécharger et appliquer sur {0}": "Download and apply to {0}",
    "long : fichier lourd": "long: heavy file", "Arrêter la boucle": "Stop the loop", "· avec son": "· with sound", "Téléchargement puis découpe…": "Downloading, then cutting…",
    "Passage ajouté à ta bibliothèque": "Clip added to your library", "Échec :": "Failed:", "Web": "Web", "Shader": "Shader",
    "Tous tes fonds : téléchargés, importés et générés. Glisse une carte sur un écran (en bas à gauche) pour l'y appliquer.": "All your wallpapers: downloaded, imported and generated. Drag a card onto a screen (bottom left) to apply it there.",
    "Tout": "All", "Favoris": "Favorites", "Vidéos": "Videos", "Images": "Images", "Shaders": "Shaders", "Filtrer…": "Filter…",
    "Importer des fichiers": "Import files", "Dossier web": "Web folder", "Importer un fond d'écran HTML (dossier contenant index.html)": "Import an HTML wallpaper (folder containing index.html)",
    "Pas encore de favoris": "No favorites yet", "Rien ici pour l'instant": "Nothing here yet",
    "Clique sur le cœur d'un fond pour le retrouver ici et le faire tourner avec « Suivant ».": "Click the heart on a wallpaper to find it here and cycle it with “Next”.",
    "Télécharge des fonds depuis Découvrir ou glisse tes propres fichiers dans la fenêtre.": "Download wallpapers from Discover or drop your own files into the window.",
    "Hikari · temps réel": "Hikari · real time", "Fond d'écran · wallhaven": "Wallpaper · wallhaven", "Importé": "Imported", "Anime · wallhaven": "Anime · wallhaven", "Favori": "Favorite", "Personnaliser": "Customize",
    "« {0} » importé": "“{0}” imported", "{0:d} fonds importés": "{0} wallpapers imported", "Aucun fichier compatible (vidéo, image, GIF, HTML)": "No supported file (video, image, GIF, HTML)",
    "Import impossible :": "Import failed:", "Supprimer": "Delete", "Renommer": "Rename", "Aperçu": "Preview", "Audio simulé": "Simulated audio", "Réinitialiser": "Reset",
    "Rendu": "Rendering", "Effets": "Effects", "Mouvement": "Motion", "Audio": "Audio", "Supprimer « {0} » ?": "Delete “{0}”?",
    "Le fichier sera effacé de ton PC. Tu pourras le retélécharger depuis Découvrir.": "The file will be erased from your PC. You can download it again from Discover.",
    "Supprimé": "Deleted", "Cadrage": "Framing", "Remplir": "Fill", "Ajuster": "Fit", "Étirer": "Stretch", "Position horizontale": "Horizontal position", "Position verticale": "Vertical position",
    "Lecture": "Playback", "Vitesse": "Speed", "Son de la vidéo": "Video sound", "Muet": "Muted", "Vitesse d'animation": "Animation speed", "Intensité": "Intensity",
    "Couleurs": "Colors", "Luminosité": "Brightness", "Saturation": "Saturation", "Contraste": "Contrast", "Teinte": "Hue", "Flou": "Blur", "Vignette": "Vignette",
    "Particules": "Particles", "Aucun": "None", "Sakura": "Sakura", "Pluie": "Rain", "Neige": "Snow", "Lucioles": "Fireflies", "Étoiles": "Stars", "Braises": "Embers",
    "Densité": "Density", "Couleur": "Color", "Laisse « Auto » pour la couleur naturelle de l'effet": "Leave “Auto” for the effect's natural color", "Auto": "Auto",
    "Profondeur": "Depth", "Parallaxe à la souris": "Mouse parallax", "Désactivée": "Off", "Zoom cinématique": "Cinematic zoom",
    "Lent travelling façon générique d'anime (effet Ken Burns)": "Slow anime-opening style pan (Ken Burns effect)",
    "Bouge la souris sur l'aperçu pour tester la parallaxe.": "Move the mouse over the preview to try the parallax.",
    "Les fonds web reçoivent le spectre audio via": "Web wallpapers receive the audio spectrum through", "(message": "(message",
    "Réaction à la musique": "Music reaction", "Intensité de la réaction": "Reaction strength", "Visualiseur": "Visualizer", "Barres": "Bars", "Anneau": "Ring", "Onde": "Wave",
    "Couleur du visualiseur": "Visualizer color", "Taille": "Size",
    "Chaque écran a son propre fond. Clique sur un écran pour le régler, ou glisses-y une carte de ta bibliothèque.": "Each screen has its own wallpaper. Click a screen to set it up, or drop a card from your library onto it.",
    "· principal": "· main", "EN PAUSE": "PAUSED", "Playlist « {0} »": "Playlist “{0}”", "Mettre ce fond sur tous les écrans": "Put this wallpaper on every screen",
    "{0} · en ce moment": "{0} · now", "Changer": "Change", "Partout": "Everywhere", "Appliqué sur tous les écrans": "Applied to every screen",
    "Playlist sur cet écran": "Playlist on this screen", "Aucune : fond fixe": "None: fixed wallpaper",
    "Les fonds de la playlist défilent automatiquement selon l'intervalle choisi. Ils restent en pause pendant que tu joues.": "The playlist's wallpapers change automatically at the chosen interval. They stay paused while you play.",
    "Gérer les playlists": "Manage playlists", "Playlist lancée": "Playlist started", "Playlist retirée": "Playlist removed",
    "Horloges, musique, paroles, PC, météo… Chaque fond a sa propre mise en page, et tes presets se posent sur n'importe quel fond.": "Clocks, music, lyrics, PC stats, weather… Each wallpaper has its own layout, and your presets fit on any wallpaper.",
    "Fond dont tu modifies les widgets": "Wallpaper whose widgets you are editing", "Éditer sur le bureau": "Edit on the desktop",
    "Le bureau passe en mode édition : clique « Terminé » quand tu as fini": "The desktop is now in edit mode: click “Done” when you are finished",
    "Aucun fond": "No wallpaper", "Ajoute d'abord un fond d'écran pour y poser des widgets.": "Add a wallpaper first to put widgets on it.", "Éditeur de widgets": "Widget editor",
    "Fais défiler tes fonds automatiquement. Une playlist par écran, avec ou sans ordre aléatoire.": "Cycle your wallpapers automatically. One playlist per screen, in order or shuffled.",
    "Nouvelle playlist": "New playlist", "Aucune playlist": "No playlists",
    "Crée une playlist « Nuit », « Chill » ou « Gaming » et laisse Hikari changer de fond toutes les X minutes.": "Create a “Night”, “Chill” or “Gaming” playlist and let Hikari change the wallpaper every X minutes.",
    "Créer ma première playlist": "Create my first playlist", "· aléatoire": "· shuffled", "Modifier": "Edit", "Lancer sur {0}": "Start on {0}",
    "Cette playlist est vide": "This playlist is empty", "Playlist lancée sur {0}": "Playlist started on {0}", "Playlist supprimée": "Playlist deleted", "Ma playlist": "My playlist",
    "Modifier la playlist": "Edit playlist", "Nom": "Name", "Changer toutes les": "Change every", "Fonds (": "Wallpapers (", "sélectionnés)": "selected)", "Playlist": "Playlist",
    "Playlist enregistrée": "Playlist saved", "Réglages non enregistrés :": "Settings not saved:",
    "Hikari est pensé pour ne rien coûter quand tu joues : le rendu s'arrête complètement dès qu'un jeu passe en plein écran.": "Hikari is built to cost nothing while you play: rendering stops completely as soon as a game goes full screen.",
    "Performances": "Performance", "Illimité": "Unlimited", "Images par seconde maximum": "Maximum frames per second", "Résolution des shaders": "Shader resolution",
    "Les vidéos utilisent le décodage matériel de ta carte graphique. Les shaders et effets respectent la limite de FPS. Une animation fixe (vidéo sans effet) ne consomme presque rien.": "Videos use your graphics card's hardware decoding. Shaders and effects follow the FPS limit. A plain video with no effect costs almost nothing.",
    "Mode jeu": "Game mode", "Pause automatique en plein écran": "Pause automatically in full screen",
    "Rendu stoppé et gelé (0 % GPU) quand un jeu ou une vidéo est en plein écran": "Rendering stopped and frozen (0% GPU) when a game or a video is full screen",
    "Mettre tous les écrans en pause": "Pause every screen", "Sinon, seul l'écran du jeu est mis en pause": "Otherwise only the game's screen is paused",
    "Système": "System", "Lancer avec Windows": "Start with Windows", "Hikari démarre discrètement près de l'horloge": "Hikari starts quietly next to the clock",
    "Animations réduites": "Reduced motion", "Interface plus sobre, moins d'effets": "Calmer interface, fewer effects", "Fond de l'interface": "Window background",
    "Graphe : des nœuds reliés qui suivent ta souris (clique dans le vide pour les disperser). Aurore : des nappes de couleur.": "Graph: linked nodes that follow your mouse (click on empty space to scatter them). Aurora: soft color waves.",
    "Graphe": "Graph", "Aurore": "Aurora", "Bibliothèques en ligne": "Online libraries", "Obtenir une clé": "Get a key",
    "Clé Pexels (vidéos)": "Pexels key (videos)", "Gratuite, à créer sur pexels.com": "Free, create it on pexels.com", "Clé Pixabay (vidéos)": "Pixabay key (videos)",
    "Gratuite, à créer sur pixabay.com": "Free, create it on pixabay.com", "Clé Wallhaven (facultative)": "Wallhaven key (optional)", "Pas nécessaire pour l'anime tout public": "Not needed for safe-for-work anime",
    "Stockage": "Storage", "{0:n} utilisés": "{0} used", "limite {0:n}": "limit {0}", "Ouvrir le dossier": "Open folder", "Taille max des téléchargements": "Max size of downloads",
    "Au-delà, les fonds téléchargés les plus anciens sont effacés. Tes favoris et tes imports ne le sont jamais.": "Beyond that, the oldest downloaded wallpapers are erased. Your favorites and imports never are.",
    "Catalogues partagés": "Shared catalogs", "Ajoute l'URL d'un fichier JSON (sur GitHub, par exemple) pour partager une collection avec tes amis.": "Add the URL of a JSON file (on GitHub, for example) to share a collection with your friends.",
    "Mises à jour": "Updates", "Rechercher": "Check", "Version installée :": "Installed version:", "Recherche en cours…": "Checking…",
    "La version {0} est disponible.": "Version {0} is available.", "Tu as la dernière version.": "You have the latest version.", "Tu as la dernière version de Hikari": "You have the latest version of Hikari",
    "Rechercher automatiquement": "Check automatically",
    "Au démarrage, à chaque ouverture et toutes les heures, Hikari regarde s'il existe une nouvelle version sur GitHub. Rien n'est installé sans ton accord.": "At startup, each time the window opens and every hour, Hikari looks for a new version on GitHub. Nothing is installed without your approval.",
    "À propos": "About", "Hikari {0}": "Hikari {0}", "Moteur de fonds d'écran animés. Vidéos, images animées, pages web, shaders GPU et réaction à la musique.": "Animated wallpaper engine. Videos, animated pictures, web pages, GPU shaders and music reaction.",
    "Plus tard": "Later", "Hikari {0} est disponible": "Hikari {0} is available", "Nouveautés": "What's new", "Mettre à jour": "Update", "· {0} Mo": "· {0} MB",
    "Téléchargement… {0} %": "Downloading… {0}%", "Installation, Hikari va redémarrer…": "Installing, Hikari will restart…", "La mise à jour a échoué": "The update failed",
    "Version actuelle : {0}": "Current version: {0}", "En cours…": "Working…", "Hikari est à jour : version {0}": "Hikari is up to date: version {0}",
    "La mise à jour n'a pas pu être installée. Tes fichiers n'ont pas changé.": "The update could not be installed. Your files were not changed.",
    "Langue": "Language", "Langue de Windows": "Windows language", "Langue de l'interface (redémarre la fenêtre)": "Interface language (reloads the window)",
    // editor
    "Mode édition : déplace tes widgets directement sur l'écran": "Edit mode: move your widgets right on the screen", "« {0} » ajouté": "“{0}” added", "· verrouillé": "· locked",
    "Copié": "Copied", "Enregistré": "Saved", "Double-clic pour saisir une valeur": "Double-click to type a value", "Automatique": "Automatic", "Police": "Font",
    "Rechercher, ou taper le nom d'une police installée…": "Search, or type the name of an installed font…", "Choisir une police": "Choose a font", "Utiliser « {0} »": "Use “{0}”",
    "Police Windows ou Google Fonts": "Windows font or Google Fonts", "…ou coller l'adresse d'une image / d'un GIF": "…or paste the address of an image / GIF", "Choisir un fichier": "Choose a file",
    "Impossible :": "Failed:", "Point d'ancrage": "Anchor point",
    "Le point qui reste fixe quand le contenu change de taille (ex. à droite pour un widget collé au bord droit).": "The point that stays put when the content changes size (e.g. right for a widget stuck to the right edge).",
    "Fermer": "Close", "Afficher / masquer les panneaux": "Show / hide panels", "Panneaux": "Panels", "Terminé": "Done", "Enregistré automatiquement": "Saved automatically",
    "Annuler (Ctrl+Z)": "Undo (Ctrl+Z)", "Rétablir (Ctrl+Y)": "Redo (Ctrl+Y)", "Aimanter aux bords, au centre et aux autres widgets (Alt pour ignorer)": "Snap to edges, center and other widgets (Alt to ignore)",
    "Essayer les boutons des widgets": "Try the widgets' buttons", "Voir le résultat sans les cadres": "See the result without frames", "Aimants": "Snapping", "Tester": "Test",
    "Clique sur les boutons des widgets pour les essayer": "Click the widgets' buttons to try them", "Retour à l'édition": "Back to editing", "Calques": "Layers", "Presets": "Presets",
    "Rechercher un widget…": "Search a widget…", "{0:d} styles": "{0} styles", "Aucun widget sur ce fond": "No widget on this wallpaper",
    "Ajoute-en depuis l'onglet « Ajouter », ou applique un preset.": "Add some from the “Add” tab, or apply a preset.", "Afficher": "Show", "Masquer": "Hide",
    "Déverrouiller": "Unlock", "Verrouiller": "Lock", "Monter": "Move up", "Descendre": "Move down", "Remplacer ce preset par la mise en page actuelle": "Replace this preset with the current layout",
    "Appliquer à d'autres fonds": "Apply to other wallpapers", "{0:d} widget{1:s}": "{0} widget{1}", "Utiliser": "Use", "Autres fonds…": "Other wallpapers…", "Preset « {0} » appliqué": "Preset “{0}” applied",
    "{0} widget(s) ajouté(s)": "{0} widget(s) added", "Preset mis à jour": "Preset updated", "Supprimer le preset « {0} » ?": "Delete the preset “{0}”?", "Preset supprimé": "Preset deleted",
    "Nom du preset": "Preset name", "Enregistrer comme preset": "Save as preset", "Ajoute d'abord des widgets": "Add widgets first", "Preset {0:d}": "Preset {0}", "Preset « {0} » enregistré": "Preset “{0}” saved",
    "Mes presets": "My presets", "Tes presets apparaîtront ici.": "Your presets will show up here.", "Presets Hikari": "Hikari presets", "Mise en page par défaut": "Default layout",
    "Utiliser celle-ci par défaut": "Use this one by default", "Mise en page par défaut enregistrée": "Default layout saved", "Aucune par défaut": "No default", "Plus de mise en page par défaut": "No more default layout",
    "Ce fond suit la mise en page par défaut": "This wallpaper uses the default layout",
    "Les widgets propres à ce fond seront remplacés par la mise en page par défaut. Continuer ?": "This wallpaper's own widgets will be replaced by the default layout. Continue?",
    "Ce fond suit maintenant la mise en page par défaut": "This wallpaper now uses the default layout", "Bibliothèque indisponible": "Library unavailable", "Appliquer « {0} » à d'autres fonds": "Apply “{0}” to other wallpapers",
    "Les widgets sont copiés : chaque fond garde ensuite sa propre version, que tu peux retoucher.": "The widgets are copied: each wallpaper then keeps its own version, which you can edit.",
    "Tout sélectionner": "Select all", "0 fond": "0 wallpapers", "{0:d} fond{1:s}": "{0} wallpaper{1}", "A déjà des widgets": "Already has widgets", "Sur ces fonds": "On these wallpapers",
    "Remplacer leurs widgets": "Replace their widgets", "Ajouter aux leurs": "Add to theirs", "Choisis au moins un fond": "Pick at least one wallpaper", "Appliqué à {0} fond(s)": "Applied to {0} wallpaper(s)",
    "Sélectionne un widget": "Select a widget",
    "Clique sur un widget pour le régler, glisse-le pour le déplacer, tire les coins pour l'agrandir et le rond du haut pour le tourner.": "Click a widget to set it up, drag it to move it, pull the corners to resize it and the top dot to rotate it.",
    "Suppr": "Del", "Maj": "Shift", "+ clic : plusieurs": "+ click: several", "sans aimant": "no snapping", "Flèches : déplacer": "Arrows: move", "Widget": "Widget", "Texte": "Text", "Fond": "Background",
    "Position": "Position", "Dupliquer": "Duplicate", "Copier le style": "Copy style", "Style copié : sélectionne un autre widget et colle-le": "Style copied: select another widget and paste it",
    "Coller le style": "Paste style", "Copie d'abord le style d'un widget": "Copy a widget's style first", "Style": "Style",
    "Ce widget n'a pas de réglage particulier : personnalise-le dans les onglets Texte, Fond et Effets.": "This widget has no specific settings: customize it in the Text, Background and Effects tabs.",
    "Graisse": "Weight", "Taille du texte": "Text size", "Alignement": "Alignment", "Centre": "Center", "Droite": "Right", "Gauche": "Left", "Italique": "Italic", "MAJUSCULES": "UPPERCASE",
    "Espacement des lettres": "Letter spacing", "Interligne": "Line height", "Couleur du texte": "Text color", "Dégradé vers…": "Gradient to…", "Pas de dégradé": "No gradient",
    "Angle du dégradé": "Gradient angle", "Couleur d'accent": "Accent color", "Accent = couleur de la pochette": "Accent = album art color", "S'accorde à la musique en cours": "Matches the music playing",
    "Relief": "Depth", "Ombre du texte": "Text shadow", "Contour": "Outline", "Couleur du contour": "Outline color", "Verre": "Glass", "Uni": "Solid", "Dégradé": "Gradient", "Néon": "Neon",
    "Papier": "Paper", "Couleur 2": "Color 2", "Opacité du fond": "Background opacity", "Flou derrière": "Background blur", "Arrondi": "Roundness", "Marge intérieure": "Padding",
    "Bordure": "Border", "Couleur de bordure": "Border color", "Opacité de la bordure": "Border opacity", "Ombre portée": "Drop shadow",
    "Sans fond, le widget flotte directement sur ton fond d'écran.": "Without a background, the widget floats right on your wallpaper.", "Lumière": "Light", "Halo lumineux": "Glow",
    "Couleur du halo": "Glow color", "Accent": "Accent", "Animation en continu": "Looping animation", "Aucune": "None", "Flotter": "Float", "Balancer": "Sway", "Pulser": "Pulse",
    "Rebondir": "Bounce", "Respirer": "Breathe", "Néon qui grésille": "Flickering neon", "Arc-en-ciel": "Rainbow", "Tourner": "Spin", "Gélatine": "Jelly", "Lévitation 3D": "3D levitation",
    "Vitesse de l'animation": "Animation speed", "Apparition": "Entrance", "Fondu": "Fade", "Monte": "Rise", "Glisse": "Slide", "Interaction": "Interaction", "Danse sur les basses": "Dance to the bass",
    "Non": "No", "Accroché au fond d'écran": "Pinned to the wallpaper", "Bouge et zoome avec le fond quand il suit ta souris": "Moves and zooms with the wallpaper when it follows your mouse",
    "Profondeur (suit la souris)": "Depth (follows the mouse)", "Transformations": "Transforms", "Inclinaison 3D verticale": "Vertical 3D tilt", "Inclinaison 3D horizontale": "Horizontal 3D tilt",
    "Opacité": "Opacity", "Mode de fusion": "Blend mode", "Superposition claire (screen)": "Screen", "Incrustation (overlay)": "Overlay", "Lumière douce": "Soft light", "Produit (multiply)": "Multiply",
    "Différence": "Difference", "Exclusion": "Exclusion", "CSS personnalisé": "Custom CSS", "Règles CSS (« & » = ce widget)": "CSS rules (“&” = this widget)", "Rotation": "Rotation",
    "Aligner sur l'écran": "Align on screen", "Haut": "Top", "Milieu": "Middle", "Bas": "Bottom", "Calque": "Layer", "Tout devant": "Bring to front", "Avancer": "Bring forward",
    "Reculer": "Send backward", "Tout derrière": "Send to back", "Nom du calque": "Layer name", "Empêche de le déplacer par erreur": "Prevents moving it by mistake",
    "Cliquable sur le bureau": "Clickable on the desktop", "Désactive-le si le widget gêne tes icônes": "Turn it off if the widget gets in the way of your icons",
    "{0:d} widgets sélectionnés": "{0} widgets selected",
    "Flou de mouvement au ralenti": "Motion blur when slowed", "Désactivé": "Off",
    // 1.4.6 — cheer
    "♡ Encourager la barre": "♡ Cheer the bar on", "Ça ne change rien à la barre, mais ça lui fait plaisir": "It changes nothing for the bar, but it makes it happy",
    // 1.4.6
    "Ralenti fluide": "Smooth slow motion", "Me le proposer": "Ask me", "Toujours": "Always", "Jamais": "Never", "Calculs": "Work",
    "Fondu entre les images": "Fade between frames", "En attendant (ou sans calcul), la vidéo passe en douceur d'une image à l'autre": "Meanwhile (or without the work), the video fades gently from one frame to the next",
    "Une vidéo ralentie a moins d'images par seconde. Quand tu en ralentis une, Hikari peut calculer les images manquantes, une seule fois, et garder le résultat.": "A slowed video has fewer frames per second. When you slow one down, Hikari can work out the missing frames, once, and keep the result.",
    "Au ralenti, ta vidéo a moins d'images par seconde. Hikari peut calculer les images manquantes pour qu'elle reste fluide (quelques minutes).": "Slowed down, your video has fewer frames per second. Hikari can work out the missing frames to keep it smooth (a few minutes).",
    "Rendre fluide": "Make it smooth", "Suivre": "Follow", "Effacer les terminés": "Clear finished", "Fermer": "Close", "Annuler": "Cancel", "Retirer": "Remove",
    "Ta vidéo est en cours d'amélioration. Elle sera plus fluide dans quelques minutes ; en attendant, elle passe en fondu d'une image à l'autre.": "Your video is being improved. It will be smoother in a few minutes; meanwhile it fades from one frame to the next.",
    "Hikari calcule les images manquantes des vidéos ralenties, une à la fois, sans gêner le reste du PC. Tu peux fermer cette fenêtre : le calcul continue.": "Hikari works out the missing frames of slowed videos, one at a time, without slowing the rest of the PC. You can close this window: the work goes on.",
    "Aucun calcul en cours. Ralentis une vidéo pour qu'Hikari te le propose.": "Nothing in progress. Slow a video down and Hikari will offer it.",
    "Installer ffmpeg ?": "Install ffmpeg?", "Plus tard": "Later", "Installer": "Install", "En attente": "Waiting", "Prêt, déjà en place": "Ready, already in use", "Annulé": "Cancelled",
    // 1.4.5
    "Vitesse des animations": "Animation speed", "Mouvement": "Motion", "Aux vitesses extrêmes, le son de la vidéo est coupé. Le volume général et « Couper le son » sont dans les réglages.": "At extreme speeds the video's sound is cut. The general volume and “Mute” are in the settings.",
    "Son et téléchargements": "Sound and downloads", "Volume général des fonds": "Wallpaper volume", "Couper le son de tous les fonds": "Mute all wallpapers", "Aussi dans le menu de l'icône près de l'horloge": "Also in the menu of the icon near the clock",
    "Qualité des téléchargements": "Download quality", "Mon écran": "My screen", "Maximum": "Maximum",
    "La plus grande taille que Hikari télécharge, quand le site en propose plusieurs (Pexels, Pixabay, MotionBGs, LiveWallpapers4Free). « Mon écran » prend la taille de ton plus grand écran, « Maximum » le plus gros fichier disponible (jusqu'à 8K). Les autres sites n'ont qu'une taille.": "The largest size Hikari downloads, when the site offers several (Pexels, Pixabay, MotionBGs, LiveWallpapers4Free). “My screen” uses the size of your biggest screen, “Maximum” the biggest file there is (up to 8K). The other sites have only one size.",
    // 1.4.2
    "Annuler": "Undo", "Fond précédent remis": "Previous wallpaper restored", "Fond précédent remis, le nouveau est retiré": "Previous wallpaper restored, the new one removed",
    "Appliqué sur {0}": "Applied to {0}", "Plus comme ça": "More like this", "Pas pour moi": "Not for me", "Compris : moins de fonds comme celui-ci": "Got it: fewer wallpapers like this one",
    "Plus de fonds comme « {0} »": "More wallpapers like “{0}”", "{0}, ouvrir l'aperçu": "{0}, open the preview",
    "Filtres": "Filters", "Filtres · {0:d}": "Filters · {0}", "Couleur dominante": "Main colour", "Ambiance": "Mood", "Clair": "Light", "Sombre": "Dark", "Sans personnage": "No characters", "Tout effacer": "Clear all",
    "Rouge": "Red", "Orange": "Orange", "Jaune": "Yellow", "Vert": "Green", "Bleu": "Blue", "Violet": "Purple", "Rose": "Pink", "Noir et blanc": "Black and white",
    "{0} ne répond pas en ce moment : les autres sites sont affichés.": "{0} is not answering right now: the other sites are shown.",
    "{0} ne répondent pas en ce moment : les autres sites sont affichés.": "{0} are not answering right now: the other sites are shown.",
    "Qu'est-ce qui te plaît ?": "What do you like?", "Choisis au moins 3 ambiances : « Pour toi » partira de là, puis apprendra de ce que tu regardes. Tout reste sur ce PC.": "Pick at least 3 moods: “For you” starts from there, then learns from what you look at. Everything stays on this PC.",
    "Passer": "Skip", "Choisis encore {0:d}": "Pick {0} more", "C'est parti": "Let's go", "Voilà une première sélection pour toi": "Here is a first selection for you",
    "Pluie": "Rain", "Nature": "Nature", "Cyberpunk": "Cyberpunk", "Espace": "Space", "Ville la nuit": "City at night", "Océan": "Ocean", "Fantasy": "Fantasy", "Jeux vidéo": "Video games",
    "Minimaliste": "Minimalist", "Sakura": "Sakura", "Montagnes": "Mountains", "Voitures": "Cars", "Lo-fi": "Lo-fi", "Coucher de soleil": "Sunset",
    "Au quotidien": "Every day", "Raccourcis clavier": "Keyboard shortcuts", "Partout dans Windows : Ctrl+Alt+→ fond suivant, Ctrl+Alt+Espace pause, Ctrl+Alt+F favori (fond sous la souris)": "Anywhere in Windows: Ctrl+Alt+→ next wallpaper, Ctrl+Alt+Space pause, Ctrl+Alt+F favourite (wallpaper under the mouse)",
    "Pause sur batterie": "Pause on battery", "Sur un portable débranché, les fonds restent figés pour économiser la batterie. Ils repartent dès que tu rebranches.": "On an unplugged laptop, wallpapers stay still to save battery. They start again as soon as you plug in.",
    "Écran de verrouillage assorti": "Matching lock screen", "Une image du fond de ton écran principal, widgets compris, devient l'écran de verrouillage de Windows à chaque changement.": "A picture of your main screen's wallpaper, widgets included, becomes the Windows lock screen at every change.",
    "Mettre à jour": "Update", "Écran de verrouillage mis à jour": "Lock screen updated", "Windows a refusé de changer l'écran de verrouillage : {0}": "Windows refused to change the lock screen: {0}",
    "Selon l'heure": "By time of day", "Changer de fond selon le moment de la journée": "Change wallpaper with the time of day", "Sur tous les écrans. Une case vide garde le fond du moment précédent.": "On every screen. An empty slot keeps the wallpaper of the slot before.",
    "Matin": "Morning", "Journée": "Day", "Soirée": "Evening", "Nuit": "Night", "dès {0}": "from {0}", "Garder le précédent": "Keep the previous one",
    "Ce qui prend le plus de place": "What takes the most room", "Aucun fond téléchargé pour l'instant.": "No downloaded wallpaper yet.", "Libérer de l'espace": "Free up space", "Libérer {0}": "Free {0}",
    " · affiché": " · shown", " · favori": " · favourite", "Supprimé": "Deleted", "Nouveau": "New",
    "Cliquable sur ton bureau.": "Clickable on your desktop.", "Ses boutons marchent directement sur le fond d'écran, sans ouvrir Hikari.": "Its buttons work right on the wallpaper, without opening Hikari.",
    "Partager": "Share", "Enregistre cette mise en page dans un petit fichier à envoyer à un ami, ou ouvre celui qu'on t'a envoyé.": "Save this layout as a small file to send to a friend, or open one you were sent.",
    "Exporter": "Export", "Importer": "Import", "Enregistré : {0}": "Saved: {0}", "Kits prêts à l'emploi": "Ready-made kits", "Des widgets déjà groupés : ils bougent et réagissent à la musique ensemble.": "Widgets already grouped: they move and react to the music together.",
    "Kit · Lecteur Spotify": "Kit · Spotify player", "Kit · Bureau zen": "Kit · Zen desk", "Kit · Gamer": "Kit · Gamer",
    "Grouper": "Group", "Dégrouper": "Ungroup", "Groupe défait": "Group ungrouped", "Groupe": "Group", "Groupe {0:d}": "Group {0}", "Nom du groupe": "Group name",
    "{0:d} widgets accrochés ensemble": "{0} widgets linked together", "{0:d} widgets accrochés : ils bougent ensemble": "{0} widgets linked: they move together",
    "Sélectionne au moins deux widgets (Maj + clic)": "Select at least two widgets (Shift + click)",
    "Accroche-les en un groupe pour les déplacer, les agrandir et les animer comme un seul objet (Ctrl + G).": "Link them into a group to move, resize and animate them as one object (Ctrl + G).",
    "Mouvement commun": "Shared motion", "Mouvement": "Motion", "Taille et position": "Size and position", "Taille du groupe": "Group size",
    "Appliqué au groupe entier, autour de son centre : chaque widget fait exactement le même mouvement, au même instant.": "Applied to the whole group, around its centre: every widget makes exactly the same motion, at the same moment.",
    "Glisse un widget du groupe pour déplacer tout le groupe. Alt + clic choisit un seul widget pour régler son contenu.": "Drag any widget of the group to move the whole group. Alt + click picks a single widget to set its content.",
    "Ce widget fait partie de « {0} » : il bouge avec le groupe (animation, basses, profondeur). Règle le mouvement sur le groupe.": "This widget belongs to “{0}”: it moves with the group (animation, bass, depth). Set the motion on the group.",
    "Régler le groupe": "Edit the group", "Défaire le groupe": "Ungroup", "Clique pour choisir tout le groupe": "Click to select the whole group", "Déplace-les ensemble ou aligne-les": "Move them together or align them", "Aligner à gauche": "Align left", "Centrer": "Center",
    "Aligner à droite": "Align right", "Aligner en haut": "Align top", "Aligner en bas": "Align bottom", "Répartir à l'horizontale": "Distribute horizontally", "Répartir à la verticale": "Distribute vertically",
    "Répartition": "Distribution", "Taille de tous": "Size of all",
    // widget catalog
    "Moderne": "Modern", "Affiche": "Poster", "Néon & futur": "Neon & future", "Rétro & pixel": "Retro & pixel", "Manuscrit": "Handwritten", "Élégant": "Elegant", "Japonais": "Japanese",
    "Il est": "It's", "Bonjour": "Good morning", "Bon après-midi": "Good afternoon", "Bonsoir": "Good evening", "Bonne nuit": "Good night",
    "Nouvelle lune": "New moon", "Premier croissant": "Waxing crescent", "Premier quartier": "First quarter", "Gibbeuse croissante": "Waxing gibbous", "Pleine lune": "Full moon",
    "Gibbeuse décroissante": "Waning gibbous", "Dernier quartier": "Last quarter", "Dernier croissant": "Waning crescent",
    "lumière": "light", "cerisier en fleurs": "cherry blossom", "rêve": "dream", "étoile": "star", "feu d'artifice": "fireworks", "forêt": "forest", "cœur, esprit": "heart, mind",
    "coucher de soleil rougeoyant": "glowing sunset", "soleil filtrant à travers les feuilles": "sunlight filtering through leaves", "une rencontre unique, à chérir": "a once-in-a-lifetime encounter, to cherish",
    "raison d'être": "reason for being", "douce mélancolie des choses éphémères": "gentle sadness of passing things", "beauté de l'imparfait": "beauty of imperfection",
    "courage, tu vas y arriver": "hang in there, you can do it", "ça va aller": "it'll be okay", "calme, silencieux": "calm, quiet", "feuilles d'automne": "autumn leaves", "jeu vidéo": "video game", "éternité": "eternity",
    "Tombe sept fois, relève-toi huit.": "Fall seven times, stand up eight.", "Proverbe japonais": "Japanese proverb", "La persévérance est une force.": "Perseverance is strength.",
    "Même les singes tombent des arbres.": "Even monkeys fall from trees.", "Si tu es pressé, fais le détour.": "If you are in a hurry, take the long way.",
    "Trois ans sur une pierre finissent par la réchauffer.": "Three years on a cold stone will warm it.", "Lao Tseu": "Lao Tzu", "Après la pluie, le sol se raffermit.": "After the rain, the ground hardens.",
    "Faire est plus facile que s'inquiéter.": "Doing is easier than worrying.", "Le clou qui dépasse appelle le marteau.": "The nail that sticks out gets hammered down.",
    "La grenouille du puits ne connaît pas l'océan.": "The frog in the well knows nothing of the ocean.", "Le bonheur vient à la porte de ceux qui rient.": "Fortune comes to the house that laughs.",
    "La poussière accumulée devient montagne.": "Dust piled up becomes a mountain.", "Le bonheur n'est pas une destination, c'est une façon de voyager.": "Happiness is not a destination, it is a way of traveling.",
    "Ce n'est pas la montagne que nous conquérons, mais nous-mêmes.": "It is not the mountain we conquer, but ourselves.", "La simplicité est la sophistication suprême.": "Simplicity is the ultimate sophistication.",
    "Léonard de Vinci": "Leonardo da Vinci", "Celui qui déplace une montagne commence par déplacer de petites pierres.": "The man who moves a mountain begins by carrying away small stones.", "Bouddha": "Buddha",
    "Ciel dégagé": "Clear sky", "Plutôt dégagé": "Mostly clear", "Partiellement nuageux": "Partly cloudy", "Couvert": "Overcast", "Brouillard": "Fog", "Brouillard givrant": "Freezing fog",
    "Bruine légère": "Light drizzle", "Bruine": "Drizzle", "Bruine dense": "Dense drizzle", "Bruine verglaçante": "Freezing drizzle", "Pluie faible": "Light rain", "Forte pluie": "Heavy rain",
    "Pluie verglaçante": "Freezing rain", "Neige faible": "Light snow", "Forte neige": "Heavy snow", "Grains de neige": "Snow grains", "Averses": "Showers", "Fortes averses": "Heavy showers",
    "Averses de neige": "Snow showers", "Orage": "Thunderstorm", "Orage et grêle": "Thunderstorm with hail",
    "Heure & date": "Time & date", "Musique": "Music", "Son": "Sound", "PC": "PC", "Météo & ciel": "Weather & sky", "Déco & images": "Decor & images", "Pratique": "Handy", "Avancé": "Advanced",
    "Heure locale": "Local time", "La Réunion": "Réunion", "Séoul": "Seoul", "Londres": "London", "Montréal": "Montreal",
    "Horloge": "Clock", "12 styles : néon, LCD, flip, kanji, binaire…": "12 styles: neon, LCD, flip, kanji, binary…", "Fin & gras": "Thin & bold", "Matrice": "Matrix", "Empilé": "Stacked",
    "En lettres": "In words", "Binaire": "Binary", "Afficher les secondes": "Show seconds", "Format 24 h": "24-hour format", "Deux-points qui clignotent": "Blinking colon",
    "Date en dessous": "Date below", "Écriture verticale": "Vertical writing", "Fuseau horaire": "Time zone", "Légende": "Caption", "ex. Tokyo, Maison…": "e.g. Tokyo, Home…",
    "Horloge à aiguilles": "Analog clock", "Classique, néon, romaine, orbites…": "Classic, neon, roman, orbits…", "Classique": "Classic", "Romaine": "Roman", "Points": "Dots", "Orbites": "Orbits",
    "Trotteuse": "Second hand", "Trotteuse fluide": "Smooth second hand", "Chiffres": "Numbers", "Horloge anneaux": "Ring clock", "Heures, minutes et secondes en anneaux": "Hours, minutes and seconds as rings",
    "Épais": "Thick", "Double": "Double", "Heure au centre": "Time in the middle", "Horloges du monde": "World clocks", "Plusieurs villes d'un coup d'œil": "Several cities at a glance",
    "Liste": "List", "Cartes": "Cards", "Compact": "Compact", "Villes (Nom | fuseau)": "Cities (Name | zone)",
    "Fuseaux au format IANA : Europe/Paris, Asia/Tokyo, America/New_York…": "IANA time zones: Europe/Paris, Asia/Tokyo, America/New_York…", "· nuit": "· night",
    "Date": "Date", "Ligne, grand jour, éphéméride, japonais…": "Line, big day, tear-off, Japanese…", "Ligne": "Line", "Grand jour": "Big day", "Éphéméride": "Tear-off", "Pastille": "Pill",
    "Afficher l'année": "Show the year", "Calendrier": "Calendar", "Le mois en cours, aujourd'hui en surbrillance": "This month, today highlighted", "Grille": "Grid", "Bulles": "Bubbles",
    "Week-ends en couleur": "Colored weekends", "Jours des autres mois": "Days of other months", "Compte à rebours": "Countdown", "Jusqu'à un anniversaire, une sortie, les vacances…": "Until a birthday, a release, the holidays…",
    "Blocs": "Blocks", "Énorme": "Huge", "Nouvel an": "New Year", "C'est le jour J !": "It's the big day!", "Événement": "Event", "Date et heure": "Date and time", "Secondes": "Seconds",
    "Message une fois arrivé": "Message once reached", "l'événement": "the event", "jours": "days", "heures": "hours", "Journée": "Day", "Semaine": "Week", "Année": "Year",
    "Progression du temps": "Time progress", "Où en est la journée, la semaine, l'année": "How far along the day, the week, the year are", "Barre": "Bar", "Batterie": "Battery", "Période": "Period",
    "Mois": "Month", "Décimales": "Decimals", "Salutation": "Greeting", "« Bonsoir, … » selon l'heure": "“Good evening, …” depending on the time", "Simple": "Simple", "Grand": "Large",
    "Prénom ou pseudo": "First name or nickname", "Facultatif": "Optional", "Petite ligne en dessous": "Small line below", "On est {0} {1} {2}": "It's {0} {1} {2}",
    "Phase de lune": "Moon phase", "La lune de ce soir, calculée en direct": "Tonight's moon, computed live", "Réaliste": "Realistic", "Trait": "Line art", "Halo": "Halo",
    "Nom de la phase": "Phase name", "Pourcentage éclairé": "Lit percentage", "{0} % éclairée": "{0}% lit", "Mot japonais du jour": "Japanese word of the day",
    "Un mot, sa lecture et sa traduction": "A word, its reading and its meaning", "Carte": "Card", "Vertical": "Vertical", "Lecture en kana": "Kana reading", "Romaji": "Romaji",
    "Citation": "Quote", "Proverbes japonais ou tes propres phrases": "Japanese proverbs or your own lines", "Citations": "Quotes", "Proverbes intégrés": "Built-in proverbs", "Les miennes": "Mine",
    "Les deux": "Both", "Mes citations (une par ligne, « texte — auteur »)": "My quotes (one per line, “text — author”)", "Texte japonais": "Japanese text", "Largeur": "Width",
    "année": "year", "titre en lecture": "song playing", "parole en cours": "current lyric", "sortie audio": "audio output", "température": "temperature", "météo": "weather", "allumé depuis": "up for",
    "Texte libre": "Free text", "N'importe quel texte, avec des infos en direct : {time}, {title}…": "Any text, with live info: {time}, {title}…", "Machine à écrire": "Typewriter", "Défilant": "Scrolling",
    "Reflet": "Reflection", "Vague": "Wave", "Largeur (0 = automatique)": "Width (0 = automatic)", "Vitesse de l'effet": "Effect speed", "Ville pour {temp} et {weather}": "City for {temp} and {weather}",
    "Rien en lecture": "Nothing playing", "Précédent": "Previous", "Lecture / pause": "Play / pause", "Musique en cours": "Now playing",
    "Spotify, YouTube, Deezer… avec pochette et contrôles": "Spotify, YouTube, Deezer… with album art and controls", "Lecteur": "Player", "Île": "Island", "Vinyle": "Vinyl", "Pochette": "Album art",
    "Boutons lecture": "Playback buttons", "Barre de progression": "Progress bar", "Cacher quand rien ne joue": "Hide when nothing plays", "Texte quand rien ne joue": "Text when nothing plays",
    "Fonctionne avec Spotify, les navigateurs (YouTube, Deezer, SoundCloud…) et toute appli qui affiche la musique dans Windows.": "Works with Spotify, browsers (YouTube, Deezer, SoundCloud…) and any app that shows its music in Windows.",
    "Télécommande": "Remote", "Précédent, lecture, suivant et volume, cliquables": "Previous, play, next and volume, clickable", "Gros bouton": "Big button", "Boutons de volume": "Volume buttons",
    "La pochette du titre en cours, en grand": "The album art of the current song, big", "Carrée": "Square", "Ronde": "Round", "Polaroïd": "Polaroid", "Titre sous la pochette": "Title under the art",
    "Progression du titre": "Song progress", "Barre et temps du morceau en cours": "Bar and time of the current song", "Fine": "Thin", "Épaisse": "Thick", "Afficher les temps": "Show times",
    "Paroles": "Lyrics", "Paroles synchronisées du titre en cours (karaoké)": "Synced lyrics of the current song (karaoke)", "Karaoké": "Karaoke", "Remplissage": "Fill", "Une ligne": "One line",
    "Mot à mot": "Word by word", "Sous-titres": "Subtitles", "Lignes visibles": "Visible lines", "Décalage": "Offset", "Si les paroles arrivent trop tôt ou trop tard": "If the lyrics come too early or too late",
    "Titre au-dessus": "Title above", "Cacher sans paroles": "Hide without lyrics",
    "Paroles synchronisées gratuites (LRCLIB). Tu peux aussi déposer tes propres fichiers .lrc dans le dossier des paroles.": "Free synced lyrics (LRCLIB). You can also drop your own .lrc files into the lyrics folder.",
    "Ouvrir le dossier des paroles": "Open the lyrics folder", "En attente de musique": "Waiting for music", "Recherche des paroles…": "Looking for lyrics…", "Paroles indisponibles (hors ligne ?)": "Lyrics unavailable (offline?)",
    "Pas de paroles pour ce titre": "No lyrics for this song", "Spectre de la musique : barres, anneau, onde, blob…": "Music spectrum: bars, ring, wave, blob…", "Miroir": "Mirror", "Cercle": "Circle",
    "Hauteur": "Height", "Nombre de barres": "Number of bars", "Sensibilité": "Sensitivity", "Espacement": "Spacing", "Bouts arrondis": "Rounded ends", "Repères de crête": "Peak markers",
    "Couleur 1 (vide = accent)": "Color 1 (empty = accent)", "Couleur 2 (dégradé)": "Color 2 (gradient)", "Sortie audio": "Audio output", "Casque ou enceintes, volume et niveau en direct": "Headphones or speakers, volume and live level",
    "Curseur vertical": "Vertical slider", "Nom de l'appareil": "Device name", "Niveau du son en direct": "Live sound level",
    "Clique sur la barre pour régler le volume, molette pour l'ajuster, icône pour couper le son.": "Click the bar to set the volume, scroll to adjust it, click the icon to mute.",
    "Couper le son": "Mute", "Casque": "Headphones", "Enceintes": "Speakers", "VU-mètre": "VU meter", "Le niveau réel qui sort de ton casque": "The real level coming out of your headphones",
    "Aiguille": "Needle", "Pulsation": "Pulse", "Gauche / droite séparés": "Separate left / right", "Segments": "Segments", "Vert → rouge": "Green → red", "{0} / {1} Go": "{0} / {1} GB",
    "Conso GPU": "GPU power", "Ventilo GPU": "GPU fan", "Réception": "Download", "Envoi": "Upload", "Disque": "Disk", "{0} Go libres": "{0} GB free", "Mesure PC": "PC meter",
    "CPU, GPU, températures, RAM, réseau…": "CPU, GPU, temperatures, RAM, network…", "Jauge": "Gauge", "Chiffre": "Number", "Courbe": "Graph", "Mesure": "Metric", "Nom affiché": "Label",
    "Couleur selon la charge": "Color by load", "Moniteur PC": "PC monitor", "Tout ton PC dans un panneau façon HUD": "Your whole PC in a HUD-style panel", "Tuiles": "Tiles", "SYSTÈME": "SYSTEM",
    "Mesures": "Metrics", "Noms du processeur / de la carte graphique": "CPU / graphics card names", "Météo": "Weather", "Météo en direct de ta ville, icônes animées": "Live weather for your city, animated icons",
    "Grande": "Large", "Ciel": "Sky", "Ville": "City", "Paris, Saint-Denis, Tokyo…": "London, New York, Tokyo…", "Détails (ressenti, vent, humidité)": "Details (feels like, wind, humidity)",
    "Météo de {0}…": "Weather for {0}…", "Prévisions": "Forecast", "Les prochains jours ou les prochaines heures": "The next days or hours", "En ligne": "In a row", "En colonne": "In a column",
    "Les jours": "Days", "Les heures": "Hours", "Combien": "How many", "Prévisions…": "Forecast…", "Soleil": "Sun", "Lever, coucher et course du soleil": "Sunrise, sunset and the sun's path", "Arc": "Arc",
    "Soleil…": "Sun…", "Blob animé": "Animated blob", "Hexagone": "Hexagon", "Losange": "Diamond", "Triangle": "Triangle", "Étoile": "Star", "Cœur": "Heart", "Image / GIF": "Image / GIF",
    "Ton image, GIF, sticker ou petite vidéo": "Your image, GIF, sticker or short video", "Cadre": "Frame", "Sticker": "Sticker", "Hauteur (0 = proportions de l'image)": "Height (0 = image proportions)",
    "Entière": "Whole", "Forme": "Shape", "Choisis une image": "Choose an image", "Panneau en verre, cercle, blob, ligne… pour décorer": "Glass panel, circle, blob, line… to decorate",
    "Panneau verre": "Glass panel", "Les couleurs et la transparence se règlent dans l'onglet Fond. Mets la forme derrière d'autres widgets avec « Calques ».": "Colors and transparency are set in the Background tab. Put the shape behind other widgets with “Layers”.",
    "Raccourcis": "Shortcuts", "Un dock pour lancer tes jeux, sites et dossiers": "A dock to launch your games, sites and folders", "Dock": "Dock", "Pastilles": "Pills", "Icônes seules": "Icons only",
    "Raccourcis (Nom | cible | icône)": "Shortcuts (Name | target | icon)", "Noms visibles": "Show names", "Boutons Hikari": "Hikari buttons", "Fond suivant, aléatoire, favori, éditer…": "Next wallpaper, random, favorite, edit…",
    "Icônes": "Icons", "Boutons": "Buttons", "Fond suivant": "Next wallpaper", "Fond au hasard": "Random wallpaper", "Éditer les widgets": "Edit widgets", "Ouvrir Hikari": "Open Hikari", "Au hasard": "Random",
    "Pomodoro": "Pomodoro", "Minuteur travail / pause, cliquable": "Work / break timer, clickable", "Tomate": "Tomato", "Travail": "Work", "Concentration": "Focus", "Chronomètre": "Stopwatch",
    "Chrono avec départ, pause et remise à zéro": "Stopwatch with start, pause and reset", "Post-it": "Sticky note", "Une note manuscrite sur ton bureau": "A handwritten note on your desktop",
    "Cahier": "Notebook", "Scotchée": "Taped", "Liste de tâches": "To-do list", "Coche tes tâches directement sur le bureau": "Tick off your tasks right on the desktop", "Aujourd'hui": "Today",
    "Tâches (une par ligne, [x] = faite)": "Tasks (one per line, [x] = done)", "Widget HTML": "HTML widget", "Code ton propre widget en HTML, CSS et JavaScript": "Code your own widget in HTML, CSS and JavaScript",
    "Données reçues": "Data received", "Spectre audio": "Audio spectrum", "Ville (météo)": "City (weather)", "Ton code tourne dans un cadre isolé.": "Your code runs in an isolated frame.",
    "reçoit les données en direct.": "receives live data.", "Japon": "Japan", "Dock & contrôles": "Dock & controls", "Bureau cosy": "Cozy desk", "Erreur : {0}": "Error: {0}",
    "Vidéo illisible (codec non pris en charge ?)": "Unreadable video (unsupported codec?)", "Image illisible": "Unreadable image",
    "Aurore violette": "Violet aurora", "Nuit de sakura": "Sakura night", "Synthwave infini": "Endless synthwave", "Nébuleuse": "Nebula", "Plasma néon": "Neon plasma", "Lampe à lave": "Lava lamp",
    "Kaléidoscope": "Kaleidoscope", "Ondes sonores": "Sound waves", "Hyperespace": "Hyperspace", "Néons sous la pluie": "Neon in the rain", "WebGL2 indisponible": "WebGL2 unavailable",
    "Dépose tes fichiers ici": "Drop your files here", "Vidéos, images, GIF ou pages HTML": "Videos, images, GIFs or HTML pages", "Réduire": "Minimize", "Agrandir": "Maximize",
    "Fermer (Hikari reste actif près de l'horloge)": "Close (Hikari keeps running next to the clock)",
    "Ne pas oublier :\n– finir le niveau 12\n– appeler Léa": "Don't forget:\n– beat level 12\n– call Léa",
    "[x] Installer Hikari\n[ ] Faire un fond trop stylé\n[ ] Montrer à mes potes": "[x] Install Hikari\n[ ] Make a super stylish wallpaper\n[ ] Show my friends",
    "Écran {0:d}": "Screen {0}", "Écran {0:d} ↕": "Screen {0} ↕", "Écran {0:d} : {1}": "Screen {0}: {1}", "É{0:d}": "S{0}", "Version installée : {0}": "Installed version: {0}", "{0:d} fond{1:s} · toutes les {2:d} min{3}": "{0} wallpaper{1} · every {2} min{3}", "J-{0}": "D-{0}", "Auj.": "Today",
    "Fond introuvable": "Wallpaper not found", "pas de réponse": "no answer",
    "Garde cette mise en page pour la remettre sur n'importe quel fond.": "Keep this layout to put it back on any wallpaper.",
    "Elle s'affiche sur tous les fonds qui n'ont pas leurs propres widgets.": "It shows on every wallpaper that has no widgets of its own.",
    "Cible : site web, dossier, programme (.exe) ou lien d'appli (steam://, spotify:, discord://). Icône : un nom (gamepad, film, folder, music, globe, code, terminal, mail, chat, image, star, heart, home, book, camera, settings, download) ou un emoji.": "Target: website, folder, program (.exe) or app link (steam://, spotify:, discord://). Icon: a name (gamepad, film, folder, music, globe, code, terminal, mail, chat, image, star, heart, home, book, camera, settings, download) or an emoji.",
    "Densité couleur -": "Color dodge", "Année {0:d}": "Year {0}", "Ne pas oublier :": "Don't forget:", "– finir le niveau 12": "– beat level 12", "– appeler Léa": "– call Léa",
    "Installer Hikari": "Install Hikari", "Faire un fond trop stylé": "Make a super stylish wallpaper", "Montrer à mes potes": "Show my friends", "Réunion": "Réunion",
    "{0} · {1}": "{0} · {1}",
    // messages sent by Hikari itself
    "Météo indisponible": "Weather unavailable", "Ville introuvable : {0}": "City not found: {0}",
    "Clé API refusée : vérifie-la dans les Réglages.": "API key refused: check it in the Settings.", "Trop de requêtes, attends quelques secondes.": "Too many requests, wait a few seconds.",
    "Aucune mise à jour disponible.": "No update available.",
    "Hikari est installé dans un dossier protégé : télécharge la mise à jour depuis la page qui vient de s'ouvrir.": "Hikari is installed in a protected folder: download the update from the page that just opened.",
    "La mise à jour a échoué : {0}": "The update failed: {0}", "Le fichier téléchargé est corrompu (empreinte différente). Réessaie plus tard.": "The downloaded file is corrupted (different checksum). Try again later.",
    "Le paquet de mise à jour ne contient pas Hikari.exe.": "The update package does not contain Hikari.exe.", "Le paquet de mise à jour est incomplet.": "The update package is incomplete.",
    "Les directs et les vidéos sans durée ne sont pas pris en charge.": "Live streams and videos without a duration are not supported.", "Découpe impossible : {0}": "Could not cut the video: {0}",
    "Cette vidéo est privée.": "This video is private.", "Vidéo indisponible.": "Video unavailable.", "Déjà en cours de téléchargement": "Already downloading",
    "Un téléchargement de cette vidéo est déjà en cours": "This video is already being downloaded", "Commande inconnue : {0}": "Unknown command: {0}",
    "Téléchargement impossible : {0}": "Download failed: {0}", "Import impossible : {0}": "Import failed: {0}", "Échec : {0}": "Failed: {0}", "Impossible : {0}": "Failed: {0}",
    "Réglages non enregistrés : {0}": "Settings not saved: {0}", "Vidéo Pexels": "Pexels video", "Vidéo Pixabay": "Pixabay video",
  };

  // French texts that the pages build from pieces ("3 fonds · toutes les 15 min"): matched with patterns.
  const exact = new Map(), patterns = [];
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const [fr, en] of Object.entries(D)) {
    if (/\{\d(:\w)?\}/.test(fr)) {
      // {0} = any text, {0:d} = a number, {0:s} = an optional plural "s", {0:n} = a size ("1,2 Go")
      const parts = fr.split(/\{(\d(?::\w)?)\}/);
      let src = "^", order = [];
      for (let i = 0; i < parts.length; i++) {
        if (i % 2 === 0) { src += escRe(parts[i]); continue; }
        const [n, kind] = parts[i].split(":");
        src += kind === "d" ? "(\\d[\\d\\s.,]*)" : kind === "s" ? "(s?)" : kind === "n" ? "([\\d.,]+\\s?\\S+)" : "(.+?)";
        order.push(+n);
      }
      patterns.push({ re: new RegExp(src + "$", "s"), order, en, lit: parts.filter((_, i) => i % 2 === 0).join("").length });
    } else exact.set(fr, en);
  }
  patterns.sort((a, b) => b.lit - a.lit);
  const done = new Set(Object.values(D));
  const cache = new Map();

  function tr(s) {
    if (!s || s.length > 600) return s;
    const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
    const core = s.trim();
    if (!core || !/[A-Za-zÀ-ÿ]/.test(core) || done.has(core)) return s;
    const size = core.match(/^([\d\s.,]+)\s?(o|Ko|Mo|Go|To)$/);
    if (size) return lead + size[1].trim() + " " + { o: "B", Ko: "KB", Mo: "MB", Go: "GB", To: "TB" }[size[2]] + trail;
    let out = exact.get(core);
    if (out === undefined) {
      if (cache.has(core)) out = cache.get(core);
      else {
        out = null;
        for (const p of patterns) {
          const m = core.match(p.re);
          if (!m) continue;
          out = p.en.replace(/\{(\d)\}/g, (_, n) => { const v = m[p.order.indexOf(+n) + 1] ?? ""; return (v.trim() === core ? v : tr(v)).replace(/(\d)\s?Go\b/, "$1 GB").replace(/(\d)\s?Mo\b/, "$1 MB").replace(/(\d)\s?Ko\b/, "$1 KB").replace(/(\d)\s?To\b/, "$1 TB"); });
          break;
        }
        if (cache.size > 3000) cache.clear();
        cache.set(core, out);
      }
    }
    return out == null ? s : lead + out + trail;
  }
  window.HikariI18n.t = tr;

  // ------------------------------------------------------------------ dates in widgets (read by widgets.js at load)
  window.HIKARI_DATES = {
    days: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    weekLetters: ["M", "T", "W", "T", "F", "S", "S"],
  };

  // ------------------------------------------------------------------ live translation of the page
  const ATTRS = ["title", "placeholder", "aria-label", "data-tip"];
  const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE"]);
  function textNode(n) {
    const p = n.parentNode;
    if (!p || SKIP.has(p.nodeName) || (p.closest && p.closest("[contenteditable],[data-no-i18n]"))) return;
    const v = n.nodeValue, t = tr(v);
    if (t !== v) n.nodeValue = t;
  }
  function element(el) {
    if (SKIP.has(el.nodeName) && el.nodeName !== "TEXTAREA") return;
    for (const a of ATTRS) { const v = el.getAttribute(a); if (v) { const t = tr(v); if (t !== v) el.setAttribute(a, t); } }
    if (el.nodeName === "TEXTAREA" || el.nodeName === "INPUT") {
      // sample contents shown before the user typed anything
      if (el.defaultValue && el.value === el.defaultValue) { const t = tr(el.value); if (t !== el.value) el.value = el.defaultValue = t; }
    }
  }
  function walk(root) {
    if (root.nodeType === 3) return textNode(root);
    if (root.nodeType !== 1 && root.nodeType !== 11) return;
    if (root.nodeType === 1) element(root);
    const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n;
    while ((n = it.nextNode())) n.nodeType === 3 ? textNode(n) : element(n);
  }
  const mo = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "characterData") textNode(m.target);
      else if (m.type === "attributes") element(m.target);
      else for (const n of m.addedNodes) walk(n);
    }
  });
  function start() {
    walk(document.documentElement);
    document.title = tr(document.title);
    mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  if (document.documentElement) start();
  // dialogs opened by the pages
  const _confirm = window.confirm.bind(window), _alert = window.alert.bind(window), _prompt = window.prompt.bind(window);
  window.confirm = (m) => _confirm(tr(String(m ?? "")));
  window.alert = (m) => _alert(tr(String(m ?? "")));
  window.prompt = (m, d) => _prompt(tr(String(m ?? "")), d);
})();
