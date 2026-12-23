// M2: Evidence freshness diffing (diff-stale) & atomic RFC 6902 JSON Patch (inspired by anima).
// Zero third-party dependencies — Node built-ins only.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { validateSkillIr } from "./validator.mjs";

const FORBIDDEN_SEGMENTS = new Set(["__proto__", "constructor", "prototype"]);

export function computeSliceHash(fileText, startLine, endLine) {
  const lines = String(fileText || "").replace(/^\uFEFF/, "").split(/\r?\n/);
  if (startLine < 1 || endLine < startLine || endLine > lines.length) return null;
  const norm = lines.slice(startLine - 1, endLine).join("\n").trim();
  return `sha256:${createHash("sha256").update(norm, "utf-8").digest("hex").slice(0, 12)}`;
}

export function canonicalJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
}

export function computeDocHash(doc) {
  return `sha256:${createHash("sha256").update(canonicalJson(doc), "utf-8").digest("hex").slice(0, 16)}`;
}

function findShiftedWindow(fileText, spanLen, wantedHash) {
  const lines = String(fileText || "").replace(/^\uFEFF/, "").split(/\r?\n/);
  if (spanLen < 1 || spanLen > lines.length) return null;
  const wanted = wantedHash.toLowerCase();
  for (let start = 1; start <= lines.length - spanLen + 1; start++) {
    const end = start + spanLen - 1;
    const h = computeSliceHash(fileText, start, end);
    if (h && (h.toLowerCase().startsWith(wanted) || wanted.startsWith(h.toLowerCase()))) {
      return [start, end];
    }
  }
  return null;
}

function collectIrRefs(ir) {
  const refs = [];
  (ir?.flow?.nodes || []).forEach((n, idx) => {
    if (n?.source_ref?.file) {
      refs.push({ kind: "node", id: n.id, label: n.label, path: `$.flow.nodes[${idx}].source_ref`, ref: n.source_ref });
    }
  });
  (ir?.catalog || []).forEach((g, gIdx) => {
    (g?.items || []).forEach((it, iIdx) => {
      if (it?.source_ref?.file) {
        refs.push({ kind: "rule", id: it.id, label: it.title, path: `$.catalog[${gIdx}].items[${iIdx}].source_ref`, ref: it.source_ref });
      }
    });
  });
  (ir?.presets?.items || []).forEach((p, pIdx) => {
    if (p?.source_ref?.file) {
      refs.push({ kind: "preset", id: p.id, label: p.name, path: `$.presets.items[${pIdx}].source_ref`, ref: p.source_ref });
    }
  });
  return refs;
}

/**
 * Compares all `source_ref` citations in an IR against the live files in `sourceDir`.
 * Classifies each citation as: unchanged | shifted | stale | orphaned | unhashed.
 * When `refreshHashes` is true, returns a cloned IR with shifted line ranges repaired
 * and missing/updated hashes backfilled (leaving genuinely stale items flagged for review).
 */
