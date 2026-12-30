import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { existsSync, readFileSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import vm from "node:vm";
import { validateSkillIr, ENUMS } from "../src/validator.mjs";
import { renderGalleryHome, DOMAIN_LABEL, CATEGORY_DOMAIN, CATEGORY_LABEL, CATEGORY_DESC, statsOf } from "../src/gallery-home.mjs";
import { buildGallery } from "../src/gallery.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");

async function loadHost() {
  const win = { addEventListener() {} };
  const src = await readFile(join(REPO_ROOT, "renderer/app.js"), "utf-8");
  vm.runInThisContext(
    `(function (window, document, navigator, localStorage, history, createFlowAnimator) {\n${src}\n})`,
    { filename: "app.js" },
  )(win, undefined, { userAgent: "node" }, undefined, undefined, () => ({}));
  return win.PaintSkillsHost;
}

test("3-layer taxonomy categories are consistent across validator, gallery-home and renderer", async () => {
  const H = await loadHost();
  for (const dom of ["design", "video", "office", "writing", "decision", "gamedev", "engineering"]) {
    assert.ok(DOMAIN_LABEL[dom], `gallery-home DOMAIN_LABEL has ${dom}`);
  }
  for (const cat of [
    "dataviz", "spatial",
    "video_explainer", "video_promo", "video_vfx", "video_engine", "video_edit", "video_storyboard", "video_audio", "video_code",
    "slides_deck", "slides_web", "office_docs", "copy_office",
    "copy_brand", "copy_content", "writing_humanize", "writing_docs", "writing_pkm",
    "dec_grill", "dec_mental", "dec_spec", "dec_plan",
    "game_engine", "game_systems", "game_feel_shader", "game_assets_3d", "game_ui",
    "eng_arch", "eng_git", "eng_frontend", "eng_mobile", "eng_backend", "eng_review", "eng_test_debug", "eng_agent_dev",
  ]) {
    assert.ok(ENUMS.category.has(cat), `validator ENUMS.category has ${cat}`);
    assert.ok(CATEGORY_DOMAIN[cat], `gallery-home CATEGORY_DOMAIN has ${cat}`);
    assert.ok(CATEGORY_LABEL[cat], `gallery-home CATEGORY_LABEL has ${cat}`);
    assert.ok(CATEGORY_DESC[cat], `gallery-home CATEGORY_DESC has ${cat}`);
    assert.ok(H.CATEGORY[cat], `renderer CATEGORY has ${cat}`);
  }
  assert.equal(CATEGORY_LABEL.motion, "UI 交互动效与手势");
  assert.equal(CATEGORY_DOMAIN.dec_grill, "decision");
  assert.equal(CATEGORY_DOMAIN.game_engine, "gamedev");
  assert.equal(CATEGORY_DOMAIN.writing_humanize, "writing");
  assert.equal(CATEGORY_DOMAIN.eng_review, "engineering");
});

test("gallery-home distinguishes shared monorepo stars via repoSkillCount", () => {
  const entries = [
    { id: "a", name: "a", stars: 130000, repoSkillCount: 4, installsText: "79.5K", topology: "router", hasLiveCase: false, caseCount: 0, presetCount: 0 },
    { id: "b", name: "b", stars: 34200, topology: "router", hasLiveCase: false, caseCount: 0, presetCount: 0 },
  ];
  const html = renderGalleryHome({ entries, title: "Atlas", themesCss: "" });
  assert.ok(html.includes("gh-star-shared") && html.includes("合集仓 ★ "));
});

test("variants[] validation & renderer output", async () => {
  const ir = JSON.parse(readFileSync(join(REPO_ROOT, "test/fixtures/t2.4a/lean/skill-ir.json"), "utf-8"));
  ir.variants = [
    {
      id: "strong-fork",
      name: "frontend-design (Impeccable)",
      slug: "pbakaus/impeccable@frontend-design",
      gh: "https://github.com/pbakaus/impeccable",
      stars: 130000,
      relation: "enhanced",
      note: "在原版基础上扩展 20 条子命令和 7 份专题参考。",
      href: "../strong-fork/index.html",
      install: "npx skills add pbakaus/impeccable --skill frontend-design",
    },
    {
      name: "upstream-origin",
      relation: "origin_note",
      note: "上游官方原版（2.6k ★），本文档主条目保留高星精选版。",
      gh: "https://github.com/figma/mcp-server-guide",
      stars: 2600,
    },
  ];
  const res = validateSkillIr(ir);
  assert.equal(res.errors.length, 0, JSON.stringify(res.errors));

  const bad = structuredClone(ir);
  bad.variants[0].relation = "clone";
  assert.ok(validateSkillIr(bad).errors.some((e) => e.path === "$.variants[0].relation"));

  const H = await loadHost();
  const html = H.relatedHtml(ir);
  assert.ok(html.includes("优秀分支与上游原版"));
  assert.ok(html.includes("高星衍生版"));
  assert.ok(html.includes("上游原版说明"));
  assert.ok(html.includes("★ 130k"));
  assert.ok(html.includes('href="../strong-fork/index.html"'));
  assert.ok(html.includes('data-copy="npx skills add pbakaus/impeccable --skill frontend-design"'));
});

