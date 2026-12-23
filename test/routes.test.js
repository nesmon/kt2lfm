// Teste les routes sans réseau : auth.json et gameDataSave.json sont simulés, ainsi que Kamai, Mythical et Last.fm.
const { test, beforeEach } = require('node:test');
const assert = require('node:assert');
const Module = require('module');
const fs = require('fs');
const axios = require('axios');

const save = {};
const auth = {
    lastfm: { apiKey: 'k', sharedSecret: 's', sessionKey: 'sk' },
    discord: { webhookurl: '' },
    kamai: { baseUrl: 'http://kamai/' },
    mithical: { baseUrl: 'http://mithical/', accesCode: '123' },
};
const load = Module._load;
Module._load = function (request, ...rest) {
    if (request === '../auth') return auth;
    if (request === '../gameDataSave.json') return save;
    return load.call(this, request, ...rest);
};
const KamaiRoute = require('../routes/KamaiRoute');
const MithicalRoute = require('../routes/MithicalRoute');
const WaccaRoute = require('../routes/WaccaRoute');
const r2lHelper = require('../lib/r2lHelper');

const now = Math.floor(Date.now() / 1000);
let urls, posts, remote, writes, discord;

beforeEach(() => {
    for (const k in save) delete save[k];
    urls = []; posts = []; writes = 0; discord = [];
    r2lHelper.discordWebhook = message => { discord.push(message); };
    delete auth.waccaSource;
    axios.get = async url => { urls.push(url); return { data: remote }; };
    axios.post = async (_url, _body, { params }) => { posts.push(params); return { data: {} }; };
    fs.writeFileSync = () => { writes++; };
    fs.promises.writeFile = async () => { writes++; };
});

async function call(Route, url) {
    const fastify = require('fastify')();
    const route = new Route();
    fastify.register(route.register.bind(route), { prefix: route.prefix });
    const res = await fastify.inject(url);
    await fastify.close();
    return res;
}

const kamai = (timestamps, title = 'T') => ({
    body: {
        songs: [{ id: 'S1', artist: 'A', title }],
        scores: timestamps.map(t => ({ songID: 'S1', timeAchieved: t * 1000 })),
    },
});
const mithical = timestamps => ({
    playlog: timestamps.map(t => ({ info: { music_id: 7, user_play_date: new Date(t * 1000).toISOString() } })),
});

test('kamai : URL v3, et iidx devient iidx-sp', async () => {
    remote = kamai([now - 10]);
    await call(KamaiRoute, '/export/kamai/maimai');
    await call(KamaiRoute, '/export/kamai/iidx');
    assert.deepStrictEqual(urls, ['http://kamai/maimai/scores/recent', 'http://kamai/iidx-sp/scores/recent']);
});

test('kamai : envoie seulement les scores nouveaux et de moins de 14 jours', async () => {
    save.maimai = now - 100;
    remote = kamai([now - 10, now - 20, now - 200]);
    const res = await call(KamaiRoute, '/export/kamai/maimai');
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(posts.length, 1);
    assert.strictEqual(posts[0]['timestamp[0]'], now - 20);
    assert.strictEqual(posts[0]['timestamp[1]'], now - 10);
    assert.strictEqual(posts[0]['timestamp[2]'], undefined);
    assert.strictEqual(save.maimai, now - 10);

    delete save.maimai;
    remote = kamai([now - 15 * 86400]);
    await call(KamaiRoute, '/export/kamai/maimai');
    assert.strictEqual(posts.length, 1);
});

test('kamai : rien de nouveau ou aucun score répond 200 sans envoi', async () => {
    save.maimai = now - 10;
    for (remote of [kamai([now - 10]), kamai([])]) {
        const res = await call(KamaiRoute, '/export/kamai/maimai');
        assert.strictEqual(res.statusCode, 200);
    }
    assert.strictEqual(posts.length, 0);
    assert.strictEqual(save.maimai, now - 10);
});

test('kamai : le titre illisible de Wacca devient NULL', async () => {
    remote = kamai([now - 10], '\uFFFD');
    await call(KamaiRoute, '/export/kamai/wacca');
    assert.strictEqual(posts[0]['track[0]'], 'NULL');
});

