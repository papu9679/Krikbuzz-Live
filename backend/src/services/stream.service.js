import mongoose from 'mongoose';
import { Ball, Chat, Prediction } from '../models/match.model.js';
import { leaderboard, present } from './match.service.js';
import { startClock } from './clock.service.js';

// One database change stream per active Function, shared by all sockets.
// Open the cursor BEFORE taking a replay watermark, even on a cold instance.
export function sharedFeed(wss, broadcast, match) {
	let current;
	function open() {
		const balls = Ball.collection.name;
		const chats = Chat.collection.name;
		const predictions = Prediction.collection.name;
		const stream = mongoose.connection.db.watch([
			{ $match: { $or: [
				{ 'ns.coll': balls, operationType: { $in: ['insert', 'update'] } },
				{ 'ns.coll': chats, operationType: 'insert' },
				{ 'ns.coll': predictions, operationType: 'update' },
			] } },
		], { fullDocument: 'updateLookup', maxAwaitTimeMS: 500 });
		const feed = { stream };
		current = feed;
		function forward(change) {
			const doc = change.fullDocument;
			if (doc?.matchId !== 'demo') return;
			if (change.ns.coll === chats) broadcast({ type: 'chat', message: doc });
			else if (change.ns.coll === predictions) {
				if (!feed.refresh) feed.refresh = setTimeout(async () => {
					feed.refresh = null;
					try {
						const rows = await leaderboard();
						if (feed === current) broadcast({ type: 'leaderboard', leaderboard: rows });
					} catch (error) { console.error(error.message); }
				}, 30);
			} else if (change.operationType === 'insert') {
				const { _id, ...ball } = doc;
				broadcast({ type: 'ball', ...present(ball) });
			} else {
				const { seq, ai, commentary, highlights } = doc;
				broadcast({ type: 'commentary', seq, ai, commentary, highlights });
			}
		}
		feed.ready = stream.tryNext().then(first => {
			if (current !== feed) return;
			if (first) forward(first);
			// Standby for previews or a stopped worker. Only runs with connected fans.
			feed.stopClock = startClock(match, 2700);
		});
		async function consume() {
			try {
				await feed.ready;
				while (current === feed) {
					const change = await stream.next();
					if (current === feed) forward(change);
				}
			} catch (error) {
				if (current !== feed) return;
				console.error('Live stream unavailable:', error.message);
				for (const client of wss.clients) client.terminate();
				await close().catch(error => console.error(error.message));
			}
		}
		void consume();
		return feed;
	}

	async function close() {
		const feed = current;
		if (!feed) return;
		current = null;
		clearTimeout(feed.refresh);
		await Promise.all([feed.stopClock?.(), feed.stream.close()]);
	}
	function subscribe(socket) {
		socket.once('close', () => {
			if (!wss.clients.size) close().catch(error => console.error(error.message));
		});
		return (current || open()).ready;
	}
	return { subscribe, close };
}
