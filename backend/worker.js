import 'dotenv/config';
import mongoose from 'mongoose';
import { connectCloud } from './src/config/cloud.js';
import { gemini } from './src/services/ai.service.js';
import { engine } from './src/services/match.service.js';
import { startClock } from './src/services/clock.service.js';

await connectCloud();
const match = engine(() => {}, gemini(), true);
await match.setup();
const stop = startClock(match, 2500);
console.log('Simulator started. One delivery every 2.5 seconds.');

async function shutdown() {
	await stop();
	await mongoose.disconnect();
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
