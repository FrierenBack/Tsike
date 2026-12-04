// The ONLY place the app version lives is "version" in package.json (the app reads it via app.getVersion()).
// This guard stops a build whose git tag does not match it - the exact mistake that produced a "v2.2.0" release
// that still said 2.1.0 inside. Runs automatically before `npm run dist`; in CI it compares with the tag name.
const v = require('./package.json').version;
const tag = (process.env.GITHUB_REF_TYPE === 'tag' ? process.env.GITHUB_REF_NAME : process.env.TSIKE_TAG || '').replace(/^v/i, '');
if (!/^\d+\.\d+\.\d+$/.test(v)) { console.error('package.json version is not x.y.z: ' + v); process.exit(1); }
if (tag && tag !== v) { console.error(`Tag v${tag} does not match package.json version ${v}. Bump "version" in package.json, commit, and re-tag.`); process.exit(1); }
console.log('Building Tsike! version ' + v);
