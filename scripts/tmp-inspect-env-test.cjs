// Temporary: inspect .env.test identity fields without printing credentials.
const fs = require('fs');
const lines = fs.readFileSync('.env.test', 'utf8').split(/\r?\n/);
const env = {};
for (const l of lines) {
  const m = l.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  env[m[1]] = v;
}
const u = new URL(env.CATALOG_TEST_DATABASE_URL);
console.log('pooled host:', u.hostname);
console.log('db path:', u.pathname);
console.log('search:', u.search);
console.log('user set:', !!u.username, 'password set:', !!u.password);
console.log('project:', env.CATALOG_TEST_NEON_PROJECT_ID);
console.log('test branch:', env.CATALOG_TEST_NEON_BRANCH_ID, '/', env.CATALOG_TEST_NEON_BRANCH_NAME);
console.log('prod branch:', env.CATALOG_PRODUCTION_NEON_BRANCH_ID, '/', env.CATALOG_PRODUCTION_NEON_BRANCH_NAME);
console.log('db name key:', env.CATALOG_TEST_NEON_DATABASE_NAME);
console.log('fixture:', env.CATALOG_WORKBOOK_FIXTURE);
console.log('fixture exists:', fs.existsSync(env.CATALOG_WORKBOOK_FIXTURE || ''));
console.log('api key present:', !!env.NEON_API_KEY);
console.log('direct url key present:', 'CATALOG_TEST_DIRECT_URL' in env);
