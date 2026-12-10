import { describe, expect, it } from "vitest";
import {
  DEFAULT_AUTO_CANCEL_SECONDS,
  DEFAULT_BACKDROP,
  resolveWindowsDialogOptions,
} from "../src/config.js";

describe("resolveWindowsDialogOptions", () => {
  it("uses defaults when env and argv are empty", () => {
    expect(resolveWindowsDialogOptions({}, [])).toEqual({
      backdrop: DEFAULT_BACKDROP,
      autoCancelSeconds: DEFAULT_AUTO_CANCEL_SECONDS,
    });
  });

  it("reads options from environment variables", () => {
    expect(
      resolveWindowsDialogOptions(
        {
          AGENT_ADMIN_GATE_BACKDROP: "0",
          AGENT_ADMIN_GATE_AUTO_CANCEL_SECONDS: "60",
        },
        []
      )
    ).toEqual({
      backdrop: false,
      autoCancelSeconds: 60,
    });
  });

  it("lets CLI flags override environment variables", () => {
    expect(
      resolveWindowsDialogOptions(
        {
          AGENT_ADMIN_GATE_BACKDROP: "0",
          AGENT_ADMIN_GATE_AUTO_CANCEL_SECONDS: "60",
        },
        ["--backdrop", "--auto-cancel-seconds", "45"]
      )
    ).toEqual({
      backdrop: true,
      autoCancelSeconds: 45,
    });

    expect(
      resolveWindowsDialogOptions(
        {},
        ["--no-backdrop", "--no-auto-cancel"]
      )
    ).toEqual({
      backdrop: false,
      autoCancelSeconds: 0,
    });

    expect(
      resolveWindowsDialogOptions({}, ["--auto-cancel-seconds=90"])
    ).toEqual({
      backdrop: true,
      autoCancelSeconds: 90,
    });
  });

  it("ignores invalid values and falls back safely", () => {
    expect(
      resolveWindowsDialogOptions(
        {
          AGENT_ADMIN_GATE_BACKDROP: "maybe",
          AGENT_ADMIN_GATE_AUTO_CANCEL_SECONDS: "-5",
        },
        []
      )
    ).toEqual({
      backdrop: DEFAULT_BACKDROP,
      autoCancelSeconds: DEFAULT_AUTO_CANCEL_SECONDS,
    });
  });
});
