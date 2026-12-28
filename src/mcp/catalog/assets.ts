import { z } from 'zod';
import type { AemConnector } from '../../aem/connector.js';
import { destructiveTool, pathField, readTool, writeTool } from './tools.js';
import type { CatalogTool } from './types.js';

/** DAM tools are restricted to the configured assets root. */
export function assetTools(aem: AemConnector): CatalogTool[] {
  return [
    writeTool(
      'uploadAsset',
      'Upload DAM asset',
      'Multipart upload to {parent}.createasset.html. fileContent must be base64.',
      {
        parentPath: pathField,
        fileName: z.string().min(1),
        fileContent: z.string().min(1),
        mimeType: z.string().optional(),
        metadata: z.record(z.string(), z.string()).optional()
      },
      args =>
        aem.assets.uploadAsset(
          args as {
            parentPath: string;
            fileName: string;
            fileContent: string;
            mimeType?: string;
            metadata?: Record<string, string>;
          }
        )
    ),
    writeTool(
      'updateAsset',
      'Update asset metadata',
      'Update jcr:content/metadata on an existing asset. Binary replace is not supported.',
      {
        assetPath: pathField,
        metadata: z.record(z.string(), z.string())
      },
      args =>
        aem.assets.updateAsset(args as { assetPath: string; metadata?: Record<string, string> })
    ),
    destructiveTool(
      'deleteAsset',
      'Delete asset',
      'Delete a DAM asset via Sling POST. Requires confirmPath.',
      { assetPath: pathField },
      args => aem.assets.deleteAsset(args as { assetPath: string })
    ),
    readTool(
      'getAssetMetadata',
      'Get asset metadata',
      'Read jcr:content/metadata for a DAM asset under the assets root.',
      { assetPath: pathField },
      args => aem.assets.getAssetMetadata(String(args.assetPath))
    )
  ];
}
