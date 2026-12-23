import jwt from 'jsonwebtoken'
import bcrypt from 'bcryptjs'
import { User } from '../models/user.model.js'
import { fail } from '../middlewares/verify.middleware.js'

function credentials(req) {
  const { email, password } = req.body ?? {}
  if (
    typeof email !== 'string' ||
    email.length > 254 ||
    !/^\S+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    typeof password !== 'string' ||
    password.length < 6 ||
    Buffer.byteLength(password) > 72
  ) {
    fail(400, 'Enter a valid email and a password of 6–72 bytes.')
  }
  return { email: email.trim().toLowerCase(), password }
}
function session(req, user) {
  const { id, name, email, role } = user
  return {
    token: jwt.sign({ sub: id }, req.app.locals.secret, { expiresIn: '7d' }),
    user: { id, name, email, role },
  }
}
export async function signup(req, res) {
  const { email, password } = credentials(req)
  const name = req.body.name
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 40)
    fail(400, 'Enter a name of up to 40 characters.')
  const user = await User.create({
    email,
    name: name.trim(),
    passwordHash: await bcrypt.hash(password, 11),
  })
  res.status(201).json(session(req, user))
}
export async function login(req, res) {
  const { email, password } = credentials(req)
  const user = await User.findOne({ email }).select('+passwordHash')
  if (!user || !(await bcrypt.compare(password, user.passwordHash)))
    fail(401, 'Email or password is incorrect.')
  res.json(session(req, user))
}
