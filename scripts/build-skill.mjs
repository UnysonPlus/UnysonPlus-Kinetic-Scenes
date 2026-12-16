// Builds the Kinetic Scenes skill from the Studio's own code, so it never goes out of date: the preset list
// (catalogue), the motion rules the Studio's AI follows, the built-in styles and sounds, plus the hand-kept
// scene-format reference and workflow (skill-src/). Written to apps/studio/public/skill/ (published at
// https://kinetic-scenes.unysonplus.com/skill/) and, when the AI Dev Kit sits beside this repository, copied
// into it (UnysonPlus-AI-Dev-Kit/skills/kinetic-scenes) for agents working on the user's computer.
//   node scripts/build-skill.mjs
import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'apps/studio/public/skill');
const version = JSON.parse(readFileSync(join(root, 'apps/studio/package.json'), 'utf8')).version;

// Bundle the pieces of the Studio the skill describes into one module this script can import.
const entry = join(tmpdir(), `upw-skill-entry-${process.pid}.ts`);
writeFileSync(entry, `
export { PRESET_CATALOG, CATEGORY_LABELS } from ${JSON.stringify(join(root, 'packages/player/src/presets/catalog.ts'))};
export { SFX_CATALOG } from ${JSON.stringify(join(root, 'packages/player/src/sfx.ts'))};
export { MOTION_RULES } from ${JSON.stringify(join(root, 'apps/studio/src/lib/motionRules.ts'))};
export { BUILT_IN_STYLES, styleBrief } from ${JSON.stringify(join(root, 'apps/studio/src/lib/styles.ts'))};
export { OUTLINE_GUIDE } from ${JSON.stringify(join(root, 'apps/studio/src/lib/chatPrompt.ts'))};
`);
const bundled = join(tmpdir(), `upw-skill-${process.pid}.mjs`);
await build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', outfile: bundled, logLevel: 'error', absWorkingDir: join(root, 'apps/studio') });
const m = await import(pathToFileURL(bundled).href);
rmSync(entry); rmSync(bundled);

const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const fieldText = (f) => {
  if (f.type === 'select') return `\`${f.key}\`: ${f.options.map((o) => `\`${o.value}\``).join(' / ')}`;
  if (f.type === 'number') return `\`${f.key}\`: number${f.min !== undefined ? ` ${f.min} to ${f.max ?? '…'}` : ''}${f.unit ? ` ${f.unit}` : ''}`;
  if (f.type === 'layer') return `\`${f.key}\`: a layer id`;
  return `\`${f.key}\`: ${f.type === 'longtext' ? 'text' : f.type}`;
};

// presets.md
const byCat = {};
for (const p of m.PRESET_CATALOG) (byCat[p.category] ??= []).push(p);
let presets = `# Presets\n\nGenerated from the Studio ${version}. A clip names one of these in \`preset\` and may set the listed \`params\`; a preset\nonly works on the layer types it applies to. Presets marked *not for AI* are left out of what an AI should use.\n`;
for (const [cat, list] of Object.entries(byCat)) {
  presets += `\n## ${m.CATEGORY_LABELS[cat] ?? cat}\n\n| id | what it does | applies to | default length | settings |\n| --- | --- | --- | --- | --- |\n`;
  for (const p of list) {
    presets += `| \`${p.id}\`${p.aiExcluded ? ' *(not for AI)*' : ''} | **${esc(p.label)}.** ${esc(p.description)} | ${p.appliesTo.join(', ')} | ${p.defaultDuration} s | ${p.fields.map(fieldText).map(esc).join('; ') || '(none)'} |\n`;
  }
}

// sounds.md
let sounds = `# Built-in sounds\n\nUse them as a clip's \`sound\` ({ "name": "<id>", "at": "start" | "end" }) or as an audio clip (\`"src": "sfx:<id>"\`).\nThey are synthesised by the player: nothing to download.\n\n| id | length | what it is |\n| --- | --- | --- |\n`;
for (const s of m.SFX_CATALOG) sounds += `| \`${s.id}\` | ${s.length} s | ${esc(s.description)} |\n`;

// styles.md
let styles = `# Styles\n\nThe built-in looks. A request may name one; follow its colours, fonts and motion.\n`;
for (const st of m.BUILT_IN_STYLES) styles += `\n## ${st.name}\n\n${m.styleBrief(st)}\n`;

const rules = `# Motion rules\n\nThe rules the Studio's own AI follows (Studio ${version}).\n\n\`\`\`text\n${m.MOTION_RULES}\n\`\`\`\n`;

