// Asks addons.mozilla.org whether a version of Kerosene it was sent has been
// signed yet, and downloads the signed .xpi when it has. Used by the release
// workflow, so a release goes out once Mozilla approves it even when that
// takes longer than a workflow run waits.
//
//   node scripts/amo_signed.mjs <version> <where to save the xpi>
//
// Prints state=signed|pending|missing (also to $GITHUB_OUTPUT when set).
// Needs WEB_EXT_API_KEY and WEB_EXT_API_SECRET (the AMO JWT issuer and secret).
import { createHmac, randomUUID } from "node:crypto";
import { appendFileSync, writeFileSync } from "node:fs";

const GUID = "kerosene@wozers0";
const API = process.env.AMO_API || "https://addons.mozilla.org/api/v5/";
const [version, dest] = process.argv.slice(2);
const key = process.env.WEB_EXT_API_KEY;
const secret = process.env.WEB_EXT_API_SECRET;
if (!version || !dest || !key || !secret) {
  console.error("usage: node scripts/amo_signed.mjs <version> <dest.xpi>, with WEB_EXT_API_KEY and WEB_EXT_API_SECRET set");
  process.exit(1);
}

const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
function jwt() {
  const iat = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ iss: key, jti: randomUUID(), iat, exp: iat + 60 })}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}
const get = (url) => fetch(url, { headers: { Authorization: `JWT ${jwt()}`, Accept: "application/json" } });

function done(state, extra = "") {
  console.log(`state=${state}${extra ? ` (${extra})` : ""}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `state=${state}\n`);
  process.exit(0);
}

// every version AMO has, unlisted ones included, newest first
let url = new URL(`addons/addon/${encodeURIComponent(GUID)}/versions/?filter=all_with_unlisted&page_size=50`, API);
let found = null;
for (let page = 0; url && page < 10 && !found; page++) {
  const res = await get(url);
  if (res.status === 404) done("missing", "AMO doesn't know this add-on");
  if (!res.ok) throw new Error(`AMO said ${res.status} for ${url}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  found = data.results.find((v) => v.version === version);
  url = data.next ? new URL(data.next) : null;
}
if (!found) done("missing", `AMO has no ${version}`);

const file = found.file || {};
console.log(`AMO version ${found.id} (${found.version}, ${found.channel}): file ${file.id} is ${file.status}`);
if (file.status !== "public" || !file.url) done("pending", `Mozilla hasn't signed ${version} yet`);

const res = await get(file.url);
if (!res.ok) throw new Error(`downloading ${file.url} failed: ${res.status}`);
writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
done("signed", `saved to ${dest}`);
