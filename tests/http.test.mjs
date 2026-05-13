import { test } from "node:test";
import assert from "node:assert/strict";
import { callEndpoint, HttpError } from "../scripts/varco-sound.mjs";

test("POSTs to base + path with openapi_key header + JSON body", async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, opts });
    return new Response(JSON.stringify({ audio: "AAA=" }), { status: 200 });
  };
  await callEndpoint("/sound/varco/v1/api/enhance", { source: "BBB=" }, {
    key: "sk_test", fetch: fakeFetch, retryDelayMs: 0
  });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /openapi\.ai\.nc\.com\/sound\/varco\/v1\/api\/enhance$/);
  assert.equal(calls[0].opts.method, "POST");
  assert.equal(calls[0].opts.headers["OPENAPI_KEY"], "sk_test");
  assert.equal(calls[0].opts.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(calls[0].opts.body), { source: "BBB=" });
});

test("HttpError thrown on 4xx", async () => {
  const fakeFetch = async () =>
    new Response("bad prompt", { status: 400, statusText: "Bad Request" });
  await assert.rejects(
    () => callEndpoint("/x", {}, { key: "k", fetch: fakeFetch, retryDelayMs: 0 }),
    err => err instanceof HttpError && err.status === 400 && /bad prompt/.test(err.body)
  );
});

test("retries once on 500", async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls++;
    if (calls === 1) return new Response("err", { status: 500 });
    return new Response(JSON.stringify({ audio: "OK==" }), { status: 200 });
  };
  const r = await callEndpoint("/x", {}, { key: "k", fetch: fakeFetch, retryDelayMs: 0 });
  assert.equal(calls, 2);
  assert.equal(r.audio, "OK==");
});

test("retries once on network error", async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls++;
    if (calls === 1) throw new TypeError("network blip");
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  const r = await callEndpoint("/x", {}, { key: "k", fetch: fakeFetch, retryDelayMs: 0 });
  assert.equal(calls, 2);
  assert.equal(r.ok, true);
});

test("throws after second network failure", async () => {
  const fakeFetch = async () => { throw new TypeError("down"); };
  await assert.rejects(
    () => callEndpoint("/x", {}, { key: "k", fetch: fakeFetch, retryDelayMs: 0 }),
    err => err instanceof HttpError && err.status === 0
  );
});
