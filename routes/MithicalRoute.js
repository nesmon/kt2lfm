const axios = require('axios');
const auth = require('../auth');
const waccaSongs = require('../waccaSong.js');
const r2lHelper = require('../lib/r2lHelper');

class MithicalRoute {
    constructor() {
        this.prefix = '/export/mithical';
        this.auth = auth;
        this.waccaSongs = waccaSongs;
        this.r2lHelper = r2lHelper;
    }

    async register(fastify, options) {
        fastify.get('/wacca', async (request, reply) => {
            try {
                const { baseUrl, accesCode } = this.auth.mithical;
                const { data } = await axios.get(`${baseUrl}${accesCode}/400`);

                const tracks = data.playlog.flatMap(({ info }) => {
                    const song = this.waccaSongs.find(s => s.id === info.music_id);
                    if (!song) {
                        console.warn(`Unknown Wacca song: ${info.music_id}`);
                        return [];
                    }

                    const timestamp = Math.floor(new Date(info.user_play_date) / 1000);
                    if (Number.isNaN(timestamp)) throw new Error(`Invalid Wacca play date: ${info.user_play_date}`);

                    return {
                        artist: song.artist,
                        track: song.titleEnglish || song.title,
                        timestamp
                    };
                });

                return reply.send(await this.r2lHelper.scrobbleNewTracks('wacca', tracks));
            } catch (err) {
                console.error('Scrobble failed:', err.response?.data || err.message);
                return reply.code(500).send({ error: err.response?.data || err.message });
            }
        });
    }

}

module.exports = MithicalRoute;
