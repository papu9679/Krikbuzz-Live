import express from 'express';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import auth from './routes/auth.routes.js';
import matches from './routes/match.routes.js';
import { engine, latest } from './services/match.service.js';
import { hub } from './services/hub.service.js';

export async function createApp({
	secret,
	ai = null,
	redisUrl,
	upstream,
	seed = true,
	shared = false,
}) {
	if (!secret) throw new Error('JWT secret required');
	if (upstream && !redisUrl) throw new Error('A replica requires REDIS_URL');

	// Create the Express application and HTTP server
	const app = express();
	const server = createServer(app);
	const match = engine((event) => sockets.publish(event), ai, shared);

	// Set up WebSocket hub for real-time communication
	const sockets = await hub(
		server,
		redisUrl,
		Boolean(upstream),
		shared ? match : null,
	);

	// Store shared resources in app.locals for access in routes and middleware
	app.locals.shared = shared;
	app.locals.secret = secret;
	app.locals.ai = ai;
	app.locals.engine = match;

	if (!upstream) {
		await match.setup(seed);
		if (!(await latest())) await match.tick();
	}

	app.disable('x-powered-by');
	if (shared) app.set('trust proxy', 1);
	if (process.env.TRUST_PROXY_HOPS) {
		app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS));
	}

	// Middleware and route setup
	app.use(cors({ origin: process.env.FRONTEND_BASE_URL }));
	app.use(express.json({ limit: '8kb' }));
	app.use('/api', (req, res, next) => {
		res.set('Cache-Control', 'no-store');
		next();
	});
	app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

	// Proxy POST requests to the upstream server if UPSTREAM_URL is set
	if (upstream)
		app.post('/api/*path', async (req, res) => {
			const result = await fetch(upstream + req.originalUrl, {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					authorization: req.get('authorization') || '',
				},
				body: JSON.stringify(req.body ?? {}),
				redirect: 'error',
				signal: AbortSignal.timeout(10000),
			});
			res
				.status(result.status)
				.type(result.headers.get('content-type') || 'text/plain')
				.send(await result.text());
		});

	// Set up authentication and match routes
	app.use('/api/auth', auth);

	if (shared) {
		// A preview doesn't run a daemon. Resume the demo on the next spectator read.
		app.get(
			['/api/matches', '/api/matches/demo/balls'],
			async (req, res, next) => {
				await match.advance(2700);
				next();
			},
		);
	}

	// Set up match routes and handle 404 for unmatched routes
	app.use('/api/matches', matches);
	app.use('/api', (req, res) =>
		res.status(404).json({ error: 'Match or route not found.' }),
	);

	// Serve static files for the frontend if not in shared mode
	if (!shared) {
		const dist = fileURLToPath(
			new URL('../../frontend/dist/', import.meta.url),
		);
		app.use(express.static(dist));
		app.get('/{*path}', (req, res) =>
			res.sendFile('index.html', { root: dist }),
		);
	}

	// Error handling middleware for various error scenarios
	app.use((err, req, res, next) => {
		if (res.headersSent) return next(err);
		if (err.code === 11000)
			return res
				.status(409)
				.json({ error: 'This email or prediction is already registered.' });
		if (err.status >= 400 && err.status < 500)
			return res
				.status(err.status)
				.json({ error: err.type ? 'Invalid request body.' : err.message });
		console.error(err.message);
		res.status(500).json({ error: 'Something went wrong. Please try again.' });
	});
	return {
		server,
		match,
		close: async () => {
			await sockets.close();
			await new Promise((resolve) => server.close(resolve));
		},
	};
}
