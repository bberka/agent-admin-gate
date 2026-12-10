export const DEFAULT_BACKDROP = true;
export const DEFAULT_AUTO_CANCEL_SECONDS = 30;

export type WindowsDialogOptions = {
  backdrop: boolean;
  autoCancelSeconds: number;
};

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return fallback;
}

function parseNonNegativeInt(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return Math.floor(parsed);
}

export function resolveWindowsDialogOptions(
  env: NodeJS.ProcessEnv = process.env,
  argv: string[] = process.argv.slice(2),
  overrides: Partial<WindowsDialogOptions> = {}
): WindowsDialogOptions {
  let backdrop = parseBoolean(env.AGENT_ADMIN_GATE_BACKDROP, DEFAULT_BACKDROP);
  let autoCancelSeconds = parseNonNegativeInt(
    env.AGENT_ADMIN_GATE_AUTO_CANCEL_SECONDS,
    DEFAULT_AUTO_CANCEL_SECONDS
  );

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--backdrop") {
      backdrop = true;
    } else if (arg === "--no-backdrop") {
      backdrop = false;
    } else if (arg === "--no-auto-cancel") {
      autoCancelSeconds = 0;
    } else if (arg === "--auto-cancel-seconds" && i + 1 < argv.length) {
      autoCancelSeconds = parseNonNegativeInt(argv[i + 1], autoCancelSeconds);
      i++;
    } else if (arg.startsWith("--auto-cancel-seconds=")) {
      autoCancelSeconds = parseNonNegativeInt(
        arg.slice("--auto-cancel-seconds=".length),
        autoCancelSeconds
      );
    }
  }

  return {
    backdrop: overrides.backdrop ?? backdrop,
    autoCancelSeconds:
      overrides.autoCancelSeconds !== undefined
        ? Math.max(0, Math.floor(overrides.autoCancelSeconds))
        : autoCancelSeconds,
  };
}
