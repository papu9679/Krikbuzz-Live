import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { login, signup } from '../controllers/auth.controller.js';

const router = Router();
router.use(
	rateLimit({
		windowMs: 60000,
		limit: 60,
		message: { error: 'Too many attempts. Try again shortly.' },
	}),
);
router.post('/signup', signup);
router.post('/login', login);
export default router;
