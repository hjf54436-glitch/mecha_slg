import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const requiredFiles = [
  'dist/index.html',
  'public/art/mars_campaign_map_macro.png',
  'public/art/mecha_shura_realistic.png',
  'public/art/mecha_security_realistic.png',
  'public/art/iron_rust_command_bridge_v2.png',
  'public/audio/mars_campaign_theme.wav',
];

const missing = requiredFiles.filter((file) => !fs.existsSync(path.join(root, file)));
const distAssets = fs.existsSync(path.join(root, 'dist/assets')) ? fs.readdirSync(path.join(root, 'dist/assets')) : [];
if (missing.length > 0 || distAssets.length === 0) {
  console.error('Smoke check failed', { missing, distAssets });
  process.exit(1);
}

console.log(`Smoke check passed. ${requiredFiles.length} key files and ${distAssets.length} build assets are present.`);
