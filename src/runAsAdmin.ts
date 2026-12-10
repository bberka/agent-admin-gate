import {
  resolveWindowsDialogOptions,
  type WindowsDialogOptions,
} from "./config.js";
import { assertWindows } from "./platform.js";
import { executeWithApproval, type ToolResult } from "./executionFlow.js";
import {
  AUTO_CANCELED_PREFIX,
  DEFAULT_TIMEOUT_MS,
  NO_OUTPUT_MESSAGE,
  USER_DENIED_MESSAGE,
  type ApprovalContext,
  type ExecutionDeps,
} from "./types.js";
import {
  buildWrapperInvocation,
  buildWrapperScript,
} from "./windows/powershellScripts.js";

export {
  AUTO_CANCELED_PREFIX,
  DEFAULT_TIMEOUT_MS,
  NO_OUTPUT_MESSAGE,
  USER_DENIED_MESSAGE,
  type ToolResult,
  type WindowsDialogOptions,
};

export type RunAsAdminDeps = Partial<
  ExecutionDeps & {
    assertWindowsFn: () => void;
    dialogOptions: Partial<WindowsDialogOptions>;
  }
>;

export async function runAsAdmin(
  command: string,
  context: ApprovalContext,
  deps: RunAsAdminDeps = {}
): Promise<ToolResult> {
  const { assertWindowsFn, dialogOptions, ...executionDeps } = deps;
  const resolvedDialogOptions = resolveWindowsDialogOptions(
    process.env,
    [],
    dialogOptions
  );

  return executeWithApproval(
    command,
    {
      assertPlatformFn: assertWindowsFn ?? assertWindows,
      payloadExtension: "ps1",
      runnerExtension: ".runner.ps1",
      prepareExecution: ({ paths }) => ({
        auxiliaryFiles: [
          { path: paths.wrapperFile, content: buildWrapperScript() },
          { path: paths.metaFile, content: JSON.stringify(context) },
        ],
        invocation: buildWrapperInvocation(
          paths.wrapperFile,
          paths.payloadFile,
          paths.outputFile,
          paths.metaFile,
          resolvedDialogOptions
        ),
      }),
    },
    {
      ...executionDeps,
      assertPlatformFn: assertWindowsFn ?? assertWindows,
    }
  );
}
