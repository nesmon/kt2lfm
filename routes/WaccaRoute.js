const auth = require('../auth');

const SOURCES = {
    kamai: '/export/kamai/wacca',
    mythical: '/export/mithical/wacca',
};

// Une seule adresse pour Wacca : la source se choisit avec « waccaSource » dans auth.json.
class WaccaRoute {
    constructor() {
        this.prefix = '/export/wacca';
        this.auth = auth;
    }

    async register(fastify, options) {
        fastify.get('/', async (request, reply) => {
            const url = SOURCES[this.auth.waccaSource || 'kamai'];
            if (!url) return reply.code(500).send({ error: 'waccaSource must be "kamai" or "mythical" in auth.json' });

            return reply.redirect(url);
        });
    }

}

module.exports = WaccaRoute;
