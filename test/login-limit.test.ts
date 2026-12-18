import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runDoctor } from '../src/index.js';
import { makeProject } from './helpers.js';

const scan = async (files: Record<string, string>) => {
  const report = await runDoctor(makeProject(files), { offline: true, useGit: false });
  return report.categories.flatMap((c) => c.findings).filter((f) => f.id === 'no-login-rate-limit');
};
const pkg = (deps: Record<string, string>) => JSON.stringify({ name: 'app', dependencies: deps });
const express = pkg({ express: '^4', bcryptjs: '^2' });
const login = `import express from 'express';
import bcrypt from 'bcryptjs';
const app = express();
app.post('/api/login', async (req, res) => {
  const user = await db.user.findUnique({ where: { email: req.body.email } });
  if (!user || !(await bcrypt.compare(req.body.password, user.hash))) return res.status(401).end();
  res.json({ ok: true });
});
`;
const flask = `from flask import Flask
from werkzeug.security import check_password_hash
app = Flask(__name__)

@app.route('/login', methods=['POST'])
def login():
    if not check_password_hash(user.password, request.form['password']):
        abort(401)
`;

test('a password sign-in with no limit is reported once, at the password check', async () => {
  const found = await scan({ 'package.json': express, 'server.js': login });
  assert.equal(found.length, 1);
  assert.equal(found[0]!.location?.line, 6);
  assert.equal((await scan({ 'requirements.txt': 'flask\n', 'app.py': flask })).length, 1);
});

test('any visible rate limit silences it', async () => {
  const limited = `import rateLimit from 'express-rate-limit';\n${login}`;
  assert.deepEqual(await scan({ 'package.json': express, 'server.js': limited }), []);
  const py = `from flask_limiter import Limiter\n${flask}`;
  assert.deepEqual(await scan({ 'requirements.txt': 'flask\n', 'app.py': py }), []);
});

test('a password check that is not a sign-in, or no password check, is not reported', async () => {
  const change = `import bcrypt from 'bcryptjs';
export async function changePassword(user, old) {
  return bcrypt.compare(old, user.hash);
}
`;
  assert.deepEqual(await scan({ 'package.json': express, 'src/account.js': change }), []);
  const provider = `export async function login(email, password) {
  return supabase.auth.signInWithPassword({ email, password });
}
`;
  assert.deepEqual(await scan({ 'package.json': express, 'src/login.js': provider }), []);
});

test('the finding points at the password check, not at the helper that is only defined there', async () => {
  const code = `def verify_password(plain, hashed):
    return pwd_context.verify(plain, hashed)

@app.post("/login")
def login(form):
    return verify_password(form.password, user.hash)
`;
  const found = await scan({ 'requirements.txt': 'fastapi\n', 'auth.py': code });
  assert.equal(found[0]!.location?.line, 2);
});
