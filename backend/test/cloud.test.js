import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import WebSocket from 'ws';
import { createApp } from '../src/app.js';
import { engine, latest } from '../src/services/match.service.js';
import { archiveCompleted, history } from '../src/services/history.service.js';
import { Ball, Prediction } from '../src/models/match.model.js';
import { Archive } from '../src/models/cloud.model.js';

async function replica(cleanup) {
	const local = await realpath(tmpdir());
	const folder = await mkdtemp(join(local, 'krikbuzz-rs-'));
	const portProbe = createServer().listen(0, '127.0.0.1');
	await once(portProbe, 'listening');
	const { port } = portProbe.address();
	await new Promise(resolve => portProbe.close(resolve));
	const server = spawn(process.env.MONGOD_BIN, [
		'--dbpath', folder, '--replSet', 'kbtest', '--bind_ip', '127.0.0.1',
		'--port', String(port), '--logpath', join(folder, 'test.log'),
		'--oplogSize', '50', '--wiredTigerCacheSizeGB', '0.25',
	], { windowsHide: true, stdio: 'ignore' });
	const exited = once(server, 'exit');
	const url = 'mongodb://127.0.0.1:' + port;
	const direct = new mongoose.mongo.MongoClient(url + '/?directConnection=true', {
		serverSelectionTimeoutMS: 12000,
	});
	cleanup.push(async () => {
		await mongoose.disconnect();
		await direct.close();
		if (server.exitCode === null) server.kill();
		await exited;
		const target = await realpath(folder);
		if (target === folder && dirname(target) === local)
			await rm(target, { recursive: true, maxRetries: 3 });
	});
	await direct.connect();
	await direct.db('admin').command({
		replSetInitiate: { _id: 'kbtest', members: [{ _id: 0, host: 'localhost:' + port }] },
	});
	for (let i = 0; i < 100; i++) {
		if ((await direct.db('admin').command({ hello: 1 })).isWritablePrimary)
			return url + '/krikbuzz_cloud_test?replicaSet=kbtest&directConnection=true';
		await wait(100);
	}
	throw new Error('Timed out starting test replica');
}

async function listen(server) {
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	return 'http://127.0.0.1:' + server.address().port;
}

async function watch(base, since, path = '/ws') {
	const socket = new WebSocket(base.replace('http:', 'ws:') + path + '?matchId=demo&since=' + since);
	const events = [];
	socket.on('message', raw => events.push(JSON.parse(raw)));
	async function until(predicate) {
		for (let i = 0; i < 250; i++) {
			const event = events.find(predicate);
			if (event) return event;
			if (socket.readyState === WebSocket.CLOSED) break;
			await wait(25);
		}
		throw new Error('Missing socket event after ' + events.map(e => e.type).join(','));
	}
	await until(e => e.type === 'ready');
	return { socket, events, until };
}

test('Vercel adapter, worker, two hubs, shared limits and archive replay', {
	skip: !process.env.MONGOD_BIN && 'Set MONGOD_BIN to a local mongod executable',
	timeout: 90000,
}, async t => {
	const cleanup = [];
	t.after(async () => {
		for (const close of cleanup.reverse()) await close();
	});
	process.env.MONGODB_URI = await replica(cleanup);
	process.env.JWT_SECRET_KEY = randomBytes(32).toString('hex');
	delete process.env.GEMINI_API_KEY;
	const { default: server } = await import('../../api/server.js');
	const a = await listen(server);
	const instance = await createApp({ secret: process.env.JWT_SECRET_KEY, shared: true });
	const b = await listen(instance.server);
	const sockets = [];
	cleanup.push(async () => {
		for (const socket of sockets) socket.terminate();
		await instance.close();
		await new Promise(resolve => server.close(resolve));
	});
	assert.deepEqual(await (await fetch(a + '/api/server?__route=health')).json(), { status: 'ok' });
	const url = a + '/api/server?__route=matches%2Fdemo%2Fballs&since=';
	const initial = await latest();
	const [left, right] = await Promise.all([
		watch(a, initial.seq, '/api/server'), watch(b, initial.seq),
	]);
	sockets.push(left.socket, right.socket);
	const idle = await left.until(e => e.type === 'ball');
	assert.equal(idle.seq, initial.seq + 1);
	assert.equal((await right.until(e => e.type === 'ball')).seq, idle.seq);
	assert.equal((await (await fetch(url + initial.seq)).json()).balls[0].seq, idle.seq);

	const writer = engine(() => {}, null, true);
	const fan = { id: 'fan-1', name: 'Fan' };
	const market = idle.market;
	const pick = { ...market, bucket: '0-5' };
	const attempts = await Promise.allSettled([writer.predict(fan, pick), instance.match.predict(fan, pick)]);
	assert.equal(attempts.filter(p => p.status === 'fulfilled').length, 1);
	for (let i = 0; i < 5; i++) await (i % 2 ? writer : instance.match).chat(fan, 'Great play!');
	await assert.rejects(writer.chat(fan, 'Again'), { status: 429 });
	assert.equal((await right.until(e => e.type === 'chat')).message.text, 'Great play!');
	let ball = idle;
	while (ball.over !== market.over || !ball.endOver) ball = await writer.tick(0);
	assert.equal((await left.until(e => e.type === 'leaderboard')).leaderboard[0].points, 10);
	assert.equal((await Prediction.findOne()).actual, 0);
	await assert.rejects(instance.match.predict(fan, pick), { status: 409 });
	const simultaneous = await Promise.all([writer.advance(2700), instance.match.advance(2700)]);
	assert.equal(simultaneous[0].seq, simultaneous[1].seq);

	while (!ball.endGame) ball = await writer.tick('W');
	const next = await writer.tick(2);
	const before = await Ball.find({}, { _id: 0 }).sort({ seq: 1 }).lean();
	await archiveCompleted(ball.game);
	const stored = await Archive.findById(ball.game);
	assert.ok(stored.data.length < JSON.stringify(before).length / 4);
	const restored = [];
	for await (const item of history(0, next.seq, undefined, true)) restored.push(item);
	assert.equal(JSON.stringify(restored), JSON.stringify(before));
	const replay = await watch(a, ball.seq - 2);
	sockets.push(replay.socket);
	assert.deepEqual(replay.events.filter(e => e.type === 'ball').slice(0, 3).map(e => e.seq),
		[ball.seq - 1, ball.seq, next.seq]);
	const suffix = (await (await fetch(url + (ball.seq - 1))).json()).balls;
	assert.deepEqual(suffix.slice(0, 2).map(row => row.seq), [ball.seq, next.seq]);

	const worker = spawn(process.execPath, ['worker.js'], {
		windowsHide: true, env: { ...process.env, GEMINI_API_KEY: '' },
		cwd: new URL('../', import.meta.url), stdio: ['ignore', 'pipe', 'inherit'],
	});
	const workerExit = once(worker, 'exit');
	cleanup.push(async () => {
		worker.kill();
		await workerExit;
	});
	const [log] = await once(worker.stdout, 'data');
	assert.match(String(log), /Simulator started/);
	const live = await right.until(e => e.type === 'ball' && e.seq > next.seq);
	assert.ok(Date.now() - Date.parse(live.at) < 1000);
	assert.equal(live.seq, next.seq + 1);
	const load = spawn(process.execPath, ['scripts/load.js', a], {
		windowsHide: true, cwd: new URL('../', import.meta.url), stdio: 'inherit',
	});
	const [exit] = await once(load, 'exit');
	assert.equal(exit, 0);
});
