import { describe, expect, it } from '@jest/globals';
import { AemHttpClient } from '../aem/client.js';
import { AEM_ERROR_CODES } from '../errors.js';
import { assertAemRequestPath } from '../security/paths.js';
import { FakeAuthor, makeConfig, makeConnector, silentLogger } from './helpers.js';

const SSRF_PAYLOADS = [
  '//127.0.0.1:7777/aem-ssrf-test',
  'http://127.0.0.1:7777/test',
  'https://evil.example/x'
];

describe('SSRF request-path boundary (issue #3)', () => {
  it.each(SSRF_PAYLOADS)('rejects %s as an AEM request path', payload => {
    expect(() => assertAemRequestPath(payload)).toThrow(
      expect.objectContaining({ code: AEM_ERROR_CODES.INVALID_PATH })
    );
  });

  it.each(SSRF_PAYLOADS)('getAssetMetadata rejects %s before any Author call', async payload => {
    const { connector, author } = makeConnector();
    await expect(connector.assets.getAssetMetadata(payload)).rejects.toMatchObject({
      code: AEM_ERROR_CODES.INVALID_PATH
    });
    expect(author.calls).toHaveLength(0);
  });

  it.each(SSRF_PAYLOADS)('AemHttpClient.get rejects %s', async payload => {
    const author = new FakeAuthor();
    const client = new AemHttpClient(makeConfig(), silentLogger(), author.asAxios());
    await expect(client.get(payload)).rejects.toMatchObject({
      code: AEM_ERROR_CODES.INVALID_PATH
    });
    expect(author.calls).toHaveLength(0);
  });

  it('allows Author-relative JSON selectors', () => {
    expect(assertAemRequestPath('/content/mysite/en.2.json')).toBe('/content/mysite/en.2.json');
    expect(assertAemRequestPath('/content.2.json')).toBe('/content.2.json');
    expect(assertAemRequestPath('/libs/granite/csrf/token.json')).toBe(
      '/libs/granite/csrf/token.json'
    );
    expect(assertAemRequestPath('/bin/querybuilder.json')).toBe('/bin/querybuilder.json');
  });

  it('rejects DAM metadata reads outside the assets root', async () => {
    const { connector } = makeConnector();
    await expect(connector.assets.getAssetMetadata('/content/mysite/en')).rejects.toMatchObject({
      code: AEM_ERROR_CODES.INVALID_PATH
    });
  });

  it('maps Author redirects as errors and does not follow them', async () => {
    const client = new AemHttpClient(makeConfig(), silentLogger(), {
      get: async () => {
        throw Object.assign(new Error('redirect'), {
          isAxiosError: true,
          response: { status: 302, headers: { location: 'http://127.0.0.1:7777/' } },
          config: {}
        });
      }
    } as never);
    await expect(client.get('/content/mysite/en.json')).rejects.toMatchObject({
      code: AEM_ERROR_CODES.SYSTEM_ERROR,
      statusCode: 502
    });
  });
});
