import { describe, expect, it } from "vitest";
import {
  buildWrapperInvocation,
  buildWrapperScript,
} from "../src/windows/powershellScripts.js";

describe("powershellScripts", () => {
  it("buildWrapperScript includes param block and LiteralPath usage", () => {
    const script = buildWrapperScript();

    expect(script).toContain("param(");
    expect(script).toContain("[string]$PayloadFile");
    expect(script).toContain("[string]$OutputFile");
    expect(script).toContain("Get-Content -LiteralPath $PayloadFile");
    expect(script).toContain("Set-Content -LiteralPath $OutputFile");
  });

  it("buildWrapperScript includes WPF approval, backdrop, always-on-top, countdown, and windowless RunAs elevation", () => {
    const script = buildWrapperScript();

    expect(script).toContain("Add-Type -AssemblyName PresentationFramework");
    expect(script).toContain("Windows.Markup.XamlReader");
    expect(script).toContain("User Account Control");
    expect(script).toContain("Agent");
    expect(script).toContain("Running in");
    expect(script).toContain("Reason");
    expect(script).toContain("[switch]$Backdrop");
    expect(script).toContain("[int]$AutoCancelSeconds = 30");
    expect(script).toContain("Screen]::AllScreens");
    expect(script).toContain("SetWindowPos");
    expect(script).toContain("DeleteMenu");
    expect(script).toContain("PrimaryScreenWidth");
    expect(script).toContain("Add_LocationChanged");
    expect(script).toContain("Auto-cancel in ");
    expect(script).toContain("Execution auto-canceled: no response within ");
    expect(script).toContain("-Verb RunAs -WindowStyle Hidden -Wait");
    expect(script).toContain("Execution denied by user.");
  });

  it("buildWrapperScript dot-sources payload in runner", () => {
    const script = buildWrapperScript();

    expect(script).toContain(". $PayloadFile");
    expect(script).toContain("Out-File -LiteralPath $OutputFile");
  });

  it("buildWrapperInvocation passes windowless flags, backdrop, and auto-cancel defaults", () => {
    const invocation = buildWrapperInvocation(
      "C:\\temp\\wrapper.ps1",
      "C:\\temp\\payload.ps1",
      "C:\\temp\\output.log",
      "C:\\temp\\meta.json"
    );

    expect(invocation).toContain("-WindowStyle Hidden");
    expect(invocation).toContain('-File "C:\\temp\\wrapper.ps1"');
    expect(invocation).toContain('-PayloadFile "C:\\temp\\payload.ps1"');
    expect(invocation).toContain('-OutputFile "C:\\temp\\output.log"');
    expect(invocation).toContain('-MetaFile "C:\\temp\\meta.json"');
    expect(invocation).toContain("-Backdrop");
    expect(invocation).toContain("-AutoCancelSeconds 30");
  });

  it("buildWrapperInvocation respects custom backdrop and auto-cancel options", () => {
    const invocation = buildWrapperInvocation(
      "C:\\temp\\wrapper.ps1",
      "C:\\temp\\payload.ps1",
      "C:\\temp\\output.log",
      "C:\\temp\\meta.json",
      { backdrop: false, autoCancelSeconds: 60 }
    );

    expect(invocation).not.toContain("-Backdrop");
    expect(invocation).toContain("-AutoCancelSeconds 60");
  });
});
