# Hikari 光

Fonds d'écran animés pour Windows : vidéos, illustrations anime animées, pages web, shaders GPU, réaction à la musique, et des widgets que tu places où tu veux sur ton bureau.

## Fonctionnalités

- **Fonds animés** : vidéos, images et GIF, pages web, shaders GPU ; effets réactifs à la musique (pulsation, particules, visualiseur), parallaxe qui suit la souris, effet Ken Burns.
- **Plusieurs écrans** : un fond différent par écran.
- **Playlists** : rotation automatique des fonds.
- **Widgets** : 35 types (horloges, date, calendrier, météo, musique en cours, paroles synchronisées, visualiseur, volume, stats du PC, textes, déco…) et plus de 150 styles.
  - Éditeur dans l'app ou directement sur le bureau, avec presets réutilisables d'un fond à l'autre.
  - Widgets cliquables sur le bureau quand ça a du sens (lecture/pause, volume…).
  - Accrochés au fond : ils suivent la parallaxe et le zoom du fond d'écran.
- **Paroles** synchronisées via [LRCLIB](https://lrclib.net), ou tes propres fichiers `.lrc`.
- **Mode jeu** : rendu gelé dès qu'une app passe en plein écran.
- **Interface** en verre liquide, avec un fond « graphe » animé qui suit la souris.
- **Mises à jour** : Hikari regarde au démarrage, à l'ouverture de la fenêtre et toutes les heures s'il existe une nouvelle release sur GitHub et propose de l'installer en un clic (désactivable dans les réglages).

## Prérequis

- Windows 10 (19041+) ou Windows 11
- [Runtime .NET 8 Desktop](https://dotnet.microsoft.com/download/dotnet/8.0) et WebView2 (déjà présent sur Windows 11)
- Pour compiler : le [SDK .NET 8](https://dotnet.microsoft.com/download/dotnet/8.0)

## Compiler et lancer

```powershell
dotnet publish -c Release -o publish
.\publish\Hikari.exe
```

Fermer la fenêtre laisse Hikari tourner près de l'horloge (clic gauche : ouvrir ; clic droit : pause, suivant, quitter). L'option « Démarrer avec Windows » est dans les réglages.

## Sources

| Source | Contenu | Clé |
|---|---|---|
| Wallhaven | Illustrations anime (tout public), animées par Hikari | aucune |
| Pexels / Pixabay | Vidéos libres de droits | gratuite, à coller dans Réglages |
| YouTube | Coller un lien, choisir le passage | yt-dlp + ffmpeg (installables depuis l'app via winget) |
| Mon catalogue | Liens directs .mp4/.webm/images, catalogues JSON partagés | aucune |
| Import local | Glisser-déposer vidéos, images, GIF, HTML, dossier web | — |

Les clés API sont enregistrées uniquement sur ton PC, dans tes réglages.

> L'import YouTube est prévu pour un usage personnel. Télécharger des vidéos peut être contraire aux conditions d'utilisation de YouTube : n'importe que des contenus que tu as le droit d'utiliser.

## Performances

- Mode jeu : dès qu'une app est en plein écran (jeu, vidéo F11), le rendu est gelé (WebView2 suspendu, 0 % GPU).
- Limite de FPS réglable ; une vidéo sans effet ne fait tourner aucune boucle d'animation.
- La fenêtre de bibliothèque est détruite à la fermeture : elle ne consomme rien pendant le jeu.

## Fonds web (HTML)

Un fond web reçoit dans `window.addEventListener("message", ...)` :
- `{hikari: "audio", bands: number[48], bass, mid, high}` (~30 fois/s)
- `{hikari: "mouse", x, y}` (0..1 sur l'écran)
- `{hikari: "pause"}` / `{hikari: "resume"}`

## Structure

- `Core/` : gestion des fonds, des écrans, des sources, des données des widgets (musique, PC, météo, paroles)
- `UI/` : fenêtres WPF et pont avec WebView2
- `wwwroot/ui/` : interface de l'app
- `wwwroot/renderer/` : rendu des fonds et éditeur de widgets
- `wwwroot/shared/` : shaders et widgets

## Données

- Réglages, bibliothèque, playlists, presets de widgets : `%APPDATA%\Hikari`
- Paroles `.lrc` personnelles : `%APPDATA%\Hikari\paroles`
- Fichiers téléchargés : `%LOCALAPPDATA%\Hikari\Library`
- Journal d'erreurs : `%LOCALAPPDATA%\Hikari\hikari.log`

## Licence

[MIT](LICENSE)
