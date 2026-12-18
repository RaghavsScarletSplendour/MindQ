import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { once } from "node:events";
import assert from "node:assert/strict";
const url = "http://127.0.0.1:4421";
const env = {
  ...process.env,
  CODEX_HOME: mkdtempSync(tmpdir() + "/mindq-test-"),
};
writeFileSync(
  env.CODEX_HOME + "/config.toml",
  'mcp_oauth_credentials_store = "file"\n[mcp_servers.mindq]\nurl = "http://127.0.0.1:4421/mcp"\n',
);
const server = spawn(process.execPath, ["server.js"], {
  env: { ...env, DB: ":memory:", PORT: "4421" },
});
let client;
try {
  await once(server.stdout, "data");
  client = spawn("codex", ["mcp", "login", "mindq", "--no-browser"], {
    env,
    timeout: 12000,
  });
  const exit = once(client, "exit");
  let output = "";
  async function respond(chunk) {
    output += chunk;
    const link = output.match(/http:\/\/127\.0\.0\.1:4421\/authorize\?[^\s]+/);
    if (!link || output.includes("SUBMITTED")) return;
    output += "SUBMITTED";
    const response = await fetch(link[0], { redirect: "manual" });
    const request = response.headers.get("location")?.split("#connect=")[1];
    assert(request, "authorization endpoint rejected client");
    const post = (path, body, cookie = "") =>
      fetch(url + "/api/" + path, {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify(body),
      });
    const auth = await post("auth", {
      email: "local@example.org",
      password: "local-only-demo",
      register: true,
    });
    const r = await post(
      "oauth",
      {
        request,
        action: "allow",
        space: "Personal",
        name: "test",
        device: "Unknown",
      },
      auth.headers.get("set-cookie").split(";")[0],
    );
    const { redirect } = await r.json();
    assert(redirect);
    client.stdin.write(redirect + "\n");
  }
  client.stdout.on("data", respond);
  client.stderr.on("data", respond);
  const [status] = await exit;
  console.log(output.replace(/http\S+/g, "[URL]"));
  assert.equal(status, 0);
} finally {
  server.kill();
  client?.kill();
}
