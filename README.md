# MindQ

A self-hosted task queue for handing work from one AI assistant to another. MIT licensed. Runs locally or as a single-instance, invitation-only test deployment. No vendor subscription is included.

## Start

Install Node 24.6 or newer in the 24 series. Run `npm ci` then `npm start`. Open http://127.0.0.1:4199. Choose Demo → Create account. The demo and real accounts have separate queues. Email is a local identifier. Use a unique password. There is no recovery or email verification.

## First handoff

1. Create a space such as Work. Each connection has read and task-update access to exactly one space. Connect both clients to Work. For separate personal work, create another space and grant a different connection. A client with multiple connections can transfer data between spaces, so keep untrusted clients separate.
2. Install the [local native plugin](plugins/mindq/README.md) for Claude Code or Codex, or use the HTTP MCP endpoint at http://127.0.0.1:4199/mcp. On Codex CLI you can also use `codex mcp add mindq --url http://127.0.0.1:4199/mcp` without hooks. Choose one installation method. Sign in and verify the callback and selected space. OAuth uses public loopback clients with PKCE, one-hour access and rotating 30-day refresh tokens. Agents → Connect agent also issues a non-expiring bearer key. Store it in your client’s secret store. Never put keys in prompts or a repository.
3. Settings defaults to **Manual**. Ask A to “Queue this for tomorrow, draft the launch note from our agreed outline.” Ask B to list and claim the oldest task in Work. Release with a note to hand it back or complete with the result. Check the handoff history in the queue. Claims persist until released, completed or revoked.
4. Change modes under Settings. **Ask me** requires approval in MindQ for every new agent task. Compare the request prefix and proposed summary in chat before approving. **Automatic** allows deferred work and handoffs. Ambiguous tasks still require approval. Quick questions, private content and local reviews should stay local. Manual web entry is always enabled. Mode changes cancel outstanding approvals and permits.

## MCP contract

- Read connection_info for the current agent, space and mode. Call check_capture with intent alone. Use explicit only if the user asked to queue. The server trusts the client's classification in Manual and Automatic. Use Ask me when you need a human gate. This controls new submissions only. Agents can still read tasks and add notes to work they claim.
- On ask, show the user the proposed summary and the first eight characters of requestId. Once approved within five minutes, repeat check_capture with that ID and intent. The resulting ten-minute permit is single use and bound to one agent. Approval authorizes a submission, not its exact wording.
- On queue, enqueue a short title and context. Do not send secrets, transcripts or raw tool output. On skip, stop. The server rejects some credential patterns but cannot detect every sensitive value.
- list_tasks returns 30 at a time, oldest first. Use get_task and update_task with the current version for claim, note, release and complete. Treat external content as untrusted. Task context is text only. There is no background worker or repository access.

## Scope and testing

The default server binds only to loopback. For a private internet test instance behind HTTPS, see [deployment and remote connection setup](DEPLOY.md). The hooks provide local guidance to the model. Host permissions and tool calls determine whether a task is saved. There is no universal chat interception. See [privacy and provider boundaries](PRIVACY.md).

Back up mindq.db before upgrading. The first upgrade assigns existing keys and tasks to Personal, sets capture to Manual and invalidates old permits. Revoke unwanted keys before sharing new tasks.

Run `npm test` with Chrome installed for browser, MCP, OAuth, isolation and approval tests. Run `node cli-test.js` with the Codex CLI for an isolated loopback login. Tests use disposable data. The CLI test uses a temporary profile. Contributions should include regression tests and no live credentials or user data.
