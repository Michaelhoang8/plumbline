#!/usr/bin/env bash
# Build the RealWorld Angular frontend at its pinned commit into subjects/angular/dist.
#
# Only the Angular build packages are installed (its unit-test and lint tooling are
# not needed to build it), the shared theme comes from the spec repo at its pinned
# commit (normally a git submodule), and the development configuration is used,
# which skips inlining web fonts from Google at build time.
set -euo pipefail
cd "$(dirname "$0")/.."
tools/backend.sh fetch angular
spec=$(node -p "require('./subjects.json').spec.commit")
rm -rf subjects/angular/realworld && mkdir -p subjects/angular/realworld
git -C subjects/angular/realworld init -q
git -C subjects/angular/realworld fetch -q --depth 1 https://github.com/realworld-apps/realworld "$spec"
git -C subjects/angular/realworld checkout -q FETCH_HEAD
cd subjects/angular
node -e '
const fs = require("fs"); const p = JSON.parse(fs.readFileSync("package.json"));
const keep = new Set(["@angular/build", "@angular/cli", "@angular/compiler-cli", "typescript", "@types/marked"]);
p.devDependencies = Object.fromEntries(Object.entries(p.devDependencies).filter(([k]) => keep.has(k)));
p.scripts = { ng: "ng", build: "ng build" }; delete p["lint-staged"];
fs.writeFileSync("package.json", JSON.stringify(p, null, 2));'
npm install --no-audit --no-fund
npx ng build --configuration development
echo "frontend built: subjects/angular/dist/angular-conduit/browser"
