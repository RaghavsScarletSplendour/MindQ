# Private hosted test

The checked-in Fly configuration is a template. It does not establish that the domain is owned, linked or serving MindQ. No automatic deployment runs on GitHub push. Creating machines, volumes, certificates or network resources may incur charges.

## MindQ hostname and GoDaddy cutover

The planned origin is `https://www.mindcueapp.com`. Both Claude and ChatGPT should use `https://www.mindcueapp.com/mcp` directly. Avoid redirects for MCP and OAuth discovery. The Fly app name is a placeholder until provisioned.

After the new host is healthy, request a certificate for the exact www hostname. Complete any ownership checks using the records supplied by the host. In [GoDaddy DNS](https://www.godaddy.com/en/help/edit-a-cname-record-19237), save the current www CNAME target and TTL for rollback. Edit that single CNAME to the verified hostname supplied by the new host. Do not put a URL or /mcp path in DNS. Leave the apex, nameservers and mail records untouched. If the cutover fails, restore the saved www target and TTL.

## Before provisioning

- Confirm control of the intended domain with the registrar and authoritative nameservers. Replace the example application name, region and PUBLIC_ORIGIN in fly.toml for your installation. Use an HTTPS origin without a trailing slash. Do not use someone else's domain. Use a dedicated hostname and one trusted TLS reverse proxy. Keep the container port private.
- Use a single machine and one persistent volume mounted at /data. The SQLite database is created empty. Do not upload a developer database. Protect backups and test restoration separately. Authorization requests and unused authorization codes expire on restart.
- Generate an invitation with at least 32 random bytes using a password manager. Supply MINDQ_INVITE through the host's secrets facility before starting the app. Never commit it. Only share the invitation with trusted testers. Rotate it after onboarding. It gates registration only.
- Run `npm ci`, `npm test`, `flyctl config validate --strict` and `docker build -t mindq:preview .` locally first. Chrome is required for the browser tests.

## Provisioning after cost approval

1. Create a Fly app in the chosen organization. Set the invitation secret and provision the mindq_data volume in the configured region. Deploy the Dockerfile with `flyctl deploy --ha=false`. Keep a single instance. The app checks /healthz. Autostop does not eliminate storage charges.
2. Add the exact hostname as a Fly certificate. Apply the DNS and ownership records Fly returns to the authoritative zone. Keep unrelated DNS records intact. Wait for certificate validation.
3. Verify /healthz, /privacy, /.well-known/oauth-protected-resource/mcp and /.well-known/oauth-authorization-server over HTTPS. Confirm the resource and issuer use the public hostname. Check that an unauthenticated MCP POST receives 401, and a signup without an invitation receives 403.
4. Create a new test account in MindQ and a dedicated space. Never grant access to sensitive projects for this test.

## Connecting the two clients

Use the complete URL `https://<your-host>/mcp` in both clients. Select OAuth and dynamic client registration. This hosted configuration accepts only the supported Claude and ChatGPT callback patterns. Local Codex and Claude Code plugins continue to target loopback. Availability depends on your account and workspace settings.

- [Claude custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp). Add a custom connector, enter the endpoint and authorize it in MindQ.
- [ChatGPT developer mode](https://developers.openai.com/apps-sdk/deploy/connect-chatgpt/). Create a custom app with that endpoint and OAuth. Review [callback details](https://developers.openai.com/apps-sdk/build/auth/) if registration fails.

Choose distinct connection names and grant both the same test space. Ask Claude to queue a fictional task explicitly. Ask ChatGPT to list tasks, claim it and complete it. Verify the history in MindQ. Revoke both grants when done. A tool call is required for work to enter the queue.

These steps are for a private pilot. Before a general launch, add operational monitoring, recoverable verified accounts, resource quotas, a retention policy, a backup plan and a deployment-specific privacy notice. Review each provider's current requirements.
