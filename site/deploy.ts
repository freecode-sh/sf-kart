/**
 * Deploys the game to freecode's Worker (site/wrangler.jsonc): uploads the deploy copy of the data if
 * the CDN lacks any of it (tools/uploadData.ts), builds the app to load it from there with the online
 * leaderboard on, then deploys the Worker with dist/. When the rules change, deploy the API first
 * (api/deploy.ts): it refuses runs raced under other rules as stale.
 *
 * Usage: npx tsx site/deploy.ts [--dry-run]
 */

import { execFileSync } from 'node:child_process';

const dry = process.argv.includes('--dry-run');
const run = (command: string, args: string[], env: NodeJS.ProcessEnv = process.env) => execFileSync(command, args, { stdio: 'inherit', env });

run('npx', ['tsx', 'tools/uploadData.ts', ...(dry ? [] : ['--apply'])]);
run('npm', ['run', 'build'], { ...process.env, SFK_DATA_BASE: 'https://cdn.freecode.sh/sf-kart', SFK_API: 'https://sfkart-api.freecode.sh' });
run('npx', ['wrangler', 'deploy', '-c', 'site/wrangler.jsonc', ...(dry ? ['--dry-run'] : [])]);
