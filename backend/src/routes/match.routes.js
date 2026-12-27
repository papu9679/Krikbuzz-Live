import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { verify, admin } from '../middlewares/verify.middleware.js';
import * as c from '../controllers/match.controller.js';

const router = Router();
router.get('/', c.matches);
router.get('/demo/balls', c.balls);
router.get('/demo/leaderboard', c.leaders);
router.get('/demo/chat', c.messages);
router.post('/demo/chat', verify, c.chat);
router.get('/demo/predictions', verify, c.mine);
router.post('/demo/predictions', verify, c.predict);
router.post(
	'/demo/ask',
	rateLimit({
		limit: 30,
		windowMs: 60000,
		message: { error: 'Please wait before asking again.' },
	}),
	c.question,
);
router.post('/demo/simulate', verify, admin, c.simulate);
export default router;
