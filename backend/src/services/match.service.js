import { Ball, Prediction, Chat } from '../models/match.model.js';
import {
	deliver,
	draw,
	pointsFor,
	nextMarket,
	buckets,
	status,
} from './cricket.service.js';
import { localLine, commentary, highlights, blocked } from './ai.service.js';
import { fail } from '../middlewares/verify.middleware.js';
import { serialized, takeChatSlot } from './cloud.service.js';
import { archiveCompleted } from './history.service.js';

const matchId = 'demo';
const ignoreError = (error) => console.error(error.message);
export const latest = () =>
	Ball.findOne({ matchId }, { _id: 0 }).sort({ seq: -1 }).lean();
export const present = (b) => ({
	...b,
	market: nextMarket(b),
	status: status(b),
});
export function sequence(value) {
	if (value === undefined || value === null) return 0;
	if (
		typeof value !== 'string' ||
		!/^\d+$/.test(value) ||
		!Number.isSafeInteger(Number(value))
	)
		fail(400, 'Invalid sequence.');
	return Number(value);
}
export const recentChat = async () =>
	(await Chat.find({ matchId }).sort({ _id: -1 }).limit(50).lean()).reverse();
export function leaderboard() {
	return Prediction.aggregate([
		{ $match: { matchId, points: { $exists: true } } },
		{
			$group: {
				_id: '$user',
				name: { $last: '$name' },
				points: { $sum: '$points' },
				played: { $sum: 1 },
			},
		},
		{ $sort: { points: -1, played: 1, _id: 1 } },
		{ $limit: 100 },
	]);
}
function scope({ game, innings, over }) {
	return { matchId, game, innings, over };
}
async function settle(b) {
	const filter = { ...scope(b), points: { $exists: false } };
	const result = await Prediction.bulkWrite(
		buckets.map((bucket) => ({
			updateMany: {
				filter: { ...filter, bucket },
				update: {
					$set: { points: pointsFor(bucket, b.overRuns), actual: b.overRuns },
				},
			},
		})),
	);
	return result.modifiedCount;
}

export function engine(publish, ai, shared = false) {
	let tail = Promise.resolve();
	function ordered(fn) {
		if (shared) return serialized(fn);
		const operation = tail.then(fn);
		tail = operation.catch(() => {});
		return operation;
	}
	async function initialize(seed) {
		if (!(await latest()) && seed) {
			// Deterministic opening history so a fresh demo starts mid-chase.
			let n = 42,
				b;
			const random = () => (n = (n * 16807) % 2147483647) / 2147483647;
			const history = [];
			do {
				b = deliver(b, draw(random));
				b.commentary = localLine(b);
				if (b.endInnings) b.highlights = await highlights(null, b);
				history.push(b);
			} while (b.innings === 1 || b.score.legalBalls < 38);
			history.forEach((x, i) => {
				x.at = new Date(Date.now() - (history.length - i) * 2500);
			});
			await Ball.insertMany(history);
			await Chat.insertMany(
				[
					['Arjun Mehta', 'What a chase this is turning into! 🔥'],
					['Priya Shah', 'That crowd at Wankhede 💙'],
					['Kabir Singh', 'Come on India! 🏏'],
					['Maya Rao', 'The next over could change everything 👀'],
				].map(([name, text], i) => ({
					name,
					text,
					user: 'demo' + i,
					matchId,
					at: new Date(Date.now() - (4 - i) * 22000),
					demo: true,
				})),
			);
		}
	}
	async function setup(seed = true) {
		if (!(await latest())) await ordered(() => initialize(seed));
		// Shared mode commits scoring and deliveries in the same transaction.
		if (shared) return;
		// An interrupted settlement is idempotent, including on standalone MongoDB.
		for (const p of await Prediction.find({
			matchId,
			points: { $exists: false },
			voided: { $ne: true },
		}).lean()) {
			const end = await Ball.findOne({ ...scope(p), endOver: true }).lean();
			if (end) await settle(end);
			else if (
				await Ball.exists({
					matchId,
					game: p.game,
					innings: p.innings,
					endInnings: true,
					over: { $lt: p.over },
				})
			) {
				await Prediction.updateOne({ _id: p._id }, { voided: true });
			}
		}
	}
	async function annotate(b) {
		const patch = {};
		if (ai) {
			const line = await commentary(ai, b);
			if (line) Object.assign(patch, { commentary: line, ai: true });
		}
		if (b.endInnings) patch.highlights = await highlights(ai, b);
		if (!Object.keys(patch).length) return;
		await Ball.updateOne({ matchId, seq: b.seq }, { $set: patch });
		if (!shared) publish({ type: 'commentary', seq: b.seq, ...patch });
	}
	async function tick(outcome, interval = 0) {
		const { b, changed, skipped } = await ordered(async () => {
			const last = await latest();
			if (last && interval && Date.now() - last.at.getTime() < interval)
				return { b: last, skipped: true };
			const b = deliver(last, outcome);
			b.commentary = localLine(b);
			if (b.endInnings) b.highlights = await highlights(null, b);
			await Ball.create(b);
			let changed = 0;
			if (b.endOver) {
				changed = await settle(b);
				if (b.endInnings) {
					const voided = await Prediction.updateMany(
						{ ...scope(b), over: { $gt: b.over }, points: { $exists: false } },
						{ $set: { voided: true } },
					);
					changed += voided.modifiedCount;
				}
			}
			return { b, changed };
		});
		const value = present(b);
		if (skipped) return value;
		// Publish and call providers only after commit. Transaction retries must
		// never send duplicate events or incur extra model requests.
		if (!shared) publish({ type: 'ball', ...value });
		if (ai) annotate(b).catch(ignoreError);
		if (!shared && changed) publish({ type: 'leaderboard', leaderboard: await leaderboard() });
		if (shared && b.endGame) archiveCompleted(b.game - 1).catch(ignoreError);
		return value;
	}
	async function advance(interval) {
		const last = await latest();
		if (last && Date.now() - last.at.getTime() < interval) return last;
		return tick(undefined, interval);
	}
	function predict(user, { game, innings, over, bucket }) {
		return ordered(async () => {
			if (
				![1, 2].includes(innings) ||
				!Number.isInteger(over) ||
				over < 1 ||
				over > 20 ||
				!buckets.includes(bucket)
			)
				fail(400, 'Invalid innings, over or bucket.');
			const market = nextMarket(await latest());
			if (
				(game !== undefined && game !== market.game) ||
				innings !== market.innings ||
				over !== market.over
			)
				fail(409, 'That over is locked. Pick the next over.');
			return Prediction.create({
				...scope(market),
				bucket,
				user: user.id,
				name: user.name,
			});
		});
	}
	const attempts = new Map();
	function localSlot(user) {
		const now = Date.now();
		for (const [id, times] of attempts)
			if (times.at(-1) <= now - 10000) attempts.delete(id);
		const times = (attempts.get(user.id) ?? []).filter((t) => t > now - 10000);
		if (times.length >= 5)
			fail(429, 'Five messages per 10 seconds. Try again shortly.');
		attempts.set(user.id, [...times, now]);
	}
	async function chat(user, text) {
		if (shared) await takeChatSlot(user.id);
		else localSlot(user);
		if (await blocked(ai, text)) fail(422, 'Please keep the chat friendly.');
		const message = await Chat.create({
			matchId,
			user: user.id,
			name: user.name,
			text,
			at: new Date(),
		});
		if (!shared) publish({ type: 'chat', message });
		return message;
	}
	return { tick, advance, predict, chat, setup };
}
