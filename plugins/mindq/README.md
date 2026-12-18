# MindQ local plugin

Requires Node 24 and MindQ running on 127.0.0.1 port 4199. From the repository root, run `claude --plugin-dir ./plugins/mindq` or install in Codex with `codex plugin marketplace add "$PWD"` then `codex plugin add mindq@mindq-local`. Restart your client. Review hooks before trusting them. Authenticate the bundled MCP server in the host, check the callback address and approve one space. Decline any unexpected connection. The local OAuth service accepts public clients with a loopback callback only. For incompatible clients configure the HTTP server separately using a space key.

## Privacy

The SessionStart and UserPromptSubmit hooks run offline. Prompt classification is an English heuristic and can be wrong. Only fixed instructions and a suggested intent go back to the host. The host model invokes tools subject to its permissions and can transmit a task summary to the local server. The hooks never read a transcript or send it anywhere. Enable Ask me for approval in the browser. Avoid sensitive projects. Revoke in Agents and remove the plugin through your host to disconnect.
