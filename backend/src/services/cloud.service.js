import mongoose from 'mongoose';
import { Clock, ChatWindow } from '../models/cloud.model.js';
import { fail } from '../middlewares/verify.middleware.js';

// The write to the same document forces a conflict if a new delivery and a pick
// race on separate instances. MongoDB retries the losing transaction on a fresh snapshot.
export function serialized(operation) {
	return mongoose.connection.transaction(async () => {
		const locked = await Clock.updateOne({ _id: 'demo' }, { $inc: { revision: 1 } });
		if (!locked.matchedCount) throw new Error('Missing match clock');
		return operation();
	});
}

export async function takeChatSlot(id) {
	const now = Date.now();
	// Return the decision from this atomic update, before a competing request
	// can change the window.
	const recent = { $filter: {
		input: { $ifNull: ['$attempts', []] }, as: 'time',
		cond: { $gt: ['$$time', now - 10000] },
	} };
	const result = await ChatWindow.collection.findOneAndUpdate(
		{ _id: id },
		[
			{ $set: { attempts: recent, expires: new Date(now + 60000) } },
			{ $set: { allowed: { $lt: [{ $size: '$attempts' }, 5] } } },
			{ $set: { attempts: { $cond: [
				'$allowed', { $concatArrays: ['$attempts', [now]] }, '$attempts',
			] } } },
		],
		{ upsert: true, returnDocument: 'after', includeResultMetadata: false },
	);
	if (!result.allowed) fail(429, 'Five messages per 10 seconds. Try again shortly.');
}
