import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

/**
 * 读取 design 站点的构建产物 data/skills.js。
 * 该文件会执行 `window.ATLAS_DATA = {...}`，这里用一个受控 window 对象承接。
 *
 * @param {string} designRoot design 仓库根目录
 * @returns {Promise<object>} ATLAS_DATA
 * @author cy
 * @since 1.0.0
 */
export async function loadDesignData(designRoot) {
  const file = resolve(designRoot, "data", "skills.js");
  const code = await readFile(file, "utf-8");
  const win = {};
  // eslint-disable-next-line no-new-func
  new Function("window", code)(win);
  if (!win.ATLAS_DATA) throw new Error(`No ATLAS_DATA found in ${file}`);
  return win.ATLAS_DATA;
}

/**
 * 展平分组下的所有技能。
 *
 * @param {object} data ATLAS_DATA
 * @returns {Array<object>} 技能数组
 * @author cy
 * @since 1.0.0
 */
export function flattenSkills(data) {
  return (data.groups || []).flatMap((g) => (g.skills || []).map((s) => ({ ...s, groupTitle: g.title })));
}

/**
 * 按 id 或 slug 查找 design 技能。
 *
 * @param {object} data ATLAS_DATA
 * @param {string} key 技能 id 或 slug
 * @returns {object|null} 技能
 * @author cy
 * @since 1.0.0
 */
export function findDesignSkill(data, key) {
  return flattenSkills(data).find((s) => s.id === key || s.slug === key) || null;
}

/**
 * 把 design 技能数据合并进已有 IR，保留手写的 flow / catalog / overview 主体。
 * 只补充导入字段，不覆盖人工精修的内容。
 *
 * @param {object} ir 现有 skill-ir
 * @param {object} skill design 技能
 * @param {object} data ATLAS_DATA
 * @returns {object} 新 IR（不修改入参）
 * @author cy
 * @since 1.0.0
 */
export function enrichIr(ir, skill, data) {
  const out = structuredClone(ir);
  const guide = skill.guide || {};

  out.meta = out.meta || {};
  Object.assign(out.meta, {
    summary: skill.summary || out.meta.summary || "",
    install: skill.install || "",
    url: skill.url || "",
    gh: skill.gh || "",
    owner: skill.owner || "",
    group: skill.group || "",
    tier: skill.tier || "",
    installs: skill.installs || 0,
    installs_text: skill.installsText || "",
    tags: skill.tags || [],
    labels: skill.labels || [],
    source: skill.source || "",
    snapshot_date: data.meta?.snapshotDate || "",
  });
  if (!out.meta.repo_url && skill.gh) out.meta.repo_url = skill.gh;

  out.overview = out.overview || {};
  // design's guide text is technical reference material. It only fills fields the
  // hand-written IR left empty; it must never replace a plain-language summary that was
  // already written for readers (Ground Rule: Plain Language First).
  const fillIfEmpty = (key, value) => {
    const current = out.overview[key];
    const isEmpty = current === undefined || current === null || current === "" || (Array.isArray(current) && !current.length);
    if (isEmpty && value) out.overview[key] = value;
  };
  fillIfEmpty("lead", guide.lead);
  fillIfEmpty("how_it_works", Array.isArray(guide.howItWorks) && guide.howItWorks.length ? guide.howItWorks : null);
  fillIfEmpty("deps", guide.deps);
  fillIfEmpty("when_to_use", Array.isArray(skill.whenToUse) && skill.whenToUse.length ? skill.whenToUse : null);
  fillIfEmpty("not_for", Array.isArray(guide.notFor) && guide.notFor.length ? guide.notFor : null);
  fillIfEmpty("quotes", Array.isArray(guide.quotes) && guide.quotes.length ? guide.quotes : null);
  // Keep the full design guide beside the IR for cross-checking against the target
  // Skill's own SKILL.md (design's notes can be outdated). Not rendered.
  out.design_guide = {
    lead: guide.lead || "",
    how_it_works: guide.howItWorks || [],
    deps: guide.deps || "",
    when_to_use: skill.whenToUse || [],
    not_for: guide.notFor || [],
    quotes: guide.quotes || [],
  };

  if (skill.doc && skill.doc.html) {
    out.doc = {
      title: skill.doc.title || "",
      description: skill.doc.description || "",
      fetched_at: skill.doc.fetchedAt || "",
      html: skill.doc.html,
    };
  }

  out.related = skill.related || [];
  out.forks = skill.forks || [];

  out.disclosure = out.disclosure || {};
  out.disclosure.imported_from = {
    source: "design",
    skill_id: skill.id,
    group: skill.group,
    note: out.doc
      ? "本页原文来自 design 的 skills.sh 缓存（HTML），用于展示而非行级溯源；flow/catalog 由人工或 AI 依据原文整理。"
      : "未导入 SKILL.md 原文，仅使用 design 的结构化摘要。",
  };

  return out;
}

