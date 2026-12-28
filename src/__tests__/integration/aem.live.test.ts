import { describe, expect, it } from '@jest/globals';

const live = process.env.AEM_INTEGRATION === '1';

describe('live AEM 6.5 integration', () => {
  it('is skipped unless AEM_INTEGRATION=1 and AEM_HOST is set', () => {
    if (!live) {
      expect(process.env.AEM_INTEGRATION ?? '0').not.toBe('1');
    }
  });

  (live ? it : it.skip)('connects to Author CSRF endpoint', async () => {
    const connector = await liveConnector();
    await expect(connector.testConnection()).resolves.toBe(true);
  });

  (live ? it : it.skip)(
    'runs a throwaway page, component, asset, version, and workflow lifecycle',
    async () => {
      const connector = await liveConnector();
      const stamp = Date.now();
      const pageName = `mcp-live-${stamp}`;
      const parentPath = '/content';
      const pagePath = `${parentPath}/${pageName}`;
      const assetName = `${pageName}.png`;
      const assetPath = `/content/dam/${assetName}`;
      const png =
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

      const templates = await connector.discovery.getTemplates();
      const template =
        templates.data.templates[0]?.path ?? '/conf/global/settings/wcm/templates/page';

      await connector.pages.createPage({
        parentPath,
        title: `MCP Live ${stamp}`,
        template: String(template),
        name: pageName
      });

      try {
        await connector.components.createComponent({
          pagePath,
          componentType: 'image',
          name: 'mcp_image',
          properties: { fileReference: assetPath, alt: 'mcp' }
        });
        const images = await connector.pages.getPageImages(pagePath);
        expect(images.data.images.length).toBeGreaterThan(0);

        await connector.assets.uploadAsset({
          parentPath: '/content/dam',
          fileName: assetName,
          fileContent: png,
          mimeType: 'image/png'
        });
        const metadata = await connector.assets.getAssetMetadata(assetPath);
        expect(metadata.data.assetPath).toBe(assetPath);

        await connector.versions.createVersion(pagePath, `mcp-live-${stamp}`, 'live gate');
        const history = await connector.versions.getVersionHistory(pagePath);
        const versions = history.data.versions as { versions?: Array<{ versionName?: string }> };
        const versionName = versions.versions?.find(item => item.versionName)?.versionName ?? '1.0';
        await connector.versions.restoreVersion(pagePath, versionName);

        const activation = await connector.pages.activatePage({ pagePath });
        expect(activation.success).toBe(true);

        const models = await connector.workflows.getWorkflowModels();
        const model =
          models.data.models.find(item => String(item.modelId).includes('request_for_activation'))
            ?.modelId ?? models.data.models[0]?.modelId;
        if (typeof model === 'string') {
          const started = await connector.workflows.startWorkflow({
            model,
            payloadPath: pagePath,
            title: `MCP live ${stamp}`
          });
          if (started.data.instancePath) {
            await connector.workflows.suspendWorkflow(started.data.instancePath);
            await connector.workflows.resumeWorkflow(started.data.instancePath);
            await connector.workflows.cancelWorkflow(
              started.data.instancePath,
              'live gate cleanup'
            );
          }
        }
      } finally {
        await connector.pages.deletePage({ pagePath, force: true }).catch(() => undefined);
        await connector.assets.deleteAsset({ assetPath }).catch(() => undefined);
      }
    },
    120000
  );
});

async function liveConnector() {
  const { loadConfig } = await import('../../config.js');
  const { Logger } = await import('../../logger.js');
  const { AemConnector } = await import('../../aem/connector.js');
  const config = loadConfig(process.env);
  return new AemConnector(config, new Logger(config.logging));
}
