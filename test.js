import { createHash, randomBytes } from "node:crypto";
import hooks from "./plugins/mindq/hooks/route.cjs";
assert.equal(hooks.classify("review this PR"), "local_review");
assert.equal(hooks.classify("hand off to another agent"), "handoff");
assert.equal(hooks.classify("private: queue this"), "private");
assert(
  !JSON.stringify(
    hooks.route({
      hook_event_name: "UserPromptSubmit",
      prompt: "tomorrow NEVER_ECHO",
    }),
  ).includes("NEVER_ECHO"),
);
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
const url = "http://127.0.0.1:4287";
const child = spawn(process.execPath, ["server.js"], {
  env: { ...process.env, DB: ":memory:", PORT: "4287" },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  await Promise.race([
    once(child.stdout, "data"),
    once(child, "exit").then(() => {
      throw Error("server stopped");
    }),
  ]);
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 940 },
  });
  page.setDefaultTimeout(3500);
  page.on("pageerror", console.error);
  await page.goto(url);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await page.locator(".row").first().waitFor();
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 940 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.screenshot({ path: "/tmp/mindq-" + width + ".png" });
  }
  await page.locator(".account").click();
  await click("Create account");
  await page.locator("[name=email]").fill("test@example.org");
  await page.locator("[name=password]").fill("test-password");
  await click("Create account");
  await click("New task");
  await page.locator("[name=title]").fill("From browser");
  await click("Add task");
  await page.getByText("From browser").click();
  await click("Complete");
  await page.locator(".row .s3").waitFor();
  console.log("browser signup, create and complete passed");
  const post = async (path, data, session = page.request) => {
    const res = await session.post(url + "/api/" + path, { data });
    assert.equal(res.status(), 200, await res.text());
    return res.json();
  };
  const other = await browser.newContext();
  await post(
    "auth",
    { register: true, email: "another@example.org", password: "test-password" },
    other.request,
  );
  async function agent(name, session, space = "Personal") {
    const { token } = await post(
      "connect",
      { provider: "Claude", device: "Unknown", name, space },
      session,
    );
    const c = new Client({ name, version: "1" });
    await c.connect(
      new StreamableHTTPClientTransport(new URL(url + "/mcp"), {
        requestInit: { headers: { Authorization: "Bearer " + token } },
      }),
    );
    return async (name, args = {}, bad = false) => {
      const r = await c.callTool({ name, arguments: args });
      if (bad) return assert(r.isError);
      assert(!r.isError, r.content[0].text);
      return JSON.parse(r.content[0].text);
    };
  }
  const a = await agent("A"),
    b = await agent("B"),
    c = await agent("C", other.request);

  assert.equal((await a("connection_info")).mode, "Manual");
  assert.equal(
    (await a("check_capture", { intent: "handoff" })).decision,
    "skip",
  );
  assert.equal(
    (await a("check_capture", { intent: "explicit" })).decision,
    "queue",
  );
  await click("New space");
  await page.locator("[name=name]").fill("Work");
  await click("Create space");
  await page.getByText("Your queue is clear").waitFor();
  const work = await agent("D", page.request, "Work");
  assert.equal((await work("connection_info")).space, "Work");
  await post("mode", { mode: "Automatic" });
  for (const intent of [
    "local_review",
    "private",
    "quick_question",
    "uncertain",
  ])
    assert.equal(
      (await a("check_capture", { intent })).decision,
      intent === "uncertain" ? "ask" : "skip",
    );
  const { permit } = await a("check_capture", { intent: "handoff" });
  const input = { permit, title: "Continue", context: "Next step" };
  await b("enqueue", input, true);
  const { id } = await a("enqueue", input);
  await a("enqueue", input, true);
  assert.equal((await b("list_tasks"))[0].id, id);
  assert.equal(await c("get_task", { id }), null);
  const update = (agent, version, action, bad) =>
    agent("update_task", { id, version, action, note: "progress" }, bad);
  assert.deepEqual(await work("list_tasks"), []);
  assert.equal(await work("get_task", { id }), null);
  await update(work, 0, "claim", true);
  await update(a, 0, "claim");
  await update(b, 0, "claim", true);
  await update(b, 1, "complete", true);
  await update(a, 1, "release");
  assert.match((await update(b, 2, "claim")).notes, /A · release — progress/);
  assert.equal((await update(b, 3, "complete")).status, "Completed");

  const stale = await a("check_capture", { intent: "handoff" });
  await post("mode", { mode: "Ask me" });
  await a("enqueue", { ...input, permit: stale.permit }, true);
  const asked = await a("check_capture", { intent: "explicit" });
  assert.equal(asked.decision, "ask");
  const retry = { intent: "explicit", requestId: asked.requestId };
  await a("check_capture", retry, true);
  const denied = await other.request.post(url + "/api/approve", {
    data: { id: asked.requestId, allow: true },
  });
  assert.equal(denied.status(), 400);
  await page.reload();
  await click("Allow once");
  await page.getByText("Allow once").waitFor({ state: "hidden" });
  await b("check_capture", retry, true);
  const approved = await a("check_capture", retry);
  await a("check_capture", retry, true);
  await a(
    "enqueue",
    { ...input, permit: approved.permit, context: "password=demo" },
    true,
  );
  const redirect_uri = "http://127.0.0.1:50123/callback";
  const registered = await page.request.post(url + "/register", {
    data: {
      client_name: "Test client",
      redirect_uris: [redirect_uri],
      token_endpoint_auth_method: "none",
    },
  });
  assert.equal(registered.status(), 201, await registered.text());
  const { client_id } = await registered.json();
  const code_verifier = randomBytes(32).toString("base64url");
  const params = new URLSearchParams({
    client_id,
    redirect_uri,
    code_challenge_method: "S256",
    response_type: "code",
    code_challenge: createHash("sha256")
      .update(code_verifier)
      .digest("base64url"),
    state: "abc",
    resource: url + "/mcp",
  });
  await page.route(redirect_uri + "*", (route) =>
    route.fulfill({ body: "ok" }),
  );
  await page.goto(url + "/authorize?" + params);
  await page.getByText("Authorize a client").waitFor();
  await page.locator("[name=space]").selectOption("Work");
  await page.locator("[name=name]").fill("OAuth test");
  await click("Allow access");
  await page.waitForURL(redirect_uri + "*");
  const callback = new URL(page.url()).searchParams;
  assert.equal(callback.get("state"), "abc");
  const form = {
    grant_type: "authorization_code",
    client_id,
    redirect_uri,
    code_verifier,
    code: callback.get("code"),
  };
  const exchange = (form) => page.request.post(url + "/token", { form });
  assert.equal(
    (await exchange({ ...form, code_verifier: "x".repeat(43) })).status(),
    400,
  );
  const result = await exchange(form);
  assert.equal(result.status(), 200, await result.text());
  assert.equal((await exchange(form)).status(), 400);
  const tokens = await result.json();
  const refresh = {
    grant_type: "refresh_token",
    refresh_token: tokens.refresh_token,
    client_id,
  };
  const rotated = await exchange(refresh);
  assert.equal(rotated.status(), 200, await rotated.text());
  assert.equal((await exchange(refresh)).status(), 400);
  const oauthClient = new Client({ name: "OAuth", version: "1" });
  await oauthClient.connect(
    new StreamableHTTPClientTransport(new URL(url + "/mcp"), {
      requestInit: {
        headers: {
          Authorization: "Bearer " + (await rotated.json()).access_token,
        },
      },
    }),
  );
  assert.equal(
    JSON.parse(
      (await oauthClient.callTool({ name: "connection_info", arguments: {} }))
        .content[0].text,
    ).space,
    "Work",
  );
  console.log(
    "Native classification, spaces, browser approval, OAuth PKCE and token rotation passed",
  );
  await post("revoke", { id: 1 });
  await assert.rejects(a("list_tasks"), /401|Invalid agent key/);
  console.log(
    "MCP isolation, consent policy, key revocation, duplicate claim and handoff passed",
  );
} finally {
  child.kill();
  await browser?.close();
}
