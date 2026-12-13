// 포세이큰 레벨 리더보드 API (Netlify Functions v2 + Netlify Blobs)
// GET  /api/board                      → 전체 플레이어 목록
// POST /api/board {action:"upsert", name, pin, char, level}
// POST /api/board {action:"delete", name, pin, char}
import { getStore } from "@netlify/blobs";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const NAME_RE = /^[\p{L}\p{N}_ .\-]{2,20}$/u;
const CHAR_RE = /^[\p{L}\p{N}_ .\-#]{1,24}$/u;
const MAX_CHARS_PER_PLAYER = 40;
const MAX_LEVEL = 9999;
const LOCK_FAILS = 5;
const LOCK_MS = 10 * 60 * 1000;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

// 인스턴스 단위의 간단한 요청 제한 (IP당 분당 30회 쓰기)
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > 30;
}

const json = (status, body, extra = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS, ...extra },
  });

const clean = (s) => String(s ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
const keyOf = (name) => "p_" + Buffer.from(name.toLowerCase()).toString("base64url");
const hashPin = (pin, salt) => createHash("sha256").update(salt + ":" + pin).digest("hex");

function publicView(p) {
  return { name: p.name, chars: p.chars, updated: p.updated };
}

async function readAll(store) {
  const { blobs } = await store.list({ prefix: "p_" });
  const rows = await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" }).catch(() => null)));
  return rows.filter(Boolean).map(publicView);
}

export default async (req, context) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const store = getStore({ name: "forsaken-board", consistency: "strong" });

  if (req.method === "GET") {
    const players = await readAll(store);
    return json(200, { players, now: Date.now() }, { "Cache-Control": "no-store" });
  }
  if (req.method !== "POST") return json(405, { error: "허용되지 않은 요청입니다." });

  const ip = context?.ip || req.headers.get("x-nf-client-connection-ip") || "unknown";
  if (limited(ip)) return json(429, { error: "요청이 너무 많아요. 잠시 후 다시 시도하세요." });

  let body;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "잘못된 요청입니다." });
  }

  const name = clean(body.name);
  const pin = String(body.pin ?? "");
  const char = clean(body.char);
  if (!NAME_RE.test(name)) return json(400, { error: "닉네임은 2~20자 (한글/영문/숫자/_ . -)로 입력하세요." });
  if (!/^\d{4,6}$/.test(pin)) return json(400, { error: "PIN은 숫자 4~6자리입니다." });
  if (!CHAR_RE.test(char)) return json(400, { error: "캐릭터 이름이 올바르지 않아요." });

  const key = keyOf(name);
  const now = Date.now();
  let p = await store.get(key, { type: "json" });

  if (p) {
    if (p.lockUntil && p.lockUntil > now) {
      const min = Math.ceil((p.lockUntil - now) / 60000);
      return json(423, { error: `PIN을 여러 번 틀려 잠겼어요. ${min}분 후 다시 시도하세요.` });
    }
    const a = Buffer.from(hashPin(pin, p.salt), "hex");
    const b = Buffer.from(p.pinHash, "hex");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      p.fails = (p.fails || 0) + 1;
      if (p.fails >= LOCK_FAILS) {
        p.fails = 0;
        p.lockUntil = now + LOCK_MS;
      }
      await store.setJSON(key, p);
      return json(403, { error: "이미 등록된 닉네임이에요. PIN이 맞지 않습니다." });
    }
    p.fails = 0;
    p.lockUntil = 0;
  }

  if (body.action === "delete") {
    if (!p) return json(404, { error: "등록되지 않은 닉네임이에요." });
    delete p.chars[char];
    p.updated = now;
    if (Object.keys(p.chars).length === 0) await store.delete(key);
    else await store.setJSON(key, p);
    return json(200, { ok: true, player: Object.keys(p.chars).length ? publicView(p) : null });
  }

  if (body.action !== "upsert") return json(400, { error: "알 수 없는 동작입니다." });
  const level = Number(body.level);
  if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL)
    return json(400, { error: `레벨은 1~${MAX_LEVEL} 사이의 정수로 입력하세요.` });

  if (!p) {
    const salt = randomBytes(16).toString("hex");
    p = { name, salt, pinHash: hashPin(pin, salt), chars: {}, created: now, fails: 0, lockUntil: 0 };
  }
  if (!(char in p.chars) && Object.keys(p.chars).length >= MAX_CHARS_PER_PLAYER)
    return json(400, { error: "캐릭터는 최대 40개까지 등록할 수 있어요." });
  p.chars[char] = level;
  p.updated = now;
  await store.setJSON(key, p);
  return json(200, { ok: true, player: publicView(p) });
};

export const config = { path: "/api/board" };
