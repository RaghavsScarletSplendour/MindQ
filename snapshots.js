import { DatabaseSync } from "node:sqlite";
import {
  get,
  put,
  head,
  BlobNotFoundError,
  BlobPreconditionFailedError,
} from "@vercel/blob";
import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import inject from "light-my-request";
import { app, withSnapshot } from "./server.js";

const path = "queue.v1";
function storageKey() {
  const key = process.env.MINDQ_DATA_KEY;
  if (!/^[a-f0-9]{64}$/.test(key || "")) throw Error("Missing snapshot key");
  return Buffer.from(key, "hex");
}
function encrypt(bytes) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", storageKey(), nonce);
  const payload = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), payload]);
}
function decrypt(bytes) {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    storageKey(),
    bytes.subarray(0, 12),
  );
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
}
const store = {
  async read() {
    // Read the storage API's version before the uncached body. A concurrent
    // update between these operations will cause the conditional PUT to retry.
    let metadata;
    try {
      metadata = await head(path);
    } catch (e) {
      if (e instanceof BlobNotFoundError) return null;
      throw e;
    }
    if (!metadata.etag) throw Error("Missing storage version");
    const snapshot = await get(path, { access: "private", useCache: false });
    if (!snapshot) throw Error("Snapshot unavailable");
    if (snapshot.statusCode !== 200 || !snapshot.blob.etag)
      throw Error("Snapshot unavailable");
    return {
      etag: metadata.etag,
      bytes: Buffer.from(await new Response(snapshot.stream).arrayBuffer()),
    };
  },
  async write(bytes, etag) {
    await put(path, bytes, {
      access: "private",
      addRandomSuffix: false,
      ...(etag
        ? { ifMatch: etag, allowOverwrite: true }
        : { allowOverwrite: false }),
    });
  },
};

// Buffer the response until the state has been durably committed. On an
// ETag conflict re-evaluate the request against the winner's state.
export async function dispatch(options, storage = store) {
  const publicPath = options.url.split("?")[0];
  const stateless =
    publicPath.startsWith("/.well-known/") ||
    ["/healthz", "/privacy"].includes(publicPath);
  for (let attempt = 0; attempt < 3; attempt++) {
    const previous = stateless ? null : await storage.read();
    const dir = mkdtempSync(tmpdir() + "/mindq-");
    const file = dir + "/db";
    let db;
    try {
      if (previous)
        writeFileSync(file, decrypt(previous.bytes), { mode: 0o600 });
      db = new DatabaseSync(file);
      const result = await withSnapshot(db, async () => {
        const changes = () => db.prepare("SELECT total_changes() AS n").get().n;
        const before = changes();
        const response = await inject(app, options);
        return { response, dirty: changes() !== before };
      });
      db.close();
      db = null;
      if (result.dirty && !stateless) {
        const bytes = readFileSync(file);
        if (bytes.length > 8 * 1024 * 1024)
          throw Error("Pilot database size limit reached");
        await storage.write(encrypt(bytes), previous?.etag);
      }
      return result.response;
    } catch (error) {
      if (!(error instanceof BlobPreconditionFailedError) || attempt === 2)
        throw error;
    } finally {
      db?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }
}
