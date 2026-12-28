import { z } from 'zod';
import type { AemConnector } from '../../aem/connector.js';
import { destructiveTool, optionalLimit, pathField, readTool, writeTool } from './tools.js';
import type { CatalogTool } from './types.js';

/** Workflow and version tools use Granite workflow HTTP and /bin/wcmcommand. */
export function workflowTools(aem: AemConnector): CatalogTool[] {
  return [
    writeTool(
      'startWorkflow',
      'Start workflow',
      'Start a workflow with model, payloadType=JCR_PATH, payload, and optional startComment.',
      {
        model: z.string().min(1),
        payloadPath: pathField,
        title: z.string().optional(),
        comment: z.string().optional()
      },
      args =>
        aem.workflows.startWorkflow(
          args as { model: string; payloadPath: string; title?: string; comment?: string }
        )
    ),
    readTool(
      'getStatus',
      'Get workflow status',
      'Read a workflow instance JSON document.',
      { workflowId: z.string().min(1) },
      args => aem.workflows.getWorkflowStatus(String(args.workflowId))
    ),
    readTool(
      'listActiveWorkflows',
      'List active workflows',
      'QueryBuilder listing of RUNNING workflows under /var/workflow/instances.',
      { limit: optionalLimit },
      args => aem.workflows.listActiveWorkflows(args.limit as number | undefined)
    ),
    writeTool(
      'cancelWorkflow',
      'Cancel workflow',
      'POST state=ABORTED to a workflow instance. Optional reason is sent as terminateComment.',
      {
        workflowId: z.string().min(1),
        reason: z.string().optional()
      },
      args =>
        aem.workflows.cancelWorkflow(String(args.workflowId), args.reason as string | undefined)
    ),
    writeTool(
      'suspendWorkflow',
      'Suspend workflow',
      'POST state=SUSPENDED to a workflow instance.',
      { workflowId: z.string().min(1) },
      args => aem.workflows.suspendWorkflow(String(args.workflowId))
    ),
    writeTool(
      'resumeWorkflow',
      'Resume workflow',
      'POST state=RUNNING to a workflow instance.',
      { workflowId: z.string().min(1) },
      args => aem.workflows.resumeWorkflow(String(args.workflowId))
    ),
    readTool(
      'getWorkflowModels',
      'Get workflow models',
      'List models from /var, /conf, and /etc workflow model roots.',
      {},
      () => aem.workflows.getWorkflowModels()
    ),
    readTool(
      'getVersionHistory',
      'Get version history',
      'Read /bin/wcm/versions.json for the given path.',
      { path: pathField },
      args => aem.versions.getVersionHistory(String(args.path))
    ),
    writeTool(
      'createVersion',
      'Create version',
      'Create a version via /bin/wcmcommand createVersion.',
      {
        path: pathField,
        label: z.string().optional(),
        comment: z.string().optional()
      },
      args =>
        aem.versions.createVersion(
          String(args.path),
          args.label as string | undefined,
          args.comment as string | undefined
        )
    ),
    destructiveTool(
      'restoreVersion',
      'Restore version',
      'Restore a version via /bin/wcmcommand restoreVersion. Requires confirmPath.',
      {
        path: pathField,
        versionName: z.string().min(1)
      },
      args => aem.versions.restoreVersion(String(args.path), String(args.versionName))
    )
  ];
}
