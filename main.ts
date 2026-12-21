// Wharf Organ Ruby — checks this entry's POSTS.json before it ships.
// The bounty allows at most four X posts, all from a single public
// account, never the house account, and never the same status twice.
// This script enforces exactly that, then writes the list sorted by
// status id. Standard library only; it makes no network calls.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const STATUS_LINK = /^https:\/\/x\.com\/([A-Za-z0-9_]{1,15})\/status\/([0-9]+)\/?$/;
const HOUSE_HANDLE = "makefunai";
const MAX_POSTS = 4;

interface PostRef {
  handle: string;
  id: string;
  url: string;
}

function loadPosts(dir: string): PostRef[] {
  const raw: unknown = JSON.parse(readFileSync(join(dir, "POSTS.json"), "utf8"));
  const posts = (raw as { posts?: unknown }).posts;
  if (!Array.isArray(posts)) throw new Error("POSTS.json needs a posts array");
  if (posts.length > MAX_POSTS) {
    throw new Error(`at most ${MAX_POSTS} posts allowed, found ${posts.length}`);
  }

  const refs: PostRef[] = [];
  const seen = new Set<string>();
  let account = "";
  posts.forEach((item, index) => {
    if (typeof item !== "string") throw new Error(`posts[${index}] must be a string`);
    const match = STATUS_LINK.exec(item.trim());
    if (!match) throw new Error(`posts[${index}] is not an x.com status link`);
    const handle = match[1].toLowerCase();
    const id = match[2].replace(/^0+(?=\d)/, "");
    if (id.length < 10) throw new Error(`posts[${index}] id ${id} is too short to be a current status`);
    if (handle === HOUSE_HANDLE) throw new Error("@makefunai cannot enter its own pool");
    if (account === "") account = handle;
    if (handle !== account) throw new Error(`posts mix @${account} and @${handle}`);
    if (seen.has(id)) throw new Error(`status ${id} is listed twice`);
    seen.add(id);
    // Normalise: canonical lower-case handle, no trailing slash, no leading zeros.
    refs.push({ handle, id, url: `https://x.com/${handle}/status/${id}` });
  });
  return refs;
}

function compareIds(a: PostRef, b: PostRef): number {
  if (a.id.length !== b.id.length) return a.id.length - b.id.length;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

const inputDir = process.env.MAKEFUN_BOT_DIR ?? ".";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? ".";
const ordered = loadPosts(inputDir).sort(compareIds);

mkdirSync(outputDir, { recursive: true });
writeFileSync(
  join(outputDir, "POSTS.json"),
  JSON.stringify({ posts: ordered.map((ref) => ref.url) }, null, 2) + "\n",
);

if (ordered.length === 0) {
  console.log("ok: no posts listed yet");
} else {
  console.log(`ok: ${ordered.length} post(s), all from @${ordered[0].handle}`);
  for (const ref of ordered) console.log(`  ${ref.id} ${ref.url}`);
}
if (ordered.length > 1) {
  const gap = BigInt(ordered[ordered.length - 1].id) - BigInt(ordered[0].id);
  console.log(`id span: ${gap} from first to last post`);
}
