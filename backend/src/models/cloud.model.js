import mongoose from 'mongoose';

const { Schema } = mongoose;
export const Clock = mongoose.model('MatchClock', new Schema({
	_id: String,
	revision: Number,
}));

export const ChatWindow = mongoose.model('ChatWindow', new Schema({
	_id: String,
	attempts: [Number],
	expires: { type: Date, expires: 0 },
}));

const archive = new Schema({
	_id: Number,
	start: Number,
	end: { type: Number, unique: true },
	data: Buffer,
}, { versionKey: false });
export const Archive = mongoose.model('GameArchive', archive);
