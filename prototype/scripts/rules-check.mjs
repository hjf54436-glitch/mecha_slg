import fs from 'node:fs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const types = read('src/types.ts');
const battle = read('src/engine/hexBattle.ts');
const world = read('src/data/world.ts');
const glyph = read('src/components/NodeModelGlyph.tsx');
const strategic = read('src/engine/strategicEngine.ts');

const requiredObjectives = ['assault', 'defense', 'intercept', 'salvage', 'capture', 'escort'];
for (const objective of requiredObjectives) {
  if (!types.includes(`'${objective}'`)) throw new Error(`Missing battle objective: ${objective}`);
  if (!battle.includes(`state.objective === '${objective}'`) && objective !== 'assault' && objective !== 'salvage') {
    throw new Error(`Missing manual objective resolver: ${objective}`);
  }
}

const eventCount = (world.match(/evt_[a-z0-9_]+:\s*\{/g) ?? []).length;
if (eventCount < 12) throw new Error(`Story event deck is too small: ${eventCount}`);

const assetPaths = [...glyph.matchAll(/'\/art\/([^']+)'/g)].map((m) => m[1]);
if (new Set(assetPaths).size < 5) throw new Error('Node landmark assets are not sufficiently distinct');
if (!strategic.includes('milestone:first_capture') || !strategic.includes('milestone:frontline_defense')) {
  throw new Error('Campaign milestone gates are missing');
}

console.log(`Rules check passed. ${requiredObjectives.length} objectives, ${eventCount} story events, ${new Set(assetPaths).size} landmark assets.`);
