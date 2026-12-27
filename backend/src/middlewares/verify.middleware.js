import jwt from 'jsonwebtoken';
import { User } from '../models/user.model.js';

export function fail(status, message) {
	throw Object.assign(new Error(message), { status });
}

export async function verify(req, res, next) {
	let claims;
	try {
		const token = req.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
		claims = jwt.verify(token, req.app.locals.secret, {
			algorithms: ['HS256'],
		});
	} catch {
		fail(401, 'Please sign in to continue.');
	}
	req.user = await User.findById(claims.sub);
	if (!req.user) fail(401, 'Please sign in again.');
	next();
}
export function admin(req, res, next) {
	if (req.user.role !== 'admin')
		fail(403, 'Only an admin can simulate a ball.');
	next();
}
