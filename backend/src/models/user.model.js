import mongoose from 'mongoose'

export const User = mongoose.model(
  'User',
  new mongoose.Schema(
    {
      name: { type: String, required: true },
      email: { type: String, unique: true, required: true },
      passwordHash: { type: String, required: true, select: false },
      role: { type: String, enum: ['fan', 'admin'], default: 'fan' },
    },
    { timestamps: true }
  )
)
