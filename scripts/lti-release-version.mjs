import assert from 'node:assert/strict';

// An alpha hotfix may add a numeric revision without changing runtime pins.
export function assertLtiReleaseVersion(ltiVersion,runtimeVersion){
 const revision=ltiVersion.slice(runtimeVersion.length);
 const hotfix=/^\d+\.\d+\.\d+-alpha\.\d+$/u.test(runtimeVersion)&&
  ltiVersion.startsWith(runtimeVersion)&&/^\.[1-9]\d*$/u.test(revision);
 assert.ok(ltiVersion===runtimeVersion||hotfix,'LTI Provider release version differs from runtime and is not an alpha hotfix');
}
