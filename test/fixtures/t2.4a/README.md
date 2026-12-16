# T2.4a 夹具 · 画廊首页

| 目录 | 来源 | 用途 |
| :--- | :--- | :--- |
| `with-hero/` | `test/fixtures/t2.4c/v11-skill` 的原样拷贝 | v1.1：`hero_preview` 封面（`media/hero.png` 是 70 字节的 1×1 占位图：校验和不对，Chrome 仍把它解码成一张透明小图，所以页面上看到的是封面下面那层中性线框）、两套模板、两个实战案例 |
| `lean/` | 由 `test/fixtures/t2.1/audit/skill-ir.json` 删掉 `presets` 派生 | v1.1：零依赖（`verdict.setup.tier = zero_dep`）、没有实战、没有模板；`audit_critique` / `critique` |

两份 `validate` 都是 0 error（各 1 条 warning）。由仓库外脚本一次性生成后提交。
