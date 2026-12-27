import { gzip, gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import mongoose from 'mongoose';
import { Archive } from '../models/cloud.model.js';
import { Ball } from '../models/match.model.js';

const compress = promisify(gzip);
const expand = promisify(gunzip);

// Keep the current and most recently completed game available for late AI patches.
// Older games retain the exact API payload, including all snapshots and sequence IDs.
export async function archiveCompleted(throughGame) {
	if (throughGame < 1) return;
	const first = await Ball.findOne({ matchId: 'demo', game: { $lte: throughGame } })
		.sort({ game: 1 }).lean();
	if (!first) return;
	const game = first.game;
	const rows = await Ball.find({ matchId: 'demo', game }, { _id: 0 }).sort({ seq: 1 }).lean();
	if (!rows.at(-1)?.endGame || rows.length !== rows.at(-1).seq - rows[0].seq + 1) return;
	const data = await compress(JSON.stringify(rows));
	await mongoose.connection.transaction(async () => {
		if (await Archive.exists({ _id: game })) return;
		await Archive.create({ _id: game, start: rows[0].seq, end: rows.at(-1).seq, data });
		await Ball.deleteMany({ matchId: 'demo', game });
	});
}

async function archived(cursor, game) {
	const record = await Archive.findOne(game ? { _id: game } : { end: { $gt: cursor } }).sort({ end: 1 });
	if (!record || record.end <= cursor || (!game && record.start > cursor + 1)) return null;
	return JSON.parse(await expand(record.data));
}

export async function* history(since, high, game, shared) {
	let cursor = since;
	while (cursor < high) {
		let batch = shared && await archived(cursor, game);
		if (!batch) {
			const filter = { matchId: 'demo', seq: { $gt: cursor, $lte: high } };
			if (game) filter.game = game;
			batch = await Ball.find(filter, { _id: 0 }).sort({ seq: 1 }).limit(100).lean();
			// A game may have moved between the archive check and the live read.
			if (shared && (!batch.length || (!game && batch[0].seq !== cursor + 1)))
				batch = await archived(cursor, game) || batch;
		}
		const before = cursor;
		for (const b of batch) {
			if (b.seq <= cursor || b.seq > high) continue;
			if (!game && b.seq !== cursor + 1) throw new Error('Missing delivery in replay');
			cursor = b.seq;
			yield b;
		}
		if (cursor === before) {
			if (game) return;
			throw new Error('Missing delivery in replay');
		}
	}
}
