# Rules to give your agents

Paste this into `CLAUDE.md`, `AGENTS.md` or your global agent instructions.

```
When a command needs Windows administrator rights, call the `run_as_admin` MCP tool
from agent-admin-gate. Never use Start-Process -Verb RunAs, gsudo or sudo directly.
Fill every field truthfully:
- reason: what the command does and why admin is needed, in plain language
- cwd: absolute path of the directory you are working in
- agent: the name of the tool you run in (e.g. "Claude Code", "Codex")
- model: your exact model id
- thread: the title or id of the current conversation
Use the smallest command that does the job. If the user denies, do not retry or work around it.
```

The agent, model and thread values are reported by the agent itself. They help you
decide, but a misbehaving agent could lie, so judge by the command and reason too.
