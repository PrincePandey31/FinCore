import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiClient } from '../src/lib/api.ts';

function fakeFetch(expected, expectedCredentials, token) {
  return async (url, options) => {
    assert.equal(url, expected);
    assert.equal(options.credentials, expectedCredentials);
    assert.equal(options.headers.Authorization, token);
    assert.equal(options.redirect, 'error');
    return Response.json({success:true,data:{ok:true}});
  };
}
test('protected HTTPS tunnel retains same-origin access cookie on login', async () => {
  globalThis.window = {location:{origin:'https://example.trycloudflare.com'}};
  try {
    const c = new ApiClient('same-origin', fakeFetch('https://example.trycloudflare.com/api/v1/auth/login','same-origin',undefined));
    await c.post('/auth/login',{},true);
  } finally { delete globalThis.window; }
});
test('protected API keeps bearer authentication and same-origin access cookie', async () => {
  globalThis.window = {location:{origin:'https://example.trycloudflare.com'}};
  try {
    const c = new ApiClient('same-origin', fakeFetch('https://example.trycloudflare.com/api/v1/wallets','same-origin','Bearer synthetic-token'));
    c.setSession({accessToken:'synthetic-token',refreshToken:'synthetic-refresh',expiresIn:300});
    await c.get('/wallets');
  } finally { delete globalThis.window; }
});
test('different API origin does not receive browser credentials', async () => {
  globalThis.window = {location:{origin:'https://example.trycloudflare.com'}};
  try {
    const c = new ApiClient('https://other.example.invalid', fakeFetch('https://other.example.invalid/api/v1/auth/login','omit',undefined));
    await c.post('/auth/login',{},true);
  } finally { delete globalThis.window; }
});
test('standalone server does not attach browser cookies', async () => {
  const c = new ApiClient('same-origin', fakeFetch('http://localhost:8080/api/v1/auth/login','omit',undefined));
  await c.post('/auth/login',{},true);
});
