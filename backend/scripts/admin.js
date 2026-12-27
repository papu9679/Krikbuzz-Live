import 'dotenv/config';
import mongoose from 'mongoose';
import { connect } from '../src/config/db.js';
import { User } from '../src/models/user.model.js';

const email = process.argv[2]?.trim().toLowerCase();
if (!email) throw new Error('Usage: npm run admin -- fan@example.com');
await connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/krikbuzz');
try {
	const result = await User.updateOne({ email }, { $set: { role: 'admin' } });
	if (!result.matchedCount) throw new Error('No such user');
	console.log('Admin role granted');
} finally {
	await mongoose.disconnect();
}
