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

// Validate environment variables for production or when using Redis
if (
	(process.env.NODE_ENV === 'production' || REDIS_URL) &&
	!(JWT_SECRET_KEY?.length >= 32)
) {
	throw new Error(
		'Set JWT_SECRET_KEY to a long random secret (32+ characters).',
	);
}

// Warn if JWT_SECRET_KEY is not set, indicating that sessions will expire on restart
if (!JWT_SECRET_KEY) {
	console.warn('Ephemeral development secret. Sessions expire on restart.');
}

// Connect to MongoDB and initialize AI service
await connect(MONGODB_URI);

// Initialize AI service (Gemini) and create the application
const ai = gemini();

// Create the application with the necessary configurations
const app = await createApp({
	secret: JWT_SECRET_KEY || randomBytes(48).toString('hex'),
	ai,
	redisUrl: REDIS_URL,
	upstream: UPSTREAM_URL,
});

// Start the server and set up a timer for ticking the match engine if UPSTREAM_URL is not set
const timer = UPSTREAM_URL
	? null
	: setInterval(() => {
			app.match.tick().catch((error) => console.error(error.message));
		}, 2500);

// Start the server and log the status
app.server.listen(Number(PORT), () =>
	console.log(
		'Krikbuzz Live on port',
		PORT,
		ai ? 'with Gemini' : 'with local fallbacks',
	),
);

// Gracefully handle shutdown signals to stop the server and disconnect from MongoDB
async function stop() {
	clearInterval(timer);
	await app.close();
	await mongoose.disconnect();
}

// Listen for termination signals and invoke the stop function
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
