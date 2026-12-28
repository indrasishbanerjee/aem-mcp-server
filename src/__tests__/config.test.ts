import { describe, expect, it } from '@jest/globals';
import { loadConfig } from '../config.js';
import { AEM_ERROR_CODES } from '../errors.js';

function baseEnv(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'development',
    AEM_HOST: 'http://localhost:4502',
    AEM_SERVICE_USER: 'mcp-technical',
    AEM_SERVICE_PASSWORD: 'secret',
    HTTP_ENABLED: 'false',
    ...overrides
  };
}

describe('loadConfig', () => {
  it('requires AEM credentials', () => {
    expect(() => loadConfig({ NODE_ENV: 'development' })).toThrow(
      expect.objectContaining({ code: AEM_ERROR_CODES.INVALID_PARAMETERS })
    );
  });

  it('rejects admin/admin in production', () => {
    expect(() =>
      loadConfig(
        baseEnv({
          NODE_ENV: 'production',
          AEM_SERVICE_USER: 'admin',
          AEM_SERVICE_PASSWORD: 'admin',
          HTTP_ENABLED: 'false'
        })
      )
    ).toThrow(expect.objectContaining({ code: AEM_ERROR_CODES.AUTHENTICATION_FAILED }));
  });

  it('requires HTTP credentials in development', () => {
    expect(() =>
      loadConfig(
        baseEnv({
          NODE_ENV: 'development',
          HTTP_ENABLED: 'true'
        })
      )
    ).toThrow(expect.objectContaining({ code: AEM_ERROR_CODES.AUTHENTICATION_FAILED }));
  });

  it('requires HTTP credentials in production', () => {
    expect(() =>
      loadConfig(
        baseEnv({
          NODE_ENV: 'production',
          HTTP_ENABLED: 'true'
        })
      )
    ).toThrow(expect.objectContaining({ code: AEM_ERROR_CODES.AUTHENTICATION_FAILED }));
  });

  it('loads a valid local configuration', () => {
    const config = loadConfig(baseEnv({ MCP_API_KEY: 'k', HTTP_ENABLED: 'true' }));
    expect(config.aem.username).toBe('mcp-technical');
    expect(config.aem.defaultPageResourceType).toContain('core/wcm/components/page');
  });

  it('loads stdio configuration without HTTP credentials', () => {
    const config = loadConfig(baseEnv());
    expect(config.http.enabled).toBe(false);
    expect(config.aem.username).toBe('mcp-technical');
  });

  it('defaults HTTP off when HTTP_ENABLED is unset', () => {
    const config = loadConfig(
      baseEnv({
        HTTP_ENABLED: undefined
      })
    );
    expect(config.http.enabled).toBe(false);
  });

  it('rejects AEM_HOST values that embed credentials or use a non-http scheme', () => {
    expect(() => loadConfig(baseEnv({ AEM_HOST: 'http://admin:secret@localhost:4502' }))).toThrow(
      expect.objectContaining({ code: AEM_ERROR_CODES.INVALID_PARAMETERS })
    );
    expect(() => loadConfig(baseEnv({ AEM_HOST: 'ftp://localhost:4502' }))).toThrow(
      expect.objectContaining({ code: AEM_ERROR_CODES.INVALID_PARAMETERS })
    );
  });

  it('defaults mutation flags off in production', () => {
    const config = loadConfig(baseEnv({ NODE_ENV: 'production' }));
    expect(config.aem.allowWrites).toBe(false);
    expect(config.aem.allowReplication).toBe(false);
    expect(config.aem.allowDestructive).toBe(false);
  });

  it('enables production mutations only when flags are explicit', () => {
    const config = loadConfig(
      baseEnv({
        NODE_ENV: 'production',
        AEM_ALLOW_WRITES: 'true',
        AEM_ALLOW_REPLICATION: 'true',
        AEM_ALLOW_DESTRUCTIVE: 'true'
      })
    );
    expect(config.aem.allowWrites).toBe(true);
    expect(config.aem.allowReplication).toBe(true);
    expect(config.aem.allowDestructive).toBe(true);
  });
});
