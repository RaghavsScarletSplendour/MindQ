# Private hosted test

## Vercel pilot

Use Vercel Hobby only for eligible personal, noncommercial tests. Check the [Hobby terms](https://vercel.com/legal/terms) and [Blob limits](https://vercel.com/docs/vercel-blob/usage-and-pricing) before deployment. The pilot keeps one encrypted SQLite snapshot in private Blob storage. Each stateful request loads it into a temporary directory and a mutation conditionally replaces it using the prior ETag. Conflicting requests retry against the latest state. This trades efficiency for a small deployment footprint. The snapshot has an 8 MiB limit. Storage, operations, bandwidth or compute limits can interrupt access. Avoid leaving the queue open unnecessarily. Use a managed transactional database for larger workloads.

1. Create a dedicated Vercel project with the Other preset, Node 24, and a private Blob store connected to production only. The integration supplies BLOB_READ_WRITE_TOKEN. Use a new store, never a local database upload.
2. Set MINDQ_STORAGE to blob and PUBLIC_ORIGIN to the exact HTTPS origin with no trailing slash. Set separate sensitive values for MINDQ_INVITE and MINDQ_DATA_KEY. Generate each with 32 random bytes encoded as 64 lowercase hex characters. Back up the encryption key securely before provisioning your own deployment. Losing or replacing it makes the old snapshot unreadable. Rotate the invitation independently.
3. Run npm ci and npm test. Deploy with the Vercel CLI from a clean checkout using vercel.json. Exclude all credentials, databases and local notes. Verify /healthz on the production deployment before assigning the domain.
4. Attach only the intended hostname. When www already points at Vercel on the same account, move that domain between projects in Vercel. Leave the apex, nameservers and mail records alone. Test the endpoints and connections described below. The canonical origin for the MindQ pilot is https://www.mindcueapp.com and the MCP URL is https://www.mindcueapp.com/mcp.

## Alternative single-machine deployment

The Fly configuration is a template. Provisioning may incur charges. Do not set MINDQ_STORAGE for this option.

## Before provisioning

- Confirm control of the intended domain with the registrar and authoritative nameservers. Replace the example application name, region and PUBLIC_ORIGIN in fly.toml for your installation. Use an HTTPS origin without a trailing slash. Do not use someone else's domain. Use a dedicated hostname and one trusted TLS reverse proxy. Keep the container port private.
- Use a single machine and one persistent volume mounted at /data. The SQLite database is created empty. Do not upload a developer database. Protect backups and test restoration separately. Pending consents and authorization codes have short expiration times and are stored in the database.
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