test("gallery-home renders 2nd-level categoryGroups & category hover descriptions", () => {
  const entries = [
    { id: "a", name: "A", domain: "design", category: "web", topology: "router", hasLiveCase: false, caseCount: 0, presetCount: 0 },
    { id: "b", name: "B", domain: "design", category: "dataviz", topology: "pipeline", hasLiveCase: false, caseCount: 0, presetCount: 0 },
    { id: "c", name: "C", domain: "video", category: "video_code", topology: "pipeline", hasLiveCase: false, caseCount: 0, presetCount: 0 },
  ];
  const html = renderGalleryHome({
    entries,
    title: "Atlas",
    themesCss: "",
    domains: [
      { id: "design", label: "设计审美" },
      { id: "video", label: "视频与动态短片" },
    ],
    categoryGroups: [
      { id: "ui_code", domain: "design", label: "数字界面与代码实现", categories: ["web"] },
      { id: "info_viz", domain: "design", label: "图表与信息图", categories: ["dataviz"] },
      { id: "video_all", domain: "video", label: "视频与动态短片", categories: ["video_code"] },
    ],
  });
  assert.ok(html.includes('data-gh-group="ui_code"') && html.includes("数字界面与代码实现"));
  assert.ok(html.includes('data-gh-group="info_viz"') && html.includes("图表与信息图"));
  assert.ok(html.includes(`title="${CATEGORY_DESC.dataviz}"`));
});

test("buildGallery compiles nested_under subpages on disk without duplicating top-level list rows", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-nested-"));
  try {
    const skillsDir = join(tmp, "skills");
    await mkdir(join(skillsDir, "primary-skill"), { recursive: true });
    await mkdir(join(skillsDir, "child-variant"), { recursive: true });
    const base = JSON.parse(readFileSync(join(REPO_ROOT, "test/fixtures/t2.4a/lean/skill-ir.json"), "utf-8"));
    const primary = structuredClone(base);
    primary.meta.id = "primary-skill";
    primary.meta.name = "primary-skill";
    primary.variants = [{
      id: "child-variant", name: "child-variant", relation: "enhanced",
      note: "子分支页面", href: "../child-variant/index.html",
    }];
    const child = structuredClone(base);
    child.meta.id = "child-variant";
    child.meta.name = "child-variant";
    child.meta.nested_under = "primary-skill";
    await writeFile(join(skillsDir, "primary-skill", "skill-ir.json"), JSON.stringify(primary, null, 2));
    await writeFile(join(skillsDir, "child-variant", "skill-ir.json"), JSON.stringify(child, null, 2));

    const outDir = join(tmp, "site");
    const res = await buildGallery(skillsDir, outDir, {
      catalogEntries: [{ id: "child-variant", name: "child-variant", domain: "design", category: "critique" }],
    });
    assert.equal(res.count, 1, "only primary appears in top-level gallery list");
    assert.equal(res.nestedCount, 1, "child counted as nested");
    assert.equal(res.entries[0].id, "primary-skill");
    assert.equal(res.entries[0].variantCount, 1);
    assert.ok(existsSync(join(outDir, "primary-skill", "index.html")));
    assert.ok(existsSync(join(outDir, "child-variant", "index.html")), "nested subpage still built for deep-linking");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("flow viewport clamp math enforces min/max zoom and pan bounds, and shell ships zoom/maximize controls", async () => {
  const H = await loadHost();
  const minClamped = H.clampFlowViewport(0.1, 0, 0, 1240, 400, 720, 420, 0.5, 2.6);
  assert.equal(minClamped.scale, 0.5);
  const maxClamped = H.clampFlowViewport(9.9, 5000, -5000, 760, 400, 720, 420, 0.5, 2.6);
  assert.equal(maxClamped.scale, 2.6);
  assert.ok(maxClamped.tx <= 36 && maxClamped.ty >= 420 - 400 * 2.6 - 28);

  const shell = await readFile(join(REPO_ROOT, "renderer/shell.html"), "utf-8");
  for (const id of ["flowCanvasCol", "flowZoomBar", "flowViewport", "flowStage", "fzOut", "fzReset", "fzIn", "fzFit", "fzMax"]) {
    assert.ok(shell.includes(`id="${id}"`), `shell.html has #${id}`);
  }
});

test("gallery-home honest live_tested gating excludes source_verified demo cases from real-case filter", () => {
  const entries = [
    { id: "real", name: "Real", hasLiveCase: true, caseCount: 1, evidenceTier: "live_tested", topology: "router", presetCount: 0 },
    { id: "demo", name: "Demo", hasLiveCase: true, caseCount: 1, evidenceTier: "source_verified", topology: "router", presetCount: 0 },
  ];
  assert.equal(statsOf(entries).cases, 1, "only live_tested counts toward real cases");
  const html = renderGalleryHome({ entries, title: "Test", themesCss: "" });
  assert.ok(html.includes('data-gh-has="case" aria-pressed="false">含真实实战<span class="gh-n">1</span>'));
});

test("gallery-home renders workbench split view toggle, scenarios bar, and modal container", () => {
  const entries = [
    {
      id: "vid-demo", name: "video-use", domain: "video", category: "video_promo",
      topology: "pipeline", hasLiveCase: true, caseCount: 1, evidenceTier: "live_tested",
      presetCount: 0, stars: 32700, heroSrc: "./vid-demo/assets/hero-thumb.png",
      heroVideoSrc: "./vid-demo/assets/demo.mp4", howSteps: ["切废话", "调色导出"],
      samplePrompt: "用 video-use 精剪这段录屏", ruleHighlights: ["不改原片"],
    },
  ];
  const html = renderGalleryHome({
    entries,
    title: "Atlas",
    themesCss: "",
    defaultView: "workbench",
    scenarios: [{ id: "sc-promo", label: "做产品宣传片", domain: "video", cat: "video_promo" }],
  });
  assert.ok(html.includes('data-gh-view="workbench" aria-pressed="true"'));
  assert.ok(html.includes('data-gh-scenario="sc-promo"') && html.includes("做产品宣传片"));
  assert.ok(html.includes('id="ghModal"') && html.includes("const DEFAULT_VIEW = \"workbench\""));
  assert.ok(html.includes("./vid-demo/assets/demo.mp4"));
});
