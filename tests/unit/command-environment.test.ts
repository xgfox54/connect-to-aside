import { describe, expect, it } from 'vitest';
import { commandEnvironment } from '../../src/commands/environment.js';

describe('command environment boundary', () => {
  it('inherits system paths but excludes unrelated parent process values', () => {
    const env = commandEnvironment({ SystemRoot: 'C:\\Windows', Path: 'fixture-path', CTA_ADMIN: 'synthetic', OPENAI_API_KEY: 'synthetic', UNKNOWN_SETTING: 'synthetic' });
    expect(env.SystemRoot).toBe('C:\\Windows');
    expect(env.Path).toBe('fixture-path');
    expect(Object.hasOwn(env, 'CTA_ADMIN')).toBe(false);
    expect(Object.hasOwn(env, 'OPENAI_API_KEY')).toBe(false);
    expect(Object.hasOwn(env, 'UNKNOWN_SETTING')).toBe(false);
  });
  it('accepts ordinary explicit options and replaces Windows names without duplicates', () => {
    const env = commandEnvironment({ Path: 'old' }, { PATH: 'new', NODE_ENV: 'test' });
    expect(env.PATH).toBe('new');
    expect(env.Path).toBeUndefined();
    expect(env.NODE_ENV).toBe('test');
  });
  it.each(['CTA_ADMIN', 'aside_auth', 'OPENAI_API_KEY', 'SERVICE_TOKEN', 'PRIVATE_KEY'])('rejects protected override %s', (name) => {
    expect(() => commandEnvironment({}, { [name]: 'synthetic' })).toThrow('credential and bridge control');
  });
});
