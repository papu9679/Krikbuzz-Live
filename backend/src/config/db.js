import mongoose from 'mongoose';
import { User } from '../models/user.model.js';
import { Ball, Chat, Prediction } from '../models/match.model.js';

export async function connect(uri, options = {}) {
	await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, ...options });
	await Promise.all(
		[User, Ball, Chat, Prediction].map((model) => model.init()),
	);
}