test('si Last.fm échoue, la date n\'avance pas', async () => {
    save.maimai = now - 100;
    remote = kamai([now - 10]);
    axios.post = async () => { throw new Error('down'); };
    const res = await call(KamaiRoute, '/export/kamai/maimai');
    assert.strictEqual(res.statusCode, 500);
    assert.strictEqual(save.maimai, now - 100);
    assert.strictEqual(writes, 0);
});

test('mithical : lots de 50 sans trou, et vrai compte', async () => {
    save.wacca = now - 100;
    remote = mithical([...Array(60).keys()].map(i => now - 10 - i).concat(now - 500));
    const res = await call(MithicalRoute, '/export/mithical/wacca');
    assert.strictEqual(urls[0], 'http://mithical/123/400');
    assert.match(res.json().message, /^Scrobbled 60 track/);
    assert.deepStrictEqual(posts.map(p => Object.keys(p).filter(k => k.startsWith('track[')).length), [50, 10]);
    assert.strictEqual(posts[0]['track[0]'], 'Senbonzakura');
    assert.strictEqual(save.wacca, now - 10);
});

test('mithical : rien de nouveau n\'appelle pas Last.fm', async () => {
    save.wacca = now - 10;
    remote = mithical([now - 10]);
    const res = await call(MithicalRoute, '/export/mithical/wacca');
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(posts.length, 0);
});

test('un score daté dans le futur attend son heure', async () => {
    save.maimai = now - 100;
    remote = kamai([now + 3000, now - 10]);
    await call(KamaiRoute, '/export/kamai/maimai');
    assert.strictEqual(posts[0]['timestamp[1]'], undefined);
    assert.strictEqual(save.maimai, now - 10);
});

test('si le second lot échoue, le premier n\'est pas renvoyé', async () => {
    save.maimai = now - 100;
    remote = kamai([...Array(60).keys()].map(i => now - 10 - i));
    const post = axios.post;
    axios.post = async (...args) => { if (posts.length) throw new Error('down'); return post(...args); };
    const res = await call(KamaiRoute, '/export/kamai/maimai');
    assert.strictEqual(res.statusCode, 500);
    assert.strictEqual(save.maimai, now - 20);
});

test('un morceau sans artiste est sauté', async () => {
    remote = kamai([now - 10]);
    remote.body.songs[0].artist = '';
    await call(KamaiRoute, '/export/kamai/jubeat');
    assert.strictEqual(posts.length, 0);
});

test('les scrobbles ignorés par Last.fm sont annoncés', async () => {
    remote = kamai([now - 10, now - 20]);
    axios.post = async () => ({ data: { scrobbles: { '@attr': { accepted: 1, ignored: 1 } } } });
    const res = await call(KamaiRoute, '/export/kamai/maimai');
    assert.match(res.json().message, /1 ignored by Last\.fm/);
});

test('mithical : une date illisible est une erreur, pas un silence', async () => {
    remote = { playlog: [{ info: { music_id: 7, user_play_date: 'oups' } }] };
    const res = await call(MithicalRoute, '/export/mithical/wacca');
    assert.strictEqual(res.statusCode, 500);
});

test('discord : un message seulement si Last.fm a accepté un score', async () => {
    remote = kamai([]);
    await call(KamaiRoute, '/export/kamai/maimai');
    assert.strictEqual(discord.length, 0);

    remote = kamai([now - 20]);
    axios.post = async () => ({ data: { scrobbles: { '@attr': { accepted: 0, ignored: 1 } } } });
    await call(KamaiRoute, '/export/kamai/maimai');
    assert.strictEqual(discord.length, 0);

    remote = kamai([now - 10]);
    axios.post = async () => ({ data: { scrobbles: { '@attr': { accepted: 1, ignored: 0 } } } });
    await call(KamaiRoute, '/export/kamai/maimai');
    assert.strictEqual(discord.length, 1);
});

test('wacca : la source se choisit dans auth.json, kamai par défaut', async () => {
    assert.strictEqual((await call(WaccaRoute, '/export/wacca')).headers.location, '/export/kamai/wacca');
    auth.waccaSource = 'mythical';
    assert.strictEqual((await call(WaccaRoute, '/export/wacca')).headers.location, '/export/mithical/wacca');
    auth.waccaSource = 'autre';
    assert.strictEqual((await call(WaccaRoute, '/export/wacca')).statusCode, 500);
});
