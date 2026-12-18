import { spawn } from "node:child_process";
import { once } from "node:events";
import { request } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import assert from "node:assert/strict";
const origin = "https://mindq.example",
  invite = randomBytes(32).toString("hex");
const port = 4294;
const child = spawn(process.execPath, ["server.js"], {
  env: {
    ...process.env,
    DB: ":memory:",
    PORT: String(port),
    PUBLIC_ORIGIN: origin,
    MINDQ_INVITE: invite,
  },
  stdio: ["ignore", "pipe", "inherit"],
});
function call(path, data, extra = {}, form = false) {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: "127.0.0.1",
        port,
        path,
        method: data ? "POST" : "GET",
        headers: {
          host: "mindq.example",
          "content-type": form
            ? "application/x-www-form-urlencoded"
            : "application/json",
          ...extra,
        },
      },
      (res) => {
        let text = "";
        res.on("data", (chunk) => (text += chunk));
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: res.headers["content-type"]?.includes("application/json")
              ? JSON.parse(text)
              : text,
          }),
        );
      },
    );
    req.on("error", reject);
    req.end(
      data
        ? form
          ? new URLSearchParams(data).toString()
          : JSON.stringify(data)
        : undefined,
    );
  });
}
try {
  await Promise.race([
    once(child.stdout, "data"),
    once(child, "exit").then(() => {
      throw Error("Startup failed");
    }),
  ]);
  assert.equal((await call("/api/state")).body.user.id, 0);
  assert.equal(
    (await call("/api/state", null, { host: "wrong.example" })).status,
    403,
  );
  const user = {
    email: "test@example.org",
    password: randomBytes(20).toString("hex"),
    register: true,
  };
  assert.equal((await call("/api/auth", user)).status, 403);
  assert.equal(
    (
      await call(
        "/api/auth",
        { ...user, invite },
        { origin: "https://other.example" },
      )
    ).status,
    403,
  );
  const login = await call("/api/auth", { ...user, invite });
  const cookie = login.headers["set-cookie"][0];
  assert.match(cookie, /HttpOnly; Secure; SameSite=Strict/);
  const browser = { cookie: cookie.split(";")[0], origin };
  const metadata = await call("/.well-known/oauth-protected-resource/mcp");
  assert.equal(metadata.body.resource, origin + "/mcp");
  assert.equal(
    (await call("/.well-known/oauth-authorization-server")).body.issuer,
    origin + "/",
  );
  assert.equal((await call("/mcp", {})).status, 401);
  const register = (uri, method) =>
    call("/register", {
      client_name: "Demo",
      redirect_uris: [uri],
      token_endpoint_auth_method: method,
    });
  assert.equal(
    (
      await register(
        "https://chatgpt.com.attacker.example/connector/oauth/foo",
        "none",
      )
    ).status,
    400,
  );
  for (const [name, redirect_uri, method] of [
    ["Claude", "https://claude.ai/api/mcp/auth_callback", "client_secret_post"],
    ["ChatGPT", "https://chatgpt.com/connector/oauth/test-123", "none"],
  ]) {
    const reg = await register(redirect_uri, method);
    assert.equal(reg.status, 201, JSON.stringify(reg.body.error));
    const { client_id, client_secret } = reg.body;
    const code_verifier = randomBytes(32).toString("base64url");
    const query = new URLSearchParams({
      client_id,
      redirect_uri,
      code_challenge_method: "S256",
      response_type: "code",
      scope: "queue offline_access",
      code_challenge: createHash("sha256")
        .update(code_verifier)
        .digest("base64url"),
      state: "state",
      resource: origin + "/mcp",
    });
    const auth = await call("/authorize?" + query);
    assert.equal(auth.status, 302);
    const id = auth.headers.location.split("#connect=")[1];
    const consent = await call(
      "/api/oauth",
      {
        action: "allow",
        request: id,
        name,
        space: "Personal",
        device: "Unknown",
      },
      browser,
    );
    const redirect = new URL(consent.body.redirect);
    assert.equal(redirect.origin + redirect.pathname, redirect_uri);
    assert.equal(redirect.searchParams.get("state"), "state");
    const token = await call(
      "/token",
      {
        client_id,
        ...(client_secret ? { client_secret } : {}),
        redirect_uri,
        grant_type: "authorization_code",
        code: redirect.searchParams.get("code"),
        code_verifier,
        resource: origin + "/mcp",
      },
      {},
      true,
    );
    assert.equal(token.status, 200);
    const result = await call(
      "/mcp",
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "connection_info", arguments: {} },
      },
      {
        authorization: "Bearer " + token.body.access_token,
        accept: "application/json, text/event-stream",
      },
    );
    assert.equal(JSON.parse(result.body.result.content[0].text).name, name);
  }
  console.log(
    "Hosted registration, origin, cookie, discovery, callback restrictions and simulated Claude and ChatGPT OAuth + MCP passed",
  );
} finally {
  child.kill();
}
