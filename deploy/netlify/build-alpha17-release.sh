#!/usr/bin/env bash
set -euo pipefail

source_ref=5890e1f09c4ac3b0fa9e6876e0ffb78ea9d307a8
actual_ref=$(git rev-parse HEAD)
if ! git rev-parse --verify "HEAD^" >/dev/null 2>&1 && [[ "$(git rev-parse --is-shallow-repository)" == true ]]; then
  git fetch --no-tags --deepen=1 origin "$actual_ref"
fi
# The approved runtime must be reachable in the checked-out Git history, even
# when the hosting provider starts from a shallow checkout of the new commit.
if ! git merge-base --is-ancestor "$source_ref" "$actual_ref"; then
  [[ "$(git rev-parse --is-shallow-repository)" == true ]] || { echo 'Approved source is not an ancestor' >&2; exit 1; }
  git fetch --no-tags --deepen=4 origin "$actual_ref"
  git merge-base --is-ancestor "$source_ref" "$actual_ref" || { echo 'Approved source is still unreachable' >&2; exit 1; }
fi
editorial=
ga4=
editorial_ref="$actual_ref"
if git log -1 --format=%B | grep -Fxq P2LRN_NETLIFY_DEPLOY_ALPHA17_GA4_2812; then
  parent=$(git rev-parse HEAD^)
  [[ "$parent" == 4ab49f806d407374ac8efd755b49a1f83b1655a5 ]] || { echo 'Wrong GA4 parent' >&2; exit 1; }
  editorial_ref="$parent"
  editorial="$PWD/deploy/netlify/alpha17-editorial.json"
  ga4="$PWD/deploy/netlify/alpha17-ga4.json"
  node --input-type=module - "$parent" "$ga4" <<'JS'
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const [parent, manifestPath] = process.argv.slice(2);
const {inputs,publishedBase} = JSON.parse(readFileSync(manifestPath,'utf8'));
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
assert.equal(publishedBase,parent);
const allowed=new Set([
  'deploy/netlify/README.md','deploy/netlify/build-site.mjs','deploy/netlify/site-analytics.mjs',
  'deploy/netlify/site/assets/activity-builder/builder.js','deploy/netlify/site/assets/site-analytics/consent.css',
  'deploy/netlify/site/assets/site-analytics/consent.js','deploy/netlify/site/cookies/index.html',
  'deploy/netlify/site/en/cookies/index.html','deploy/netlify/site/privacidad/index.html',
  'deploy/netlify/site/en/privacidad/index.html','deploy/netlify/test/site-analytics.test.mjs',
  'scripts/verify-site-analytics-browser.mjs','deploy/netlify/apply-alpha17-ga4.mjs',
  'deploy/netlify/build-alpha17-release.sh','netlify.toml'
]);
assert.deepEqual(Object.keys(inputs).sort(),[...allowed].sort());
assert.deepEqual(git('diff','--name-only',parent,'HEAD').split('\n').sort(),[...allowed,'deploy/netlify/alpha17-ga4.json'].sort());
for(const [path,oid] of Object.entries(inputs))assert.equal(git('rev-parse','HEAD:'+path),oid,'Unexpected source: '+path);
JS
elif git log -1 --format=%B | grep -Fxq P2LRN_NETLIFY_DEPLOY_ALPHA17_EDITORIAL_2212; then
  parent=$(git rev-parse HEAD^)
  [[ "$parent" == c6069888fab177b3cbb36ce3dfd73a871b47b9ab ]] || { echo 'Wrong editorial parent' >&2; exit 1; }
  editorial="$PWD/deploy/netlify/alpha17-editorial.json"
  node --input-type=module - "$parent" "$editorial" <<'JS'
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const [parent, manifestPath] = process.argv.slice(2);
const {inputs} = JSON.parse(readFileSync(manifestPath, 'utf8'));
const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();
const changed = git('diff', '--name-only', parent, 'HEAD').split('\n').sort();
const expected = ['deploy/netlify/alpha17-editorial.json','deploy/netlify/build-alpha17-release.sh',
  'deploy/netlify/retain-alpha17-history.mjs','netlify.toml',...Object.keys(inputs)].sort();
assert.deepEqual(changed, expected, 'Unexpected editorial source delta');
for (const [path, oid] of Object.entries(inputs)) {
  assert(/^(?:deploy\/netlify\/site\/(?:[\w.-]+\/)*(?:index\.html|[\w.-]+\.webp)|scripts\/verify-site-bilingual\.mjs)$/u.test(path));
  assert.equal(git('rev-parse', 'HEAD:' + path), oid, 'Unexpected source: ' + path);
}
JS
else
  if [[ "$(git rev-parse HEAD^)" != "$source_ref" ]]; then
    echo 'Expected a direct deployment-only commit on the audited alpha.17 source' >&2
    exit 1
  fi
  expected=$'deploy/netlify/alpha17-history.json\ndeploy/netlify/build-alpha17-release.sh\ndeploy/netlify/retain-alpha17-history.mjs\nnetlify.toml'
  if [[ "$(git diff --name-only "$source_ref" HEAD | LC_ALL=C sort)" != "$expected" ]]; then
    echo 'The deployment-only commit contains unexpected product changes' >&2
    exit 1
  fi
fi
root=$PWD
temporary=$(mktemp -d)
trap 'rm -rf -- "$temporary"' EXIT
# A separate local clone gives Go a native .git directory for VCS stamping.
git clone --shared --no-checkout "$root" "$temporary/source"
git -C "$temporary/source" checkout --detach "$source_ref"
if [[ -n "$editorial" ]]; then
  git archive "$editorial_ref" deploy/netlify/site scripts/verify-site-bilingual.mjs |
    tar -xf - -C "$temporary/source"
fi
printf '%s\n' 'Reproduce reviewed build working-tree state' > "$temporary/source/.p2lrn-native-vcs-build"
(
  cd "$temporary/source"
  # Go must see the audited source SHA, not the deployment-only commit.
  # GO_VERSION selects Netlify's binary but was not in the reviewed source manifest.
  env -u GO_VERSION P2LRN_SOURCE_REF="$source_ref" COMMIT_REF="$source_ref" node deploy/netlify/build-site.mjs
)
node deploy/netlify/retain-alpha17-history.mjs "$temporary/source/.netlify-cdn" "$editorial"
if [[ -n "$ga4" ]]; then
  node deploy/netlify/apply-alpha17-ga4.mjs "$temporary/source/.netlify-cdn" "$ga4"
fi
test ! -e .netlify-cdn || mv .netlify-cdn "$temporary/prior-build"
mv "$temporary/source/.netlify-cdn" .netlify-cdn
if [[ -d "$temporary/prior-build" ]]; then rm -rf -- "$temporary/prior-build"; fi
node -e 'const fs=require("node:fs"); const file=".netlify-cdn/deployment-verification.json"; const d=JSON.parse(fs.readFileSync(file,"utf8")); d.deployCommit=process.argv[1]; if(process.argv[2])d.websiteAnalytics={provider:"GA4",measurementId:"G-K8R3XRWJ85",consentRequired:true}; fs.writeFileSync(file,JSON.stringify(d,null,2)+"\n");' "$actual_ref" "$ga4"
