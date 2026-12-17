import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runDoctor } from '../src/index.js';
import { category, makeProject } from './helpers.js';

// cors-any-origin-credentials: every website is allowed to make requests with the visitor's cookies.

const scan = async (files: Record<string, string>) => {
  const r = await runDoctor(
    makeProject({
      'package.json': JSON.stringify({
        name: 'api',
        dependencies: { express: '^5', cors: '^2', jsonwebtoken: '^9' },
      }),
      'server/session.ts':
        "import jwt from 'jsonwebtoken';\nexport const who = (t: string) => jwt.verify(t, process.env.JWT_SECRET!);\n",
      ...files,
    }),
    { offline: true, useGit: false },
  );
  return category(r, 'access').findings.filter((f) => f.id === 'cors-any-origin-credentials');
};
const express = (options: string) =>
  scan({ 'server/app.ts': `import cors from 'cors';\napp.use(cors(${options}));\n` });
const python = (path: string, code: string) => scan({ [path]: code });

test('origin: true with credentials is a warning, on its line', async () => {
  const found = await express('{ origin: true, credentials: true }');
  assert.equal(found.length, 1);
  assert.equal(found[0]!.severity, 'warning');
  assert.equal(found[0]!.location?.line, 2);
});

test('origin "*" with credentials is reported', async () => {
  assert.equal((await express("{ origin: '*', credentials: true }")).length, 1);
});

test('no credentials, or a named origin, is fine', async () => {
  for (const o of [
    '',
    "{ origin: '*' }",
    '{ origin: true }',
    "{ origin: 'https://app.example.com', credentials: true }",
    "{ origin: ['https://a.example.com'], credentials: true }",
    '{ origin: allowed, credentials: true }',
    "{ origin: isDev ? true : 'https://app.example.com', credentials: true }",
  ])
    assert.deepEqual(await express(o), [], o);
});

test('echoing the Origin header back with credentials is reported', async () => {
  const code = `export function headers(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
}
`;
  assert.equal((await scan({ 'server/cors.ts': code })).length, 1);
});

test('echoing the Origin header after checking it against a list is fine', async () => {
  const code = `export function headers(req: any, res: any) {
  if (!ALLOWED.includes(req.headers.origin)) return;
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
}
`;
  assert.deepEqual(await scan({ 'server/cors.ts': code }), []);
});

test('FastAPI with allow_origins=["*"] and allow_credentials=True is reported', async () => {
  const code =
    'from fastapi.middleware.cors import CORSMiddleware\napp.add_middleware(\n    CORSMiddleware,\n    allow_origins=["*"],\n    allow_credentials=True,\n)\n';
  assert.equal((await python('api/main.py', code)).length, 1);
});

test('FastAPI with origins from settings is fine', async () => {
  const code =
    'from fastapi.middleware.cors import CORSMiddleware\napp.add_middleware(CORSMiddleware, allow_origins=settings.origins, allow_credentials=True)\n';
  assert.deepEqual(await python('api/main.py', code), []);
});

test('Django with every origin and credentials allowed is reported', async () => {
  const code = 'CORS_ALLOW_ALL_ORIGINS = True\nCORS_ALLOW_CREDENTIALS = True\n';
  assert.equal((await python('config/settings.py', code)).length, 1);
  assert.deepEqual(await python('config/settings.py', 'CORS_ALLOW_ALL_ORIGINS = True\n'), []);
});

test('Django with "allow all" only under DEBUG is fine', async () => {
  const code = 'CORS_ALLOW_CREDENTIALS = True\nif DEBUG:\n    CORS_ALLOW_ALL_ORIGINS = True\n';
  assert.deepEqual(await python('config/settings.py', code), []);
});

test('a test file is not judged', async () => {
  assert.deepEqual(
    await scan({
      'test/app.test.ts': "import cors from 'cors';\napp.use(cors({ origin: true, credentials: true }));\n",
    }),
    [],
  );
});
