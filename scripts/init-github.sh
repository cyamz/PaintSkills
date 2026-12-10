#!/usr/bin/env bash
set -euo pipefail

REPO_NAME="${1:-PaintSkills}"
VISIBILITY="${2:-public}" # public or private

echo ">>> [1/4] Checking local Node.js tests..."
if command -v node >/dev/null 2>&1; then
  npm test
  npm run gallery
else
  echo "Warning: node not found in PATH, skipping local test check."
fi

echo ">>> [2/4] Initializing Git repository..."
if [ ! -d ".git" ]; then
  git init -b main
fi
git add .
git commit -m "feat: initial release of PaintSkills v1.0 (CLI + Agent Skill + Gallery)" || true

echo ">>> [3/4] Creating GitHub repository via GitHub CLI (gh)..."
if command -v gh >/dev/null 2>&1; then
  gh repo create "$REPO_NAME" --"$VISIBILITY" --source=. --remote=origin --push
  echo ">>> [4/4] Done! Enable GitHub Pages (Source: GitHub Actions) in your repo Settings."
else
  echo "GitHub CLI (gh) not found. Please create an empty repo named '$REPO_NAME' on GitHub, then run:"
  echo "  git remote add origin https://github.com/<your-username>/$REPO_NAME.git"
  echo "  git push -u origin main"
fi
