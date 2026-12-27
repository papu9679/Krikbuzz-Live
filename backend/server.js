import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { connect } from './src/config/db.js';
import { createApp } from './src/app.js';
import { gemini } from './src/services/ai.service.js';

const {
	PORT = 3000,
	MONGODB_URI,
	JWT_SECRET_KEY,
	REDIS_URL,
	UPSTREAM_URL,
} = process.env;
if (
	(process.env.NODE_ENV === 'production' || REDIS_URL) &&
	!(JWT_SECRET_KEY?.length >= 32)
)
	throw new Error(
		'Set JWT_SECRET_KEY to a long random secret (32+ characters).',
	);
if (!JWT_SECRET_KEY)
	console.warn('Ephemeral development secret. Sessions expire on restart.');
await connect(MONGODB_URI);
const ai = gemini();
const app = await createApp({
	secret: JWT_SECRET_KEY || randomBytes(48).toString('hex'),
	ai,
	redisUrl: REDIS_URL,
	upstream: UPSTREAM_URL,
});
const timer = UPSTREAM_URL
	? null
	: setInterval(() => {
			app.match.tick().catch((error) => console.error(error.message));
		}, 2500);
app.server.listen(Number(PORT), () =>
	console.log(
		'Krikbuzz Live on port',
		PORT,
		ai ? 'with Gemini' : 'with local fallbacks',
	),
);
async function stop() {
	clearInterval(timer);
	await app.close();
	await mongoose.disconnect();
}
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
