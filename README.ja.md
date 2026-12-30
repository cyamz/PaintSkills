<h1 align="center">PaintSkills</h1>

<p align="center">
  <strong>Agent Skill + ゼロ依存コンパイラ：任意の <code>SKILL.md</code> ディレクトリをマルチタブのオフライン解説ページ・独立テンプレート図鑑・README SVG カードへ自動生成。</strong>
</p>

<p align="center">
  <a href="./README.md">简体中文</a> · <a href="./README.en.md">English</a> · <strong>日本語</strong>
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-Apache--2.0%20%2B%20Attribution-blue.svg" alt="License: Apache-2.0 with Attribution" /></a>
  <img src="https://img.shields.io/badge/Node.js-18%2B%20Zero%20Deps-brightgreen.svg" alt="Node.js 18+ Zero Runtime Dependencies" />
  <a href="https://skills.sh/cyamz/PaintSkills/paintskills"><img src="https://img.shields.io/badge/skills.sh-npx%20skills%20add-orange.svg" alt="Install via skills.sh" /></a>
</p>

`PaintSkills` は**ランタイム依存ゼロの Node.js 18+ CLI コンパイラ**であり、Claude Code / Cursor / Codex / Antigravity でそのまま使える**オープンソース Agent Skill** です。AI が対象の Skill ディレクトリを読み取って構造化 JSON を出力すると、ローカルエンジンがオフライン単一 HTML ガイド（`index.html`）、12 件超のテンプレート向けの独立図鑑ページ（`templates.html`）、および 1200×520 の静的 SVG カード（`card.svg`）を決定論的にビルドします。

---

## ビジュアルギャラリー

### 4 種類のテーマ × 4 種類の巡回マスコット（暖紙 / 深空 / ブループリント / スイス）

![PaintSkills 4 Themes and 4 Patrol Mascots](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-themes-4grid.png)

### 実戦ケースステージ：Before / After とマルチバリアント比較

| Before / After ステージ：通常生成 vs Skill 適用後 | マルチバリアントステージ：3 方向の並列比較 |
| :---: | :---: |
| ![Before and After Live Case Stage](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-live-case-before-after.png) | ![Multi-Variant Live Case Stage](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-live-case-variants.png) |

### 独立テンプレート図鑑（`templates.html`）とインタラクティブ実行フロー

| 独立フルページ図鑑（12 件超で自動出力・検索＆プロンプトコピー対応） | IPO フローキャンバス（拡大縮小・リトライ閉ループ・4 マスコット切替） |
| :---: | :---: |
| ![Standalone Templates Catalog](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-templates-standalone.png) | ![Interactive Flow Studio](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-flow-mascots-dark.png) |

### 概要・5 軸評価と原文参照つきルール一覧

| 概要カード＋事実に基づく 5 軸判定バー | 重要度別ルール一覧＋行番号付きソースドロワー |
| :---: | :---: |
| ![Overview and Five-Dimension Verdict](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-overview-verdict.png) | ![Rulebook with Source Drawer](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-rules-drawer-blueprint.png) |

### README 用ベクターカード（`card.svg`）

![PaintSkills README Card Preview](./examples/paintskills/card.svg)

---

## 生成ページとタブ構成

| 出力ファイル | 内容と自動出力条件 |
| :--- | :--- |
| **`index.html`（メイン解説ページ）** | **5 つの基本タブ**：概要（**9 種の能力アーキタイプ**に応じ事前チェックやサブスキル案内を自動表示）、実行フロー（IPO キャンバス・`正常 → 違反検知 → 範囲外` 順シナリオ・4 種マスコット）、ルール一覧（重要度フィルタ＋原文ドロワー）、実戦ケース（既定オフでトークン節約；有効時は「結果 / 要件 / 過程」の 3 サブタブに分離）、未検証事項（権限・ファイル別トークン内訳）。 |
| **第 6 タブ「テンプレート図鑑」（任意）** | テーマ・レイアウト・サブコマンドを **4 件以上**持つ Skill で自動的に有効化され、色見本やコマンド一覧を表示します。 |
| **`templates.html`（独立図鑑ページ）** | テンプレートやコマンドが **12 件を超える**場合、専用フルページ検索図鑑として自動分離出力されます。 |
| **`card.svg`（README カード）** | リポジトリの README にそのまま貼れる 1200×520 の静的 SVG カードを同時生成します。 |

---

## Agent Skill としてのインストール

[skills.sh](https://skills.sh/cyamz/PaintSkills/paintskills) 経由で 1 コマンド導入できます：

```bash
# PaintSkills をグローバルインストール
npx skills add cyamz/PaintSkills -g -y

# インストール不要で CLI を直接実行（Node.js 18+）
npx --yes github:cyamz/PaintSkills --help
```

または本リポジトリの `skill/` を Agent の Skills ディレクトリ（例：`~/.claude/skills/paintskills`）へ配置し、Agent に次のように指示します：

* **省トークン標準モード**：`PaintSkills で ./path/to/my-skill をオフライン解説ページと README カードにして`
* **実戦ケース付きモード（`--with-case`）**：`PaintSkills で ./path/to/my-skill を --with-case 付きで解析し、実例比較を含めて`

---

## ローカル CLI クイックスタート（Node.js 18+・ゼロ依存）

```bash
# 1. Skill ディレクトリを静的スキャン
node ./bin/paintskills.mjs scan ./skill -o ./.paintskills

# 2. G1–G7 Fail-Closed 検証を実行
node ./bin/paintskills.mjs validate ./.paintskills/skill-ir.json \
  --manifest ./.paintskills/scan-manifest.json \
  --evidence ./.paintskills --audit-rules
npm run validate:self

# 3. 単一ファイルオフライン HTML と README SVG カードをビルド
node ./bin/paintskills.mjs build ./examples/paintskills/skill-ir.json \
  --out ./dist/paintskills.html \
  --card ./dist/paintskills-card.svg
npm run build:self

# 4. ヘッドレス Chrome / Edge による自動レイアウト監査
node ./bin/paintskills.mjs audit-page ./dist/paintskills.html --out-sheet ./dist/audit-sheet.png

# 5. 単体テスト実行
npm test
```

---

## ライセンスとクレジット表記

本プロジェクトは **[Apache License 2.0](./LICENSE)** および **[NOTICE](./NOTICE)** に基づき公開されています（Apache-2.0 第 4 条(d)）：

> **作者クレジットの明記が必須です**：PaintSkills のコード、Skill 仕様、生成物や紹介記事を利用・引用・改変・再配布する場合は、[NOTICE](./NOTICE) を保持し、原作者 **`cyamz`** とリポジトリ URL（`https://github.com/cyamz/PaintSkills`）を明記してください。
