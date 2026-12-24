import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { existsSync, readFileSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import vm from "node:vm";
import { validateSkillIr, ENUMS } from "../src/validator.mjs";
import { renderGalleryHome, CATEGORY_LABEL, CATEGORY_DESC } from "../src/gallery-home.mjs";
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
  for (const cat of ["dataviz", "spatial", "video_code", "video_promo", "slides_deck", "slides_web", "copy_office"]) {
    assert.ok(ENUMS.category.has(cat), `validator ENUMS.category has ${cat}`);
    assert.ok(CATEGORY_LABEL[cat], `gallery-home CATEGORY_LABEL has ${cat}`);
    assert.ok(CATEGORY_DESC[cat], `gallery-home CATEGORY_DESC has ${cat}`);
    assert.ok(H.CATEGORY[cat], `renderer CATEGORY has ${cat}`);
  }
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
