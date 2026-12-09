const jwt = require('jsonwebtoken');

function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      'JWT_SECRET is missing or too short. Set a long random value (32+ characters) in backend/.env'
    );
  }
  return secret;
}

function signToken(user) {
  return jwt.sign({ sub: String(user.id), role: user.role, ver: user.token_version || 0 }, getSecret(), {
    algorithm: 'HS256',
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
  });
}

function verifyToken(token) {
  return jwt.verify(token, getSecret(), { algorithms: ['HS256'] }); // only the algorithm we sign with
}

// Called at server start so a missing secret is caught immediately.
const assertJwtConfigured = () => getSecret();

module.exports = { signToken, verifyToken, assertJwtConfigured };
