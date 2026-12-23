# kt2lfm

Envoie tes scores de jeux de rythme (Kamaitachi, Mythical) vers Last.fm.

## Installation

1. `npm ci`
2. Copier `auth.json.example` en `auth.json` et `gameDataSave.json.example` en `gameDataSave.json`.
3. Remplir `auth.json`. `kamai.baseUrl` : `https://kamai.tachi.ac/api/v1/users/<pseudo>/games/`
4. `node app.js`, puis ouvrir `http://localhost:3000/lfm/login` pour lier Last.fm.

`auth.json` contient tes clés : il est ignoré par git, ne le commite jamais.

## Envoyer les scores

Appeler régulièrement (cron) une adresse par jeu :

- `/export/kamai/<jeu>` : `maimai`, `chunithm`, `sdvx`, `jubeat`, `iidx`...
- `/export/wacca` : Wacca, selon `waccaSource` dans `auth.json` :
  - `"kamai"` (par défaut)
  - `"mythical"` : remplir aussi `mithical.baseUrl` (finit par `/`) et `mithical.accesCode`. Pas encore testé sur la vraie API.

Discord (`discord.webhookurl`, facultatif) reçoit un message seulement quand Last.fm a accepté un score.

## Tests

`npm test`
