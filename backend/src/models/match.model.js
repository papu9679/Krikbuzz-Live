import mongoose from 'mongoose'

const { Schema } = mongoose
const delivery = new Schema(
  {
    matchId: String,
    game: Number,
    seq: Number,
    innings: Number,
    over: Number,
    ball: Number,
    batter: String,
    bowler: String,
    runs: Number,
    wicket: Boolean,
    extra: String,
    legal: Boolean,
    overRuns: Number,
    endOver: Boolean,
    endInnings: Boolean,
    endGame: Boolean,
    score: Object,
    first: Object,
    commentary: String,
    ai: Boolean,
    highlights: [String],
    at: Date,
  },
  { versionKey: false }
)
delivery.index({ matchId: 1, seq: 1 }, { unique: true })
delivery.index({ matchId: 1, game: 1, innings: 1, over: 1 })
export const Ball = mongoose.model('Ball', delivery)

const prediction = new Schema(
  {
    matchId: String,
    game: Number,
    innings: Number,
    over: Number,
    user: String,
    name: String,
    bucket: { type: String, enum: ['0-5', '6-10', '11+'] },
    points: Number,
    actual: Number,
    voided: Boolean,
  },
  { timestamps: true }
)
prediction.index({ matchId: 1, game: 1, innings: 1, over: 1, user: 1 }, { unique: true })
export const Prediction = mongoose.model('Prediction', prediction)

const chat = new Schema(
  {
    matchId: String,
    user: String,
    name: String,
    text: String,
    at: Date,
    demo: Boolean,
  },
  { versionKey: false }
)
chat.index({ matchId: 1, _id: -1 })
export const Chat = mongoose.model('Chat', chat)
