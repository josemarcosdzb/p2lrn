#!/usr/bin/env bash
set -euo pipefail

source_ref=5890e1f09c4ac3b0fa9e6876e0ffb78ea9d307a8
actual_ref=$(git rev-parse HEAD)
if ! git rev-parse --verify "HEAD^" >/dev/null 2>&1 && [[ "$(git rev-parse --is-shallow-repository)" == true ]]; then
  git fetch --no-tags --deepen=1 origin "$actual_ref"
fi
if [[ "$(git rev-parse HEAD^)" != "$source_ref" ]]; then
  echo 'Expected a direct deployment-only commit on the audited alpha.17 source' >&2
  exit 1
fi
expected=$'deploy/netlify/alpha17-history.json\ndeploy/netlify/build-alpha17-release.sh\ndeploy/netlify/retain-alpha17-history.mjs\nnetlify.toml'
if [[ "$(git diff --name-only "$source_ref" HEAD | LC_ALL=C sort)" != "$expected" ]]; then
  echo 'The deployment-only commit contains unexpected product changes' >&2
  exit 1
fi
root=$PWD
temporary=$(mktemp -d)
trap 'rm -rf -- "$temporary"' EXIT
# A separate local clone gives Go a native .git directory for VCS stamping.
git clone --shared --no-checkout "$root" "$temporary/source"
git -C "$temporary/source" checkout --detach "$source_ref"
printf '%s\n' 'Reproduce reviewed build working-tree state' > "$temporary/source/.p2lrn-native-vcs-build"
(
  cd "$temporary/source"
  # Go must see the audited source SHA, not the deployment-only commit.
  # GO_VERSION selects Netlify's binary but was not in the reviewed source manifest.
  env -u GO_VERSION P2LRN_SOURCE_REF="$source_ref" COMMIT_REF="$source_ref" node deploy/netlify/build-site.mjs
)
node deploy/netlify/retain-alpha17-history.mjs "$temporary/source/.netlify-cdn"
test ! -e .netlify-cdn || mv .netlify-cdn "$temporary/prior-build"
mv "$temporary/source/.netlify-cdn" .netlify-cdn
if [[ -d "$temporary/prior-build" ]]; then rm -rf -- "$temporary/prior-build"; fi
node -e 'const fs=require("node:fs"); const file=".netlify-cdn/deployment-verification.json"; const d=JSON.parse(fs.readFileSync(file,"utf8")); d.deployCommit=process.argv[1]; fs.writeFileSync(file,JSON.stringify(d,null,2)+"\n");' "$actual_ref"
