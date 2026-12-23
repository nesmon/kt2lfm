const auth = require('../auth');
const crypto = require('crypto');
const axios = require('axios');
const Discord = require('discord.js');
const fs = require('fs');
const gameDataSave = require('../gameDataSave.json');

class r2lHelper {
    generateSignature(params) {
        const signatureBase = Object.keys(params)
            .sort()
            .map(key => key + params[key])
            .join('') + auth.lastfm.sharedSecret;

        return crypto.createHash('md5').update(signatureBase).digest('hex');
    }

    async lastfmPost(method, extraParams = {}) {
        const params = { api_key: auth.lastfm.apiKey, method, ...extraParams };
        const api_sig = this.generateSignature(params);
    
        const response = await axios.post('https://ws.audioscrobbler.com/2.0/', null, {
            params: { ...params, api_sig, format: 'json' }
        });
    
        return response.data;
    }

    /**
     * Envoie à Last.fm les morceaux plus récents que le dernier envoi du jeu.
     * @param {string} game clé du jeu dans gameDataSave.json
     * @param {{artist: string, track: string, timestamp: number}[]} tracks timestamps en secondes
     */
    async scrobbleNewTracks(game, tracks) {
        // Last.fm ignore les scrobbles de plus de 14 jours.
        const now = Date.now() / 1000;
        const since = Math.max(gameDataSave[game] || 0, now - 14 * 24 * 60 * 60);
        // Certains scores maimai sont datés jusqu'à 1 h dans le futur : ils partiront à un prochain passage.
        // Du plus ancien au plus récent, pour que la date sauvée après chaque lot soit juste.
        const newTracks = tracks
            .filter(t => t.artist && t.track && t.timestamp > since && t.timestamp <= now)
            .sort((a, b) => a.timestamp - b.timestamp);

        if (newTracks.length === 0) {
            const message = `No new tracks to scrobble for game ${game}.`;
            console.log(message);
            return { message };
        }

        const responses = [];
        for (let i = 0; i < newTracks.length; i += 50) {
            const indexedParams = {};
            const batch = newTracks.slice(i, i + 50);
            batch.forEach((t, index) => {
                indexedParams[`artist[${index}]`] = t.artist;
                indexedParams[`track[${index}]`] = t.track;
                indexedParams[`timestamp[${index}]`] = t.timestamp;
            });

            responses.push(await this.lastfmPost('track.scrobble', {
                sk: auth.lastfm.sessionKey,
                autocorrect: 1,
                ...indexedParams
            }));

            // Après l'envoi, sinon un échec de Last.fm ferait perdre ces scores.
            // Synchrone : le cron appelle plusieurs jeux en même temps sur ce fichier.
            gameDataSave[game] = batch.at(-1).timestamp;
            fs.writeFileSync('./gameDataSave.json', JSON.stringify(gameDataSave, null, 4));
        }

        const ignored = responses.reduce((sum, r) => sum + Number(r.scrobbles?.['@attr']?.ignored || 0), 0);
        const message = `Scrobbled ${newTracks.length} track(s) in ${responses.length} request(s) for game ${game}${ignored ? ` (${ignored} ignored by Last.fm)` : ''}.`;
        console.log(message);
        if (newTracks.length > ignored) this.discordWebhook(message);
        return { message, pages: responses.length, responses };
    }

    discordWebhook(message) {
        if (!auth.discord.webhookurl) return;
        
        const webhook = new Discord.WebhookClient({ url: auth.discord.webhookurl });
        webhook.send(message).catch(err => console.error('Discord webhook failed:', err.message));
    }
}

module.exports = new r2lHelper();