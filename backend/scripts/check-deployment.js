import assert from 'node:assert/strict';
import { once } from 'node:events';
import WebSocket from 'ws';

const url = new URL(process.argv[2] || 'http://127.0.0.1:3000');
const get = async (path) => {
	const response = await fetch(new URL(path, url), { redirect: 'error', signal: AbortSignal.timeout(15000) });
	assert.equal(response.status, 200, path);
	return response;
};
const timeout = setTimeout(() => {
	console.error('Timeout waiting for public match updates.');
	process.exit(1);
}, 40000);
timeout.unref();
for (const path of ['/', '/leaderboard', '/predictions']) {
	const page = await get(path);
	assert.match(await page.text(), /<div id="root"/, 'Missing React app at ' + path);
}
assert.deepEqual(await (await get('/api/health')).json(), { status: 'ok' });
const { matches } = await (await get('/api/matches')).json();
const match = matches.find(row => row.id === 'demo');
assert.ok(Number.isInteger(match.last.seq));
const since = Math.max(0, match.last.seq - 2);
const { balls } = await (await get('/api/matches/demo/balls?since=' + since)).json();
assert.ok(balls.length > 0);
balls.forEach((b, index) => assert.equal(b.seq, since + index + 1));
const endpoint = new URL('/ws?matchId=demo&since=' + since, url);
endpoint.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
const socket = new WebSocket(endpoint);
let cursor = since;
let ready = false;
let live = 0;
socket.on('message', raw => {
	const event = JSON.parse(raw);
	if (event.type === 'ready') {
		assert.ok(cursor >= balls.at(-1).seq);
		ready = true;
	}
	if (event.type !== 'ball') return;
	assert.equal(event.seq, ++cursor);
	if (ready && ++live === 3) socket.close();
});
const [code] = await once(socket, 'close');
assert.equal(live, 3, 'WebSocket closed prematurely with code ' + code);
console.log('Passed SPA routes, health, HTTP replay, WS replay and three live deliveries.');
