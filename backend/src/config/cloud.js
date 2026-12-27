import mongoose from 'mongoose';
import { connect } from './db.js';
import { Clock, ChatWindow, Archive } from '../models/cloud.model.js';

export async function connectCloud() {
	const uri = process.env.MONGODB_URI;
	if (!uri) throw new Error('Set MONGODB_URI to a dedicated replica-set database.');
	// Every query in a clock transaction must share its session, including retries.
	mongoose.set('transactionAsyncLocalStorage', true);
	await connect(uri, { maxPoolSize: 8, minPoolSize: 0, maxIdleTimeMS: 60000 });
	await Promise.all([Clock.init(), ChatWindow.init(), Archive.init()]);
	try {
		await Clock.updateOne({ _id: 'demo' }, { $setOnInsert: { revision: 0 } }, { upsert: true });
	} catch (error) {
		if (error.code !== 11000) throw error;
	}
}