// outline.md: the short way, for a chat AI with no tools. The same text the start box copies.
const outline = `# The outline: a video from a few lines\n\nThe format for an AI in a chat (ChatGPT, Gemini, Claude or any other) with no tools: a small JSON object that Kinetic Scenes\n(Studio ${version}) designs, animates and opens by itself. For full control over every layer, write\n[the whole scene file](scene-format.md) instead.\n\n\`\`\`text\n${m.OUTLINE_GUIDE}\n\`\`\`\n`;

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'reference'), { recursive: true });
writeFileSync(join(out, 'SKILL.md'), readFileSync(join(root, 'skill-src/SKILL.md'), 'utf8').replace(/\{\{VERSION\}\}/g, version));
writeFileSync(join(out, 'reference/scene-format.md'), readFileSync(join(root, 'skill-src/scene-format.md'), 'utf8'));
writeFileSync(join(out, 'reference/outline.md'), outline);
writeFileSync(join(out, 'reference/presets.md'), presets);
writeFileSync(join(out, 'reference/motion-rules.md'), rules);
writeFileSync(join(out, 'reference/sounds.md'), sounds);
writeFileSync(join(out, 'reference/styles.md'), styles);
// A page for people, and plain links for AIs.
const files = ['SKILL.md', 'reference/outline.md', 'reference/scene-format.md', 'reference/presets.md', 'reference/motion-rules.md', 'reference/styles.md', 'reference/sounds.md'];
writeFileSync(join(out, 'index.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kinetic Scenes skill</title>
<style>body{font:16px/1.6 system-ui,sans-serif;max-width:46rem;margin:3rem auto;padding:0 1rem;color:#1f2933}code{background:#f2f4f7;padding:.1em .3em;border-radius:4px}</style></head><body>
<h1>The Kinetic Scenes skill</h1>
<p>Everything an AI needs to make good scenes for Unyson+ Kinetic Scenes, generated from the Studio's own code (version ${version}). Point your AI at this page, or at <a href="SKILL.md">SKILL.md</a>.</p>
<ul>${files.map((f) => `<li><a href="${f}">${f}</a></li>`).join('')}</ul>
<p>In the AI Dev Kit, the same files are in <code>skills/kinetic-scenes</code>.</p></body></html>`);
// llms.txt: what an AI answering a question about Kinetic Scenes (or asked to make a scene) needs first: what it is,
// the two ways to use it from an AI (a chat with no tools, or an agent through the AI Dev Kit), and where the rest is.
const LLMS = [
  '# Unyson+ Kinetic Scenes',
  '',
  '> A free motion-graphics and video animation maker that runs in the browser: website heroes, explainer videos, product tours and social reels, built from ready-made presets on a timeline and exported as plain HTML for a website or as an MP4 video. No account and no install. Scenes are JSON data, so an AI can write them.',
  '',
  '- App: https://kinetic-scenes.unysonplus.com/ (works best on a computer; on a phone you can look around and play scenes)',
  '- **For AIs: how to write a video for it:** https://docs.unysonplus.com/kinetic-scenes/for-ai',
  '- Manual: https://docs.unysonplus.com/kinetic-scenes/',
  '- Everything it can do, with prompts to try: https://docs.unysonplus.com/kinetic-scenes/start-screen#what-kinetic-scenes-can-do',
  '- Free AI Dev Kit (connects Claude Code, Codex or Cursor; adds voice-overs, footage, pictures, checks and video export on your computer): https://github.com/UnysonPlus/UnysonPlus-AI-Dev-Kit',
  '- Made by Unyson+ (free WordPress framework): https://www.unysonplus.com/',
  '',
  '## Making a scene from a chat (no tools)',
  '',
  'Write an **outline**: a small JSON object with a list of beats. The app designs and animates it. Everything you need is here:',
  '',
  m.OUTLINE_GUIDE,
  '',
  'For full control over every layer and move, write the whole scene file instead (reference/scene-format.md and reference/presets.md below). The app opens both the same way: the start box, File > Open, or pasted over the text in the Scene file tab. Problems are listed for you to fix.',
  '',
  '## Making a scene as an agent (with tools)',
  '',
  'With the AI Dev Kit running, the kinetic-scenes MCP server gives the tools: scene_guide, scene_check, scene_stills, project_save (a preview link), voice_over, stock_search, image_cutout, scene_render and more. `studio-cli connect` registers them with Claude Code, Codex and Cursor.',
  '',
  '## Skill (the scene format, presets, styles and sounds, generated from the app\u2019s own code)',
  '',
  ...files.map((f) => `- [${f}](https://kinetic-scenes.unysonplus.com/skill/${f})`),
  '',
];
writeFileSync(join(root, 'apps/studio/public/llms.txt'), LLMS.join('\n'));

// The kit builds outlines too (from-beats, scene_from_beats): its studio-beats.mjs is this repository's outline.ts with
// the types taken out, so the Studio and the kit always make the same video from the same outline.
const kitBeats = join(process.env.UPW_KIT_DIR || resolve(root, '../../UnysonPlus-AI-Dev-Kit'), 'assembled/UnysonPlus-Capture-Service/tools/design-capture/studio-beats.mjs');
if (existsSync(kitBeats)) {
  const ts = (await import('typescript')).default;
  const js = ts.transpileModule(readFileSync(join(root, 'apps/studio/src/lib/outline.ts'), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  const [licence, ...rest] = js.split(/\r?\n/);
  writeFileSync(kitBeats, [licence, '// GENERATED from apps/studio/src/lib/outline.ts (Kinetic Scenes) by its scripts/build-skill.mjs. Change it there.', ...rest].join('\n'));
  console.log(`outline: written to ${kitBeats}`);
}

// The AI Dev Kit beside this repository gets a copy (Github Repository/<this> → ../../UnysonPlus-AI-Dev-Kit).
const kit = process.env.UPW_KIT_DIR || resolve(root, '../../UnysonPlus-AI-Dev-Kit');
if (existsSync(join(kit, 'kit-manifest.json'))) {
  const dest = join(kit, 'skills/kinetic-scenes');
  rmSync(dest, { recursive: true, force: true });
  cpSync(out, dest, { recursive: true, filter: (p) => !p.endsWith('index.html') });
  console.log(`skill: copied to ${dest}`);
}
console.log(`skill: ${m.PRESET_CATALOG.length} presets, ${m.SFX_CATALOG.length} sounds, ${m.BUILT_IN_STYLES.length} styles → ${out}`);
