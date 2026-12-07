// 균형 실험(E-8): 덮어쓸 수치 JSON(파일 경로 또는 문자열)을 data 객체에 얹고 core-econ 봇을 돌려 요약만 찍는다.
// node bench/econ-try.mjs <overrides.json|-> <일수> <출신> [--upgrade] [--build [type]]
// overrides: {recipes:{key:{...}}, markets:{item:{...}}, npc:{id:{...}}, npcRules:{...}, rules:{...}, outside:{pull, importTo}}
import {readFileSync} from 'node:fs';
import {recipes} from '../data/recipes.mjs';
import {coreMarkets, npcShops, npcRules, coreMarketRules, outsideTrade} from '../data/core-economy.mjs';
import {runCoreEcon} from './core-econ.mjs';

const [src = '-', daysArg = '10', origin = 'artisan', ...rest] = process.argv.slice(2);
const o = src === '-' ? {} : JSON.parse(src.trim().startsWith('{') ? src : readFileSync(src, 'utf8'));
for (const [k, v] of Object.entries(o.recipes ?? {})) recipes[k] = {...recipes[k], ...v};
for (const [k, v] of Object.entries(o.markets ?? {})) { const r = coreMarkets.market[k] = {...coreMarkets.market[k], ...v}; r.max = r.base; }
for (const [k, v] of Object.entries(o.npc ?? {})) Object.assign(npcShops[k], v);
Object.assign(npcRules, o.npcRules ?? {});
Object.assign(coreMarketRules, o.rules ?? {});
Object.assign(outsideTrade, o.outside ?? {});
const upgrade = rest.includes('--upgrade'), bi = rest.indexOf('--build');
const build = bi < 0 ? null : rest[bi + 1] && !rest[bi + 1].startsWith('-') ? rest[bi + 1] : origin === 'trader' ? 'paperShop' : {artisan: 'paperShop', tavern: 'brewery', cake: 'riceCake'}[origin];
const r = runCoreEcon(Number(daysArg), {origin, upgrade, build});
const per = r.rows.length > 1 ? Math.round((r.rows.at(-1).player - r.rows[0].player) / (r.rows.length - 1)) : 0;
const spent = r.bought.reduce((n, b) => n + b.cost, 0);
const gain = r.rows.length > 1 ? Math.round((r.rows.at(-1).player + spent - r.rows[0].player) / (r.rows.length - 1)) : 0;
const at = f => r.bought.find(f)?.t ?? '-';
const keys = ['paper', 'thickPaper', 'liquor', 'clearWine', 'soju', 'riceCake', 'jeolpyeon', 'yakgwa', 'nuruk', 'rice', 'honey'];
console.log(`${origin} ${daysArg}일 · 하루 +${per} · 쓴돈포함 +${gain} · 첫개선 ${at(b => b.kind === 'upgrade')} · 단2 ${at(b => b.kind === 'tier' && b.id === 2)} · 짓기 ${at(b => b.kind === 'build')} · 단3 ${at(b => b.kind === 'tier' && b.id === 3)} · 별 ${Object.entries(r.starAt).map(([k, t]) => k + ':' + t).join(' ')} · 오류 ${r.final.negative + r.final.badPurse} · ${(r.ms / 1000).toFixed(0)}초`);
console.log('  순자산 ' + r.rows.map(x => x.player).join(' '));
console.log('  값(최저~최고) ' + keys.map(k => k + ' ' + r.cycles[k].min + '~' + r.cycles[k].max).join(' · '));
console.log('  NPC ' + r.npc.map(v => v.name + ' ' + v.purse).join(' · '));