export async function diffStale(irOrPath, sourceDir, { refreshHashes = false } = {}) {
  const ir = typeof irOrPath === "string"
    ? JSON.parse(await readFile(resolve(irOrPath), "utf-8"))
    : structuredClone(irOrPath);
  const absSource = resolve(sourceDir);
  const fileCache = new Map();

  const loadFile = async (rel) => {
    if (fileCache.has(rel)) return fileCache.get(rel);
    const full = resolve(absSource, rel);
    if (!full.startsWith(absSource) || !existsSync(full)) {
      fileCache.set(rel, null);
      return null;
    }
    const text = await readFile(full, "utf-8");
    fileCache.set(rel, text);
    return text;
  };

  const refs = collectIrRefs(ir);
  const items = [];
  const summary = { total: refs.length, unchanged: 0, shifted: 0, stale: 0, orphaned: 0, unhashed: 0 };

  for (const entry of refs) {
    const { ref } = entry;
    const text = await loadFile(ref.file);
    if (text === null) {
      summary.orphaned++;
      items.push({ ...entry, status: "orphaned", reason: `File "${ref.file}" no longer exists in source directory` });
      continue;
    }
    const lines = Array.isArray(ref.lines) && ref.lines.length === 2 ? ref.lines : null;
    if (!lines) {
      summary.stale++;
      items.push({ ...entry, status: "stale", reason: "Missing valid [start, end] line range" });
      continue;
    }
    const [start, end] = lines;
    const actualHash = computeSliceHash(text, start, end);
    const declaredHash = typeof ref.hash === "string" && ref.hash.trim() ? ref.hash.trim() : null;

    if (!declaredHash) {
      if (!actualHash) {
        summary.orphaned++;
        items.push({ ...entry, status: "orphaned", reason: `Lines [${start}, ${end}] out of bounds in "${ref.file}"` });
      } else {
        summary.unhashed++;
        if (refreshHashes) ref.hash = actualHash;
        items.push({ ...entry, status: "unhashed", actualHash });
      }
      continue;
    }

    if (actualHash && (actualHash.toLowerCase().startsWith(declaredHash.toLowerCase()) || declaredHash.toLowerCase().startsWith(actualHash.toLowerCase()))) {
      summary.unchanged++;
      items.push({ ...entry, status: "unchanged", actualHash });
      continue;
    }

    const shifted = findShiftedWindow(text, end - start + 1, declaredHash);
    if (shifted) {
      summary.shifted++;
      if (refreshHashes) {
        ref.lines = shifted;
        ref.hash = computeSliceHash(text, shifted[0], shifted[1]);
      }
      items.push({ ...entry, status: "shifted", oldLines: [start, end], newLines: shifted, declaredHash });
      continue;
    }

    if (!actualHash) {
      summary.orphaned++;
      items.push({ ...entry, status: "orphaned", declaredHash, reason: `Lines [${start}, ${end}] out of bounds and original content not found` });
    } else {
      summary.stale++;
      items.push({ ...entry, status: "stale", declaredHash, actualHash, reason: `Content changed in "${ref.file}" L${start}-${end}` });
    }
  }

  // Compute aggregate source fingerprint over referenced existing files
  const fpParts = [];
  for (const [rel, txt] of [...fileCache.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (txt === null) continue;
    const h = createHash("sha256").update(txt.replace(/\r\n/g, "\n"), "utf-8").digest("hex").slice(0, 12);
    fpParts.push(`${rel}:${h}`);
  }
  const sourceFingerprint = `sha256:${createHash("sha256").update(fpParts.join("\n"), "utf-8").digest("hex").slice(0, 12)}`;
  if (refreshHashes && ir.meta) {
    ir.meta.source_fingerprint = sourceFingerprint;
  }

  const ok = summary.stale === 0 && summary.orphaned === 0;
  return { ok, sourceFingerprint, summary, items, patchedIr: refreshHashes ? ir : null };
}

function decodePointer(ptr) {
  if (typeof ptr !== "string" || (ptr !== "" && !ptr.startsWith("/"))) {
    throw new Error(`Invalid JSON Pointer: ${JSON.stringify(ptr)}`);
  }
  if (ptr === "") return [];
  return ptr.slice(1).split("/").map((seg) => {
    const decoded = seg.replace(/~1/g, "/").replace(/~0/g, "~");
    if (FORBIDDEN_SEGMENTS.has(decoded)) {
      throw new Error(`Forbidden JSON Pointer segment "${decoded}" in "${ptr}"`);
    }
    return decoded;
  });
}

function resolveParent(root, tokens) {
  if (!tokens.length) throw new Error("Cannot target document root with add/replace/remove");
  let cur = root;
  for (let i = 0; i < tokens.length - 1; i++) {
    const seg = tokens[i];
    if (Array.isArray(cur)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cur.length) throw new Error(`Array index out of range at "${seg}"`);
      cur = cur[idx];
    } else if (cur && typeof cur === "object" && Object.prototype.hasOwnProperty.call(cur, seg)) {
      cur = cur[seg];
    } else {
      throw new Error(`Missing intermediate path segment "${seg}"`);
    }
  }
  return { parent: cur, key: tokens[tokens.length - 1] };
}

