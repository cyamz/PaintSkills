import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import vm from "node:vm";
import { validateSkillIr } from "../src/validator.mjs";
import { buildSkillHtml } from "../src/builder.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const RENDERER_DIR = join(REPO_ROOT, "renderer");
const BASE_IR_PATH = join(REPO_ROOT, "test/fixtures/t2.2/skill-ir.json");
const BASE_CASE_PATH = join(REPO_ROOT, "test/fixtures/t2.2/live-case.json");

const clone = (v) => JSON.parse(JSON.stringify(v));

async function loadHost() {
  const win = { addEventListener() {} };
  const enSrc = await readFile(join(RENDERER_DIR, "i18n-en.js"), "utf-8");
  const appSrc = await readFile(join(RENDERER_DIR, "app.js"), "utf-8");
  vm.runInThisContext(`(function (window) {\n${enSrc}\n})`, { filename: "i18n-en.js" })(win);
  vm.runInThisContext(
    `(function (window, document, navigator, localStorage, history, createFlowAnimator) {\n${appSrc}\n})`,
    { filename: "app.js" },
  )(win, undefined, { userAgent: "node" }, undefined, undefined, () => ({}));
  return win.PaintSkillsHost;
}

async function withTmp(prefix, fn) {
  const tmp = await mkdtemp(join(tmpdir(), `ps-i18n-${prefix}-`));
  try {
    return await fn(tmp);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

const H = await loadHost();
const BASE_IR = JSON.parse(await readFile(BASE_IR_PATH, "utf-8"));
const BASE_CASE = JSON.parse(await readFile(BASE_CASE_PATH, "utf-8"));

function makeBilingualIr() {
  const ir = clone(BASE_IR);
  ir.i18n = {
    default: "zh",
    languages: ["zh", "en"],
    labels: { zh: "中文", en: "English" },
    locales: {
      en: {
        meta: {
          name: "Demo Skill EN",
          tagline: "English tagline for the skill",
          summary: "English one-line summary",
        },
        overview: {
          lead: "English overview lead sentence.",
          what_it_does: [{ title: "Clean Output", body: "Turns raw inputs into clean structured output." }],
        },
        verdict: {
          highlight: "Strict automated checks keep output reliable.",
          caveat: "Requires local scripts for verification.",
        },
      },
    },
  };
  return ir;
}

function makeCaseItem(id, title, lang) {
  const item = {
    id,
    kind: "artifact",
    title,
    brief: lang === "en" ? "Build a minimal landing card in English." : "做一个极简展示卡片。",
    artifact: { medium: "html", html: "<!doctype html><html><body><main>Demo</main></body></html>" },
    basis: [lang === "en" ? "Verified against step 1." : "已按第 1 步核对。"],
  };
  if (lang) item.lang = lang;
  return item;
}

test("default (no i18n): validates as Chinese-only, emits lang=zh-CN, hides #langSwitcher, skips i18n-en.js", async () => {
  const ir = clone(BASE_IR);
  delete ir.i18n;
  const res = validateSkillIr(ir);
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  const resolved = H.resolvePageI18n(ir);
  assert.deepEqual({ ...resolved, labels: { ...resolved.labels } }, {
    default: "zh",
    languages: ["zh"],
    labels: { zh: "中文" },
  });
  await withTmp("zh-only", async (tmp) => {
    const irPath = join(tmp, "skill-ir.json");
    const outPath = join(tmp, "index.html");
    await writeFile(irPath, JSON.stringify(ir), "utf-8");
    await buildSkillHtml({ irPath, outPath });
    const html = await readFile(outPath, "utf-8");
    assert.ok(html.includes('<html lang="zh-CN" data-theme='), "default html lang is zh-CN");
    assert.ok(html.includes('id="langSwitcher" role="group" aria-label="语言切换" hidden'), "switcher starts hidden");
    assert.ok(!html.includes("window.__PAINTSKILLS_EN__ ="), "Chinese-only single-file output does not bundle English UI tables");
  });
});

test("single-language English guide: skips G1 Chinese-only ENGLISH_RUN check, emits lang=en, bundles i18n-en.js", async () => {
  const ir = clone(BASE_IR);
  ir.i18n = { languages: ["en"], default: "en" };
  ir.overview.lead = "This is a full English sentence describing how the skill operates in production.";
  ir.overview.what_it_does = [{ title: "Structured Output", body: "It translates complex workflows into clean readable documentation automatically." }];
  const res = validateSkillIr(ir);
  assert.equal(res.ok, true, JSON.stringify(res.errors));

  // Verify the exact same English prose FAILS when default language is Chinese (omitted i18n)
  const zhIr = clone(ir);
  delete zhIr.i18n;
  const zhRes = validateSkillIr(zhIr);
  assert.equal(zhRes.ok, false, "Chinese-default guide must still reject untranslated English prose");
  assert.ok(zhRes.errors.some((e) => e.gate === "G1" && /Untranslated English sentence/.test(e.message)));

  await withTmp("en-only", async (tmp) => {
    const irPath = join(tmp, "skill-ir.json");
    const outPath = join(tmp, "index.html");
    await writeFile(irPath, JSON.stringify(ir), "utf-8");
    await buildSkillHtml({ irPath, outPath });
    const html = await readFile(outPath, "utf-8");
    assert.ok(html.includes('<html lang="en" data-theme='), "English-default page sets <html lang=\"en\">");
    assert.ok(html.includes("window.__PAINTSKILLS_EN__ ="), "English page bundles i18n-en.js");
  });
});

test("multi-language guide (zh + en): G1 validates locales strictly and buildLocalizedIr merges overlays cleanly", async () => {
  const ir = makeBilingualIr();
  const okRes = validateSkillIr(ir);
  assert.equal(okRes.ok, true, JSON.stringify(okRes.errors));

  // Missing non-default locale -> G1 error
  const missingLocale = clone(ir);
  delete missingLocale.i18n.locales.en;
  const rMissing = validateSkillIr(missingLocale);
  assert.equal(rMissing.ok, false);
  assert.ok(rMissing.errors.some((e) => e.path === "$.i18n.locales" && /en/.test(e.message)));

  // Undeclared locale key -> G1 error
  const extraLocale = clone(ir);
  extraLocale.i18n.locales.ja = { meta: { name: "日本語" } };
  const rExtra = validateSkillIr(extraLocale);
  assert.equal(rExtra.ok, false);
  assert.ok(rExtra.errors.some((e) => e.path === "$.i18n.locales.ja" && /not declared/.test(e.message)));

  // Untranslated English inside a Chinese locale overlay -> G1 error
  const badZhOverlay = clone(ir);
  badZhOverlay.i18n.default = "en";
  badZhOverlay.i18n.locales = {
    zh: { overview: { lead: "This is clearly an untranslated English sentence inside Chinese locale." } },
  };
  const rBadZh = validateSkillIr(badZhOverlay);
  assert.equal(rBadZh.ok, false);
  assert.ok(rBadZh.errors.some((e) => e.path.startsWith("$.i18n.locales.zh") && /Untranslated English/.test(e.message)));

  // Runtime localization overlay
  const pageI18n = H.resolvePageI18n(ir);
  assert.deepEqual(pageI18n.languages, ["zh", "en"]);
  assert.equal(pageI18n.default, "zh");
  const enIr = H.buildLocalizedIr(ir, "en", pageI18n);
  assert.equal(enIr.meta.name, "Demo Skill EN");
  assert.equal(enIr.overview.lead, "English overview lead sentence.");
  assert.equal(enIr.verdict.highlight, "Strict automated checks keep output reliable.");
  assert.equal(enIr.flow.topology, ir.flow.topology, "non-overridden structural fields are preserved");

  // Single-file build bundles i18n-en.js when languages includes en
  await withTmp("zh-en", async (tmp) => {
    const irPath = join(tmp, "skill-ir.json");
    const outPath = join(tmp, "index.html");
    await writeFile(irPath, JSON.stringify(ir), "utf-8");
    await buildSkillHtml({ irPath, outPath });
    const html = await readFile(outPath, "utf-8");
    assert.ok(html.includes('<html lang="zh-CN" data-theme='), "default lang zh emits zh-CN");
    assert.ok(html.includes("window.__PAINTSKILLS_EN__ ="), "bilingual page bundles i18n-en.js");
  });
});

test("G6 live-case language constraints: subset of guide languages & mandatory default fallback when guide default is absent", () => {
  const biIr = makeBilingualIr(); // languages: ["zh", "en"], default: "zh"

  // 1. Guide [zh, en] + Live-case [zh, en] -> PASS
  const lcBoth = {
    schema_version: "1.1",
    i18n: { languages: ["zh", "en"], default: "zh" },
    cases: [makeCaseItem("c-zh", "中文实战", "zh"), makeCaseItem("c-en", "English Case", "en")],
  };
  const rBoth = validateSkillIr(biIr, { liveCase: lcBoth });
  assert.equal(rBoth.ok, true, JSON.stringify(rBoth.errors));

  // 2. Guide [zh, en] + Live-case [zh] (matches guide default) -> PASS
  const lcZhOnly = {
    schema_version: "1.1",
    i18n: { languages: ["zh"] },
    cases: [makeCaseItem("c-zh", "中文实战", "zh")],
  };
  const rZhOnly = validateSkillIr(biIr, { liveCase: lcZhOnly });
  assert.equal(rZhOnly.ok, true, JSON.stringify(rZhOnly.errors));

  // 3. Guide [zh, en] + Live-case [ja] (language NOT in guide) -> FAIL G6
  const lcOutOfSubset = {
    schema_version: "1.1",
    i18n: { languages: ["ja"], default: "ja", default_case_id: "c-ja" },
    cases: [makeCaseItem("c-ja", "日本語ケース", "ja")],
  };
  const rOut = validateSkillIr(biIr, { liveCase: lcOutOfSubset });
  assert.equal(rOut.ok, false);
  assert.ok(rOut.errors.some((e) => e.gate === "G6" && e.path.startsWith("liveCase.i18n.languages") && /is not allowed/.test(e.message)));

  // 4. Chinese-only guide (no i18n) + case tagged lang="en" -> FAIL G6
  const zhOnlyIr = clone(BASE_IR);
  delete zhOnlyIr.i18n;
  const lcWrongTag = {
    schema_version: "1.1",
    cases: [makeCaseItem("c-en", "English Case", "en")],
  };
  const rWrongTag = validateSkillIr(zhOnlyIr, { liveCase: lcWrongTag });
  assert.equal(rWrongTag.ok, false);
  assert.ok(rWrongTag.errors.some((e) => e.gate === "G6" && e.path === "liveCase.cases[0].lang" && /is not allowed/.test(e.message)));

  // 5. Guide [zh, en] (default zh) + Live-case [en] WITHOUT default & default_case_id -> FAIL G6 (both required!)
  const lcEnMissingFallback = {
    schema_version: "1.1",
    i18n: { languages: ["en"] },
    cases: [makeCaseItem("c-en-1", "English Case 1", "en"), makeCaseItem("c-en-2", "English Case 2", "en")],
  };
  const rNoFb = validateSkillIr(biIr, { liveCase: lcEnMissingFallback });
  assert.equal(rNoFb.ok, false);
  assert.ok(rNoFb.errors.some((e) => e.gate === "G6" && e.path === "liveCase.i18n.default"), "must require liveCase.i18n.default");
  assert.ok(rNoFb.errors.some((e) => e.gate === "G6" && e.path === "liveCase.i18n.default_case_id"), "must require liveCase.i18n.default_case_id");

  // 6. Guide [zh, en] (default zh) + Live-case [en] WITH explicit default="en" AND default_case_id="c-en-2" -> PASS G6
  const lcEnWithFallback = {
    schema_version: "1.1",
    i18n: { languages: ["en"], default: "en", default_case_id: "c-en-2" },
    cases: [makeCaseItem("c-en-1", "English Case 1", "en"), makeCaseItem("c-en-2", "English Case 2", "en")],
  };
  const rFbOk = validateSkillIr(biIr, { liveCase: lcEnWithFallback });
  assert.equal(rFbOk.ok, true, JSON.stringify(rFbOk.errors));

  // Runtime fallback resolution when page is on "zh" (missing from liveCase) vs "en" (present)
  const pageI18n = H.resolvePageI18n(biIr);
  const resZh = H.resolveLiveCaseForLang(lcEnWithFallback, "zh", pageI18n);
  assert.equal(resZh.info.isFallback, true, "zh view falls back to liveCase default language");
  assert.equal(resZh.info.activeCaseLang, "en");
  assert.equal(resZh.info.defaultCaseId, "c-en-2", "selects the explicitly designated default_case_id");
  assert.equal(resZh.liveCase.cases.length, 2);

  const resEn = H.resolveLiveCaseForLang(lcEnWithFallback, "en", pageI18n);
  assert.equal(resEn.info.isFallback, false, "en view matches implemented case language directly");
  assert.equal(resEn.info.activeCaseLang, "en");

  // 7. default_case_id pointing to unknown id -> FAIL G6
  const lcBadId = clone(lcEnWithFallback);
  lcBadId.i18n.default_case_id = "nonexistent";
  const rBadId = validateSkillIr(biIr, { liveCase: lcBadId });
  assert.equal(rBadId.ok, false);
  assert.ok(rBadId.errors.some((e) => e.gate === "G6" && e.path === "liveCase.i18n.default_case_id" && /does not match any case id/.test(e.message)));

  // 8. default_case_id pointing to case with mismatched lang -> FAIL G6
  const lcMismatchId = {
    schema_version: "1.1",
    i18n: { languages: ["zh", "en"], default: "en", default_case_id: "c-zh" },
    cases: [makeCaseItem("c-zh", "中文实战", "zh"), makeCaseItem("c-en", "English Case", "en")],
  };
  const rMis = validateSkillIr(biIr, { liveCase: lcMismatchId });
  assert.equal(rMis.ok, false);
  assert.ok(rMis.errors.some((e) => e.gate === "G6" && e.path === "liveCase.i18n.default_case_id" && /does not match liveCase\.i18n\.default/.test(e.message)));

  // 9. Existing v1.1 fixture without liveCase.i18n continues to pass unchanged
  const rBase = validateSkillIr(BASE_IR, { liveCase: BASE_CASE });
  assert.equal(rBase.ok, true, JSON.stringify(rBase.errors));
});
