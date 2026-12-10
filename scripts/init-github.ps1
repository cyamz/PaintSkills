param(
  [string]$RepoName = "PaintSkills",
  [ValidateSet("public", "private")]
  [string]$Visibility = "public"
)

$ErrorActionPreference = "Stop"

Write-Host ">>> [1/4] Running local Node.js test suite & gallery check..."
if (Get-Command node -ErrorAction SilentlyContinue) {
  npm test
  npm run gallery
} else {
  Write-Warning "Node.js not found in PATH; skipping local tests."
}

Write-Host ">>> [2/4] Initializing Git repository..."
if (-not (Test-Path ".git")) {
  git init -b main
}
git add .
git commit -m "feat: initial release of PaintSkills v1.0 (CLI + Agent Skill + Gallery)"

Write-Host ">>> [3/4] Creating GitHub repository via gh CLI..."
if (Get-Command gh -ErrorAction SilentlyContinue) {
  gh repo create $RepoName "--$Visibility" --source=. --remote=origin --push
  Write-Host ">>> [4/4] Done! Open Repo Settings -> Pages -> Source: GitHub Actions to publish your Gallery."
} else {
  Write-Host "GitHub CLI (gh) not found. Create an empty repo '$RepoName' on GitHub, then run:"
  Write-Host "  git remote add origin https://github.com/<your-username>/$RepoName.git"
  Write-Host "  git push -u origin main"
}