/**
 * Atomic RFC 6902 JSON Patch for skill-ir.json.
 * Rejects stale baseHash, forbids prototype pollution segments, and refuses to commit
 * any patch whose result fails validateSkillIr (0-error fail-closed gate).
 */
export function applyJsonPatch(ir, ops, { baseHash = null, validate = true, manifest = null, liveCase = null } = {}) {
  if (!Array.isArray(ops)) throw new Error("Patch must be an array of RFC 6902 operations.");
  const currentHash = computeDocHash(ir);
  if (baseHash && baseHash.toLowerCase() !== currentHash.toLowerCase()) {
    throw new Error(`Stale baseHash: expected ${baseHash}, current document is ${currentHash}`);
  }
  const next = structuredClone(ir);

  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    if (!op || typeof op !== "object") throw new Error(`Patch op[${i}] must be an object`);
    if (op.path === "/schema_version" && op.op === "remove") {
      throw new Error('Cannot remove protected "/schema_version"');
    }
    const tokens = decodePointer(op.path);
    const { parent, key } = resolveParent(next, tokens);

    if (op.op === "add") {
      if (Array.isArray(parent)) {
        if (key === "-") parent.push(structuredClone(op.value));
        else {
          const idx = Number(key);
          if (!Number.isInteger(idx) || idx < 0 || idx > parent.length) throw new Error(`Invalid array add index "${key}"`);
          parent.splice(idx, 0, structuredClone(op.value));
        }
      } else if (parent && typeof parent === "object") {
        parent[key] = structuredClone(op.value);
      } else {
        throw new Error(`Cannot add to non-container at ${op.path}`);
      }
    } else if (op.op === "replace") {
      if (Array.isArray(parent)) {
        const idx = Number(key);
        if (!Number.isInteger(idx) || idx < 0 || idx >= parent.length) throw new Error(`Invalid array replace index "${key}"`);
        parent[idx] = structuredClone(op.value);
      } else if (parent && typeof parent === "object" && Object.prototype.hasOwnProperty.call(parent, key)) {
        parent[key] = structuredClone(op.value);
      } else {
        throw new Error(`Cannot replace missing target ${op.path}`);
      }
    } else if (op.op === "remove") {
      if (Array.isArray(parent)) {
        const idx = Number(key);
        if (!Number.isInteger(idx) || idx < 0 || idx >= parent.length) throw new Error(`Invalid array remove index "${key}"`);
        parent.splice(idx, 1);
      } else if (parent && typeof parent === "object" && Object.prototype.hasOwnProperty.call(parent, key)) {
        delete parent[key];
      } else {
        throw new Error(`Cannot remove missing target ${op.path}`);
      }
    } else if (op.op === "test") {
      const actual = Array.isArray(parent) ? parent[Number(key)] : parent?.[key];
      if (canonicalJson(actual) !== canonicalJson(op.value)) {
        throw new Error(`Patch test failed at ${op.path}`);
      }
    } else {
      throw new Error(`Unsupported patch op "${op.op}" at op[${i}] (supported: add, replace, remove, test)`);
    }
  }

  let validation = null;
  if (validate) {
    validation = validateSkillIr(next, { manifest, liveCase });
    if (!validation.ok) {
      const details = validation.errors.map((e) => `[${e.gate}] ${e.path}: ${e.message}`).join("\n");
      throw new Error(`Atomic patch aborted — validation failed:\n${details}`);
    }
  }

  return {
    ir: next,
    baseHash: currentHash,
    nextHash: computeDocHash(next),
    validation,
  };
}

export async function patchIrFile(irPath, patchPath, options = {}) {
  const absIr = resolve(irPath);
  const ir = JSON.parse(await readFile(absIr, "utf-8"));
  const ops = JSON.parse(await readFile(resolve(patchPath), "utf-8"));
  const res = applyJsonPatch(ir, ops, options);
  if (!options.dryRun) {
    await writeFile(absIr, JSON.stringify(res.ir, null, 2) + "\n", "utf-8");
  }
  return res;
}
