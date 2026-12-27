import { connectCloud } from './src/config/cloud.js';
import { createApp } from './src/app.js';
import { gemini } from './src/services/ai.service.js';

const secret = process.env.JWT_SECRET_KEY;
if (!secret || secret.length < 32) throw new Error('Set JWT_SECRET_KEY (32+ characters).');
await connectCloud();
const { server } = await createApp({ secret, ai: gemini(), shared: true });

// Services preserves the /api/* and /ws paths and query strings.
export default server;
