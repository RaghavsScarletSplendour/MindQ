import { mcpAuthRouter } from "@modelcontextprotocol/sdk/server/auth/router.js";
import {
  InvalidGrantError,
  InvalidClientMetadataError,
  InvalidScopeError,
} from "@modelcontextprotocol/sdk/server/auth/errors.js";
import { z } from "zod";

// Hosted connections require a provider callback. Short-lived grants must survive instance changes.
export function mountOAuth({
  app,
  origin,
  hosted,
  one,
  run,
  hash,
  key,
  check,
  spaceFor,
}) {
  const issuerUrl = new URL(origin),
    resourceServerUrl = new URL("/mcp", issuerUrl);
  const pending = "consent",
    codes = "code";
  function put(kind, data, ttl) {
    run("DELETE FROM oauth_grants WHERE expires<=?", Date.now());
    const id = key(),
      expires = Date.now() + ttl;
    run(
      "INSERT INTO oauth_grants VALUES(?,?,?,?)",
      hash(id),
      kind,
      JSON.stringify({ ...data, expires }),
      expires,
    );
    return id;
  }
  function lookup(kind, id, client) {
    const row = one(
      "SELECT data FROM oauth_grants WHERE kind=? AND id=?",
      kind,
      hash(id),
    );
    const v = row && JSON.parse(row.data);
    if (
      !v ||
      v.expires <= Date.now() ||
      (client && v.client !== client.client_id)
    )
      throw new InvalidGrantError();
    return v;
  }
  function validateResource(resource, scopes = []) {
    if (
      (resource && resource.href !== resourceServerUrl.href) ||
      scopes.some((s) => !["queue", "offline_access"].includes(s))
    )
      throw new InvalidScopeError();
  }
  function issue(client, agent) {
    const access_token = key(),
      refresh_token = key();
    run(
      "UPDATE agents SET token=?,expires=? WHERE id=?",
      hash(access_token),
      Date.now() + 3600000,
      agent,
    );
    run(
      "INSERT INTO refresh VALUES(?,?,?,?)",
      hash(refresh_token),
      client.client_id,
      agent,
      Date.now() + 30 * 86400000,
    );
    return {
      access_token,
      refresh_token,
      token_type: "Bearer",
      expires_in: 3600,
      scope: "queue",
    };
  }
  const provider = {
    clientsStore: {
      getClient(id) {
        const row = one("SELECT metadata FROM clients WHERE id=?", id);
        return row && JSON.parse(row.metadata);
      },
      registerClient(info) {
        if (
          !(hosted ? ["none", "client_secret_post"] : ["none"]).includes(
            info.token_endpoint_auth_method,
          ) ||
          !info.redirect_uris.length ||
          info.redirect_uris.some((raw) => {
            if (hosted)
              return !(
                raw === "https://claude.ai/api/mcp/auth_callback" ||
                raw ===
                  "https://chatgpt.com/connector_platform_oauth_redirect" ||
                /^https:\/\/chatgpt\.com\/connector\/oauth\/[a-zA-Z0-9_-]+$/.test(
                  raw,
                )
              );
            const u = new URL(raw);
            return (
              u.protocol !== "http:" ||
              !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) ||
              !u.port ||
              u.username ||
              u.password ||
              u.hash
            );
          })
        )
          throw new InvalidClientMetadataError(
            "Unsupported authentication method or redirect URI",
          );
        run(
          "INSERT INTO clients VALUES(?,?)",
          info.client_id,
          JSON.stringify(info),
        );
        return info;
      },
    },
    async authorize(client, p, res) {
      validateResource(p.resource, p.scopes);
      if (!client.redirect_uris.includes(p.redirectUri) || !p.codeChallenge)
        throw new InvalidGrantError();
      if (hosted && !p.state) throw new InvalidGrantError();
      const id = put(
        pending,
        {
          ...p,
          client: client.client_id,
          label: hosted
            ? new URL(p.redirectUri).hostname
            : client.client_name || "Local MCP client",
        },
        300000,
      );
      res.redirect(issuerUrl.origin + "/#connect=" + id);
    },
    async challengeForAuthorizationCode(client, code) {
      return lookup(codes, code, client).codeChallenge;
    },
    async exchangeAuthorizationCode(client, code, _, redirect, resource) {
      validateResource(resource);
      const grant = lookup(codes, code, client);
      if (grant.redirectUri !== redirect) throw new InvalidGrantError();
      run("DELETE FROM oauth_grants WHERE id=?", hash(code));
      const { u, name, space, device } = grant;
      const agent = run(
        "INSERT INTO agents(u,name,space,provider,device) VALUES(?,?,?,?,?)",
        u,
        name,
        space,
        "MCP",
        device,
      ).lastInsertRowid;
      return issue(client, agent);
    },
    async exchangeRefreshToken(client, token, scopes, resource) {
      validateResource(resource, scopes);
      const grant = one(
        "SELECT agent FROM refresh JOIN agents ON agents.id=refresh.agent WHERE refresh.token=? AND client=? AND refresh.expires>? AND agents.token IS NOT NULL",
        hash(token),
        client.client_id,
        Date.now(),
      );
      if (!grant) throw new InvalidGrantError();
      run("DELETE FROM refresh WHERE token=?", hash(token));
      return issue(client, grant.agent);
    },
  };
  app.use(
    mcpAuthRouter({
      provider,
      issuerUrl,
      resourceServerUrl,
      scopesSupported: ["queue", "offline_access"],
    }),
  );
  app.post("/api/oauth", (req, res) => {
    check(req.user?.email, "Sign in first", 401);
    const { request, action } = z
      .object({
        request: z.string().length(64),
        action: z.enum(["inspect", "allow", "deny"]),
      })
      .parse(req.body);
    const p = lookup(pending, request);
    if (action === "inspect")
      return res.json({ label: p.label, redirect: p.redirectUri });
    const target = new URL(p.redirectUri);
    if (hosted) target.searchParams.set("iss", issuerUrl.href);
    if (p.state) target.searchParams.set("state", p.state);
    if (action === "deny") target.searchParams.set("error", "access_denied");
    else {
      const u = req.user.id,
        space = spaceFor(u, req.body.space),
        name = z.string().trim().min(1).max(40).parse(req.body.name),
        device = z
          .enum(["Unknown", "Laptop", "Phone", "Desktop"])
          .parse(req.body.device);
      check(
        !/^(you|mindq)$/i.test(name) &&
          !one("SELECT id FROM agents WHERE u=? AND name=?", u, name),
        "Choose another unique name",
      );
      target.searchParams.set(
        "code",
        put(codes, { ...p, u, space, name, device }, 60000),
      );
    }
    run("DELETE FROM oauth_grants WHERE id=?", hash(request));
    res.json({ redirect: target.href });
  });
}
