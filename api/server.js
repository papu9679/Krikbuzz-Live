import { connectCloud } from '../backend/src/config/cloud.js';
import { createApp } from '../backend/src/app.js';
import { gemini } from '../backend/src/services/ai.service.js';

const secret = process.env.JWT_SECRET_KEY;
if (!secret || secret.length < 32) throw new Error('Set JWT_SECRET_KEY (32+ characters).');
await connectCloud();
const { server } = await createApp({ secret, ai: gemini(), shared: true });

// Vercel may pass the original request target or the internal rewrite destination.
server.prependListener('request', (req) => {
	const url = new URL(req.url, 'http://localhost');
	const route = url.searchParams.get('__route');
	if (url.pathname !== '/api/server' || !route || !/^[a-zA-Z0-9_/-]+$/.test(route)) return;
	url.searchParams.delete('__route');
	req.url = '/api/' + route + url.search;
});
server.prependListener('upgrade', (req) => {
	const url = new URL(req.url, 'http://localhost');
	if (url.pathname === '/api/server') req.url = '/ws' + url.search;
});

export default server;
