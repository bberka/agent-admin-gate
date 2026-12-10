// Opens the real approval dialog with sample data. Nothing is elevated:
// the wrapper runs in -DryRun mode and executes the payload as a normal user.
//   npm run preview                               random sample (backdrop + 30s auto-cancel)
//   npm run preview -- dark                       force theme (light|dark)
//   npm run preview -- dark 2                     pick sample by index
//   npm run preview -- --no-backdrop              disable full-screen backdrop
//   npm run preview -- --auto-cancel-seconds 60   configure auto-cancel countdown (0 disables)
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveWindowsDialogOptions } from "../dist/config.js";
import { buildWrapperScript } from "../dist/windows/powershellScripts.js";

const samples = [
  {
    command: "Get-Service spooler | Restart-Service -Force\nGet-Service spooler",
    reason: "Print jobs are stuck; restarting the spooler service clears the queue.",
    agent: "Claude Code", model: "claude-opus-5-5", thread: "Fix stuck printer queue", cwd: process.cwd(),
  },
  {
    command: String.raw`Add-MpPreference -ExclusionPath 'C:\Users\berg\Projects\build'`,
    reason: "Defender is scanning the build folder and slowing the compile 5x.",
    agent: "Codex", model: "gpt-5.5-codex", thread: "Speed up slow builds", cwd: String.raw`C:\Users\berg\Projects\build`,
  },
  {
    command: "New-NetFirewallRule -DisplayName 'Dev Server' -Direction Inbound -LocalPort 5173 -Protocol TCP -Action Allow\n" +
      Array.from({ length: 8 }, (_, i) => `Write-Output 'step ${i + 1} done'`).join("\n"),
    reason: "Phone on the LAN cannot reach the dev server on port 5173; the firewall is blocking it.",
    agent: "T3 Code (claude)", model: "claude-sonnet-5-5", thread: "Agent-Triggered UAC Elevation", cwd: String.raw`C:\Users\berg\Projects\t3code`,
  },
  { command: "Get-Date", reason: "", agent: "", model: "", thread: "", cwd: "C:\\" },
];

const cliArgs = process.argv.slice(2);
const dialogOptions = resolveWindowsDialogOptions(process.env, cliArgs);
const positional = [];
for (let i = 0; i < cliArgs.length; i++) {
  const arg = cliArgs[i];
  if (arg === "--auto-cancel-seconds") {
    i++;
    continue;
  }
  if (arg.startsWith("--")) continue;
  positional.push(arg);
}

const theme = ["light", "dark"].includes(positional[0]) ? positional[0] : "auto";
const idxArg = Number(positional[1]);
const sample = samples[Number.isInteger(idxArg) && samples[idxArg] ? idxArg : Math.floor(Math.random() * samples.length)];

const dir = mkdtempSync(join(tmpdir(), "agent-admin-gate-preview-"));
const [wrapper, payload, output, meta] = ["wrapper.ps1", "payload.ps1", "output.log", "meta.json"].map((f) => join(dir, f));
writeFileSync(wrapper, buildWrapperScript(), "utf8");
writeFileSync(payload, sample.command, "utf8");
const { command, ...ctx } = sample;
writeFileSync(meta, JSON.stringify(ctx), "utf8");

const psArgs = [
  "-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden",
  "-File", wrapper,
  "-PayloadFile", payload, "-OutputFile", output, "-MetaFile", meta,
  "-Theme", theme, "-DryRun",
  ...(dialogOptions.backdrop ? ["-Backdrop"] : []),
  "-AutoCancelSeconds", String(dialogOptions.autoCancelSeconds),
];

try {
  execFileSync("powershell", psArgs, { stdio: "inherit", windowsHide: true });
  console.log("\nResult:\n" + (existsSync(output) ? readFileSync(output, "utf8") : "(no output)"));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
