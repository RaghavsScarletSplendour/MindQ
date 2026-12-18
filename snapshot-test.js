import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { BlobPreconditionFailedError } from "@vercel/blob";
const origin = "https://mindq.example",
  invite = randomBytes(32).toString("hex");
Object.assign(process.env, {
  MINDQ_STORAGE: "blob",
  PUBLIC_ORIGIN: origin,
  MINDQ_INVITE: invite,
  MINDQ_DATA_KEY: randomBytes(32).toString("hex"),
});
const { dispatch } = await import("./snapshots.js");
let value,
  version = 0,
  conflicts = 0;
const storage = {
  async read() {
    return value;
  },
  async write(bytes, etag) {
    if (value?.etag !== etag) {
      conflicts++;
      throw new BlobPreconditionFailedError();
    }
    value = { etag: String(++version), bytes };
  },
};
const headers = {
  host: "mindq.example",
  origin,
  "content-type": "application/json",
  accept: "application/json, text/event-stream",
};
const call = (url, data, extra = {}) =>
  dispatch(
    {
      url,
      method: data ? "POST" : "GET",
      headers: { ...headers, ...extra },
      payload: data ? JSON.stringify(data) : undefined,
    },
    storage,
  );
const login = await call("/api/auth", {
  register: true,
  email: "queue@example.org",
  password: "test-password",
  invite,
});
assert.equal(login.statusCode, 200, login.payload);
assert(!value.bytes.includes("queue@example.org"));
const cookie = String(login.headers["set-cookie"]).split(";")[0];
const connect = async (name) => {
  const r = await call(
    "/api/connect",
    { name, device: "Phone", provider: "Other" },
    { cookie },
  );
  assert.equal(r.statusCode, 200, r.payload);
  return { authorization: "Bearer " + r.json().token };
};
const a = await connect("A"),
  b = await connect("B");
await call(
  "/api/add",
  { title: "Handoff", device: "Unknown", context: "Test" },
  { cookie },
);
const state = await call("/api/state", null, { cookie });
const id = state.json().tasks[0].id;
const claim = async (auth) =>
  (
    await call(
      "/mcp",
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "update_task",
          arguments: { action: "claim", version: 0, id },
        },
      },
      auth,
    )
  ).json().result;
const results = await Promise.all([claim(a), claim(b)]);
assert.equal(results.filter((x) => x.isError).length, 1);
assert(conflicts > 0);
assert.equal(
  (await call("/api/state", null, { cookie })).json().tasks[0].status,
  "In progress",
);
console.log("Encrypted snapshot restore and conflicting claims passed");
const registered = await call("/register", {
  client_name: "Demo",
  redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
  token_endpoint_auth_method: "none",
});
assert.equal(registered.statusCode, 201);
const auth = await call(
  "/authorize?" +
    new URLSearchParams({
      client_id: registered.json().client_id,
      redirect_uri: "https://claude.ai/api/mcp/auth_callback",
      response_type: "code",
      code_challenge_method: "S256",
      code_challenge: randomBytes(32).toString("base64url"),
      state: "test",
      resource: origin + "/mcp",
    }),
);
assert.equal(auth.statusCode, 302, auth.payload);
const inspect = await call(
  "/api/oauth",
  { action: "inspect", request: auth.headers.location.split("#connect=")[1] },
  { cookie },
);
assert.equal(inspect.json().label, "claude.ai");
console.log("Registered client and cross-request consent passed");
