const axios = require('axios');
const auth = require('../auth');
const r2lHelper = require('../lib/r2lHelper');

class KamaiRoute {
    constructor() {
        this.prefix = '/export/kamai';
        this.auth = auth;
        this.r2lHelper = r2lHelper;
    }

    async register(fastify, options) {

        fastify.get('/:game', async (request, reply) => {
            const { game } = request.params;

            try {
                // Depuis Tachi v3, le playtype fait partie du nom du jeu (iidx-sp).
                const kamaiGame = game === 'iidx' ? 'iidx-sp' : game;
                const url = `${this.auth.kamai.baseUrl}${kamaiGame}/scores/recent`;
                console.log(url);

                const { data: remoteData } = await axios.get(url);

                return reply.send(await this.r2lHelper.scrobbleNewTracks(game, this.extractTracksFromDataObj(remoteData)));
            } catch (err) {
                console.error('Scrobble failed:', err.response?.data || err.message);
                return reply.code(500).send({ error: err.response?.data || err.message });
            }
        });
    }

    extractTracksFromDataObj(data) {
        const { scores, songs } = data.body;

        return scores.flatMap(score => {
            const song = songs.find(s => s.id === score.songID);
            if (!song) return [];

            return {
                artist: String(song.artist),
                // Le titre de la chanson Wacca « NULL » est illisible sur Kamai.
                track: song.title === '\uFFFD' ? 'NULL' : String(song.title),
                timestamp: Math.floor(Number(score.timeAchieved) / 1000)
            };
        });
    }

}

module.exports = KamaiRoute;