/**
 * 从 design 的 example 生成 PaintSkills 真实案例块。
 *
 * @param {object} skill design 技能
 * @returns {object|null} live-case.real
 * @author cy
 * @since 1.0.0
 */
export function buildRealCase(skill, snapshotDate = "") {
  const ex = skill.example;
  if (!ex) return null;
  return {
    title: `${skill.name} · 真实案例`,
    brief: ex.brief || "",
    basis: ex.basis || [],
    notes: ex.notes || "",
    limits: ex.limits || "",
    prompts: ex.prompts || (ex.prompt ? [ex.prompt] : []),
    medium: ex.medium || (ex.html ? "html" : "image"),
    html: ex.html || "",
    images: ex.images || [],
    files: ex.files || [],
    source: {
      label: `design/${skill.source || ""}`,
      snapshot_date: snapshotDate,
    },
  };
}

/**
 * 读取现有 IR / live-case，导入 design 数据后写回指定目录。
 *
 * @param {object} options 配置
 * @param {string} options.irPath 现有 skill-ir.json
 * @param {string|null} options.casePath 现有 live-case.json
 * @param {string} options.designRoot design 仓库根目录
 * @param {string} [options.id] 覆盖技能 id（默认取 IR meta.id）
 * @param {string} [options.outDir] 输出目录（默认覆盖原文件所在目录）
 * @returns {Promise<object>} 结果
 * @author cy
 * @since 1.0.0
 */
export async function importDesignSkill({ irPath, casePath = null, designRoot, id = null, outDir = null }) {
  const ir = JSON.parse(await readFile(irPath, "utf-8"));
  const key = id || ir.meta?.id;
  if (!key) throw new Error("Missing skill id: pass --id or set meta.id in the IR.");

  const data = await loadDesignData(designRoot);
  const skill = findDesignSkill(data, key);
  if (!skill) throw new Error(`Skill "${key}" not found in ${join(designRoot, "data", "skills.js")}`);

  const enriched = enrichIr(ir, skill, data);
  const real = buildRealCase(skill, data.meta?.snapshotDate || "");

  const targetDir = outDir ? resolve(outDir) : dirname(resolve(irPath));
  await mkdir(targetDir, { recursive: true });

  const outIrPath = resolve(targetDir, "skill-ir.json");
  await writeFile(outIrPath, `${JSON.stringify(enriched, null, 2)}\n`, "utf-8");

  let outCasePath = null;
  if (real || casePath) {
    const baseCase = casePath ? JSON.parse(await readFile(casePath, "utf-8")) : { schema_version: "1.0" };
    if (real) baseCase.real = real;
    outCasePath = resolve(targetDir, "live-case.json");
    await writeFile(outCasePath, `${JSON.stringify(baseCase, null, 2)}\n`, "utf-8");
  }

  return {
    skill,
    irPath: outIrPath,
    casePath: outCasePath,
    hasRealCase: Boolean(real),
    docBytes: enriched.doc?.html?.length || 0,
  };
}
