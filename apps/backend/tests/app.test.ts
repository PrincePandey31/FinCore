import { describe,it,expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
describe('foundation API',()=>{
 it('health',async()=>{const r=await request(app).get('/health');expect(r.status).toBe(200);expect(r.body.mode).toBe('simulation');expect(r.headers['x-request-id']).toBeTruthy();});
 it('readiness is process-only',async()=>{const r=await request(app).get('/ready');expect(r.body.scope).toBe('process-only');});
 it('version',async()=>{const r=await request(app).get('/api/v1');expect(r.body.data.phase).toBe(1);});
 it('unknown route',async()=>{const r=await request(app).get('/missing');expect(r.status).toBe(404);expect(r.body.error.code).toBe('NOT_FOUND');});
 it('invalid JSON',async()=>{const r=await request(app).post('/missing').set('Content-Type','application/json').send('{');expect(r.status).toBe(400);expect(r.body.error.code).toBe('INVALID_JSON');});
});
