import { describe, expect, it, vi } from 'vitest';
import { allowedOrigins, resolveJwtSecret } from './config';
import { canAccessProject, projectScope } from './middleware/ownership';
import { rateLimit } from './middleware/rateLimit';
import { inventoryCreateSchema, layoutPatchSchema, loginSchema, projectCreateSchema, roomCreateSchema } from './validation';

describe('JWT secret', () => {
  it('refuses a missing or publicly known secret in production', () => {
    expect(() => resolveJwtSecret({ NODE_ENV: 'production' })).toThrow(/JWT_SECRET/);
    expect(() => resolveJwtSecret({ NODE_ENV: 'production', JWT_SECRET: 'secret' })).toThrow();
    expect(() => resolveJwtSecret({ NODE_ENV: 'production', JWT_SECRET: 'supersecretjwtkey_changeme_in_production' })).toThrow();
    expect(() => resolveJwtSecret({ NODE_ENV: 'production', JWT_SECRET: 'short' })).toThrow();
  });

  it('accepts a real secret and never returns a known default in development', () => {
    expect(resolveJwtSecret({ NODE_ENV: 'production', JWT_SECRET: 'a'.repeat(32) })).toBe('a'.repeat(32));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fallback = resolveJwtSecret({ NODE_ENV: 'development' });
    expect(fallback).not.toBe('secret');
    expect(fallback.length).toBeGreaterThanOrEqual(32);
    expect(resolveJwtSecret({ NODE_ENV: 'development' })).not.toBe(fallback); // random each time
  });
});

describe('CORS origins', () => {
  it('defaults to local dev origins and never allows a wildcard', () => {
    expect(allowedOrigins({})).toContain('http://localhost:5173');
    expect(allowedOrigins({ CORS_ORIGINS: '*' })).not.toContain('*');
    expect(allowedOrigins({ CORS_ORIGINS: 'https://a.example, https://b.example' })).toEqual(['https://a.example', 'https://b.example']);
  });
});

describe('project ownership', () => {
  const project = { designerId: 'designer-1' };
  it('lets designers reach only their own projects', () => {
    expect(canAccessProject({ id: 'designer-1', role: 'DESIGNER' }, project)).toBe(true);
    expect(canAccessProject({ id: 'designer-2', role: 'DESIGNER' }, project)).toBe(false);
    expect(canAccessProject({ id: 'designer-2', role: 'DESIGNER' }, { designerId: null })).toBe(false);
  });
  it('lets admin and sales roles reach every project, and rejects anonymous callers', () => {
    expect(canAccessProject({ id: 'a', role: 'ADMIN' }, project)).toBe(true);
    expect(canAccessProject({ id: 's', role: 'SALES_EXECUTIVE' }, project)).toBe(true);
    expect(canAccessProject(undefined, project)).toBe(false);
  });
  it('scopes project lists for designers only', () => {
    expect(projectScope({ id: 'd1', role: 'DESIGNER', email: '', name: '' })).toEqual({ designerId: 'd1' });
    expect(projectScope({ id: 'a1', role: 'ADMIN', email: '', name: '' })).toEqual({});
  });
});

describe('request validation', () => {
  it('rejects malformed logins', () => {
    expect(loginSchema.safeParse({ email: 'nope', password: 'x' }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'a@b.co', password: 'x' }).success).toBe(true);
  });
  it('requires a name and client for projects and rejects unknown types', () => {
    expect(projectCreateSchema.safeParse({ name: '', clientId: 'c' }).success).toBe(false);
    expect(projectCreateSchema.safeParse({ name: 'Home', clientId: 'c', type: 'CASTLE' }).success).toBe(false);
    expect(projectCreateSchema.safeParse({ name: 'Home', clientId: 'c', type: 'BEDROOM' }).success).toBe(true);
  });
  it('coerces numeric strings for room sizes but rejects zero, negative and absurd values', () => {
    expect(roomCreateSchema.parse({ projectId: 'p', length: '12', width: '10' }).length).toBe(12);
    expect(roomCreateSchema.safeParse({ projectId: 'p', length: 0, width: 10 }).success).toBe(false);
    expect(roomCreateSchema.safeParse({ projectId: 'p', length: 1e6, width: 10 }).success).toBe(false);
  });
  it('validates layout items', () => {
    const ok = { items: [{ furnitureItemId: 'f', x: 1, y: 2, widthFt: 3, heightFt: 2 }] };
    expect(layoutPatchSchema.safeParse(ok).success).toBe(true);
    expect(layoutPatchSchema.safeParse({ items: [{ furnitureItemId: 'f', x: 'a', y: 2, widthFt: 3, heightFt: 2 }] }).success).toBe(false);
  });
});

describe('inventory validation', () => {
  it('accepts a valid item and coerces numeric strings', () => {
    const parsed = inventoryCreateSchema.parse({ name: 'Plywood 18mm', category: 'Boards', unit: 'Sheets', stock: '100', unitPrice: '1500' });
    expect(parsed.stock).toBe(100);
  });
  it('rejects a blank name and negative stock or price', () => {
    expect(inventoryCreateSchema.safeParse({ name: ' ', category: 'Boards', unit: 'Sheets', stock: 1, unitPrice: 1 }).success).toBe(false);
    expect(inventoryCreateSchema.safeParse({ name: 'x', category: 'Boards', unit: 'Sheets', stock: -1, unitPrice: 1 }).success).toBe(false);
    expect(inventoryCreateSchema.safeParse({ name: 'x', category: 'Boards', unit: 'Sheets', stock: 1, unitPrice: -5 }).success).toBe(false);
  });
});

describe('login rate limit', () => {
  it('allows the limit, then answers 429', () => {
    const limiter = rateLimit(3, 60_000);
    const res = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() };
    const next = vi.fn();
    for (let i = 0; i < 3; i++) limiter({ ip: '1.2.3.4' } as never, res as never, next);
    expect(next).toHaveBeenCalledTimes(3);
    limiter({ ip: '1.2.3.4' } as never, res as never, next);
    expect(res.status).toHaveBeenCalledWith(429);
    limiter({ ip: '9.9.9.9' } as never, res as never, next); // a different client is unaffected
    expect(next).toHaveBeenCalledTimes(4);
  });
});
