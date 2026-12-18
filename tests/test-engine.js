import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMoneyRange, parseRawProgram, applyDiscardFilters, rankTop } from '../src/engine.js';
import { PROFILE_IDS, listProfiles, resolveProfileConfig } from '../src/profiles.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cfgPath = fs.existsSync(path.join(root, 'config.json'))
  ? path.join(root, 'config.json')
  : path.join(root, 'config.example.json');
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));

// 1. Parseo de rangos de dinero
assert.deepEqual(parseMoneyRange('$100 - $5,000'), { min: 100, max: 5000, seePolicy: false });
assert.deepEqual(parseMoneyRange('$50 – $10k'), { min: 50, max: 10000, seePolicy: false });
assert.deepEqual(parseMoneyRange('See policy page for bounty'), { min: null, max: null, seePolicy: true });

// 2. Casos reales de descarte ("cero score") + casos explícitos de programa activo
const fixtures = [
  {
    handle: '1password',
    name: '1Password',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: '$100 - $10,000',
    efficiency_pct: 95,
    reports_resolved: 200,
    ends_in_text: 'Ends in 5 days',
    asset_types: ['API', 'Domain', 'Wildcard'],
  },
  {
    handle: 'vdp-only',
    name: 'Smartsheet (VDP)',
    offers_bounties: false,
    team_type: 'Engagements::VulnerabilityDisclosureProgram',
    submission_state: 'open',
    efficiency_pct: 90,
    reports_resolved: 1,
    asset_types: ['URL'],
  },
  {
    handle: 'paused-prog',
    name: 'Paused Corp',
    offers_bounties: true,
    submission_state: 'paused',
    state: 'public_mode',
    bounty_label: '$100 - $5,000',
    efficiency_pct: 90,
    reports_resolved: 12,
    asset_types: ['API'],
  },
  {
    handle: 'text-fallback-closing',
    name: 'Legacy Closing Fallback',
    offers_bounties: true,
    bounty_label: '$100 - $5,000',
    efficiency_pct: 90,
    reports_resolved: 15,
    raw_text: 'Program stops accepting submissions next week',
    asset_types: ['API'],
  },
  {
    handle: 'arc',
    name: 'Arc',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: '$150 - $5,000',
    efficiency_pct: 80,
    signal_req: 3.0,
    reports_received_90d: 4607,
    reports_resolved_90d: 3,
    asset_types: ['API', 'Web'],
  },
  {
    handle: 'netscaler',
    name: 'NetScaler',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: '$200 - $10,000',
    efficiency_pct: 8,
    reports_resolved: 40,
    asset_types: ['Domain'],
  },
  {
    handle: 'yoti',
    name: 'Yoti',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: '$100 - $2,000',
    efficiency_pct: 3,
    reports_resolved: 15,
    asset_types: ['API', 'Mobile'],
  },
  {
    handle: 'torproject',
    name: 'Tor',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: '$100 - $4,000',
    efficiency_pct: 22,
    reports_resolved: 50,
    asset_types: ['Executable'],
  },
  {
    handle: 'discourse',
    name: 'Discourse',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: '$64 - $2,048',
    efficiency_pct: 12,
    reports_resolved: 120,
    asset_types: ['Web'],
  },
  {
    handle: 'dyou-wallet',
    name: 'd-you wallet',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: '$100 - $5,000',
    efficiency_pct: 70,
    reports_received_90d: 1210,
    reports_resolved_90d: 0,
    asset_types: ['Smart Contract', 'Blockchain'],
  },
  {
    handle: 'crypto-protocol',
    name: 'ZK Consensus Node',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: '$500 - $20,000',
    efficiency_pct: 90,
    reports_resolved: 10,
    scope_text: 'Rust consensus BFT and SD-JWT VC protocol cryptography only',
  },
  {
    handle: 'opaque-bounty',
    name: 'Opaque Corp',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: 'See policy page for bounty',
    efficiency_pct: 92,
    reports_resolved: 20,
    asset_types: ['API'],
  },
  {
    handle: 'floqast',
    name: 'FloQast',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: '$10 - $50',
    efficiency_pct: 90,
    reports_resolved: 25,
    asset_types: ['Web', 'API'],
  },
  // Supervivientes (incluye empate exacto de score para probar desempate alfabético)
  {
    handle: 'ideal-web2',
    name: 'Ideal API Co',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: '$150 - $5,000',
    efficiency_pct: 96,
    reports_resolved: 18,
    signal_req: 1.0,
    reports_received_90d: 40,
    reports_resolved_90d: 5,
    asset_types: ['API', 'Wildcard', 'Domain'],
    gold_standard_safe_harbor: true,
  },
  {
    handle: 'zeta-tie',
    name: 'Zeta Tie Co',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: '$100 - $3,000',
    efficiency_pct: 90,
    reports_resolved: 45,
    asset_types: ['API', 'Domain'],
  },
  {
    handle: 'alpha-tie',
    name: 'Alpha Tie Co',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: '$100 - $3,000',
    efficiency_pct: 90,
    reports_resolved: 45,
    asset_types: ['Domain', 'API'],
  },
  {
    handle: 'wildcard-excluded',
    name: 'Excluded Wildcard Inc',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: '$150 - $5,000',
    efficiency_pct: 96,
    reports_resolved: 18,
    asset_types: ['API', 'Wildcard', 'Domain'],
    gold_standard_safe_harbor: true,
    raw_text: 'Core Ineligible Findings apply to wildcard subdomains',
  },
  {
    handle: 'hybrid-web3',
    name: 'Hybrid Chain Exchange',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: '$100 - $3,000',
    efficiency_pct: 88,
    reports_resolved: 45,
    asset_types: ['Smart Contract', 'API', 'Domain'],
  },
  {
    handle: 'mid-tier',
    name: 'Steady SaaS',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: '$50 - $1,000',
    efficiency_pct: 75,
    reports_resolved: 80,
    asset_types: ['Web'],
  },
];

const report = rankTop(fixtures, cfg, 10);
const discardedByHandle = new Map(report.discarded.map(d => [d.handle, d]));
const survivorByHandle = new Map(report.survivors.map(s => [s.handle, s]));

// Verificar descartes
for (const h of [
  '1password', 'vdp-only', 'paused-prog', 'text-fallback-closing',
  'arc', 'netscaler', 'yoti', 'torproject', 'discourse',
  'dyou-wallet', 'crypto-protocol', 'opaque-bounty', 'floqast',
]) {
  assert.ok(discardedByHandle.has(h), `Se esperaba descarte para ${h}`);
  assert.equal(discardedByHandle.get(h).score, 0, `${h} debe tener score 0`);
}

// Caso borde: texto visible de cierre/migración contradice a submission_state='open'
assert.equal(discardedByHandle.get('1password').is_active, false);
assert.equal(discardedByHandle.get('1password').active_check_source, 'text_override_over_graphql');
assert.ok(discardedByHandle.get('1password').discardReasons.some(r => /priorizado sobre submission_state=open/i.test(r)));

// VDP explícito por offers_bounties=false (y NO duplicado como "See policy page")
assert.equal(discardedByHandle.get('vdp-only').is_active, false);
assert.ok(discardedByHandle.get('vdp-only').discardReasons.some(r => /offers_bounties=false/i.test(r)));
assert.equal(discardedByHandle.get('vdp-only').discardReasons.some(r => /See policy/i.test(r)), false);

// Pausado por submission_state
assert.equal(discardedByHandle.get('paused-prog').is_active, false);
assert.equal(discardedByHandle.get('paused-prog').active_check_source, 'graphql');
assert.ok(discardedByHandle.get('paused-prog').discardReasons.some(r => /submission_state=paused/i.test(r)));

// Fallback de texto cuando falta submission_state
assert.equal(discardedByHandle.get('text-fallback-closing').is_active, false);
assert.equal(discardedByHandle.get('text-fallback-closing').active_check_source, 'text_fallback');

// Auditoría del filtro "activo"
assert.equal(report.activeAudit.discardedInactiveTotal, 4);
assert.equal(report.activeAudit.discardedOtherReasonsOnly, 9);
assert.equal(report.activeAudit.byOffersBountiesFalse, 1);
assert.equal(report.activeAudit.bySubmissionStateOrPaused, 1);
assert.equal(report.activeAudit.byClosingTextNotice, 2);
assert.equal(report.activeAudit.byTextOverrideOverGraphql, 1);
assert.equal(report.activeAudit.decidedByTextFallback, 1);

// Verificar supervivientes y desempate alfabético determinista
assert.equal(report.survivors.length, 6);
assert.equal(report.top[0].handle, 'ideal-web2');
assert.equal(survivorByHandle.get('alpha-tie').score, survivorByHandle.get('zeta-tie').score);
const idxAlpha = report.survivors.findIndex(s => s.handle === 'alpha-tie');
const idxZeta = report.survivors.findIndex(s => s.handle === 'zeta-tie');
assert.ok(idxAlpha < idxZeta, 'Empate de score debe resolverse alfabéticamente (Alpha antes que Zeta)');

assert.ok(
  survivorByHandle.get('ideal-web2').score > survivorByHandle.get('wildcard-excluded').score,
  'Wildcard con Core Ineligible Findings debe recibir penalización'
);
assert.ok(
  survivorByHandle.get('hybrid-web3').breakdown.some(b => /Smart Contracts/i.test(b)),
  'Híbrido debe reflejar advertencia de Smart Contracts'
);

// Verificar determinismo completo ante distinto orden de llegada
const reversedReport = rankTop([...fixtures].reverse(), cfg, 10);
assert.deepEqual(report.top, reversedReport.top, 'El Top debe ser idéntico ante orden distinto de entrada');
assert.deepEqual(report.survivors, reversedReport.survivors, 'Los supervivientes deben ser idénticos ante orden distinto');
assert.deepEqual(report.discarded, reversedReport.discarded, 'Los descartados deben ser idénticos ante orden distinto');
assert.deepEqual(report.activeAudit, reversedReport.activeAudit, 'La auditoría activa debe ser idéntica');

// Verificar signal_req exacto en 1.0 no descarta
assert.equal(
  applyDiscardFilters(parseRawProgram({ handle: 'sig1', offers_bounties: true, submission_state: 'open', bounty_label: '$100 - $500', signal_req: 1.0, efficiency_pct: 90 }), cfg).discarded,
  false
);

// Verificar offers_bounties!=true con submission_state presente descarta como inactivo
const missingOffers = parseRawProgram({ handle: 'no-bounty-flag', submission_state: 'open', bounty_label: '$100 - $500', efficiency_pct: 90 });
assert.equal(missingOffers.is_active, false);
assert.ok(missingOffers.inactive_reasons.some(r => /se requiere offers_bounties=true/i.test(r)));

// Verificar gold_standard_safe_harbor prevalece sobre safe_harbor='partial'
assert.equal(
  parseRawProgram({ handle: 'gold1', offers_bounties: true, submission_state: 'open', bounty_label: '$100 - $500', gold_standard_safe_harbor: true, safe_harbor: 'partial' }).safe_harbor,
  'gold'
);

// Verificar eligibleHandles excluye no inspeccionados de survivors y top
const filteredReport = rankTop(fixtures, cfg, 10, { eligibleHandles: new Set(['ideal-web2', 'alpha-tie']) });
assert.equal(filteredReport.survivors.length, 2);
assert.equal(filteredReport.uninspectedCount, 4);
assert.equal(filteredReport.totalScanned, fixtures.length);

// Verificar los 5 perfiles de hacker y overrides
assert.equal(PROFILE_IDS.length, 5);
assert.equal(listProfiles().length, 5);
assert.throws(() => resolveProfileConfig({}, { profile: 'inexistente' }), /Perfil desconocido/);

const profileSamples = [
  {
    handle: 'rookie-web',
    name: 'Rookie Web',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: '$75 - $800',
    efficiency_pct: 90,
    reports_resolved: 12,
    signal_req: 0,
    asset_types: ['Web', 'URL'],
    gold_standard_safe_harbor: true,
  },
  {
    handle: 'api-giant',
    name: 'API Giant',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: '$500 - $15,000',
    efficiency_pct: 86,
    reports_resolved: 180,
    signal_req: 2.0,
    asset_types: ['API', 'Wildcard'],
  },
  {
    handle: 'mobile-hardware',
    name: 'Mobile IoT Lab',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: '$100 - $2,500',
    efficiency_pct: 78,
    reports_resolved: 20,
    signal_req: 1.0,
    asset_types: ['Android', 'iOS', 'Hardware'],
  },
  {
    handle: 'pure-zk-web3',
    name: 'Pure ZK Protocol',
    offers_bounties: true,
    submission_state: 'open',
    bounty_label: '$300 - $25,000',
    efficiency_pct: 82,
    reports_resolved: 15,
    signal_req: 1.5,
    asset_types: ['Smart Contract', 'Blockchain'],
  },
];

// beginner descarta signal_req > 0 y Web3 puro, dejando rookie-web primero
const repBeginner = rankTop(profileSamples, resolveProfileConfig({}, { profile: 'beginner' }), 10);
assert.equal(repBeginner.profile.id, 'beginner');
assert.deepEqual(repBeginner.top.map(p => p.handle), ['rookie-web']);

// web_api permite rookie-web y mobile-hardware (pero descarta pure-zk-web3 y api-giant por signal 2.0 > 1.5)
const repWebApi = rankTop(profileSamples, resolveProfileConfig({}, { profile: 'web_api' }), 10);
assert.equal(repWebApi.survivors.some(p => p.handle === 'pure-zk-web3'), false);

// high_roller prioriza api-giant / pure-zk-web3 con min >= $200 y descarta rookie-web ($75) y mobile-hardware ($100)
const repHighRoller = rankTop(profileSamples, resolveProfileConfig({}, { profile: 'high_roller' }), 10);
assert.equal(repHighRoller.survivors.some(p => p.handle === 'rookie-web'), false);
assert.ok(repHighRoller.survivors.some(p => p.handle === 'api-giant'));

// mobile_iot pone mobile-hardware en #1
const repMobile = rankTop(profileSamples, resolveProfileConfig({}, { profile: 'mobile_iot' }), 10);
assert.equal(repMobile.top[0].handle, 'mobile-hardware');

// web3_crypto conserva pure-zk-web3 y lo pone #1
const repWeb3 = rankTop(profileSamples, resolveProfileConfig({}, { profile: 'web3_crypto' }), 10);
assert.equal(repWeb3.top[0].handle, 'pure-zk-web3');

// Override CLI sobre perfil
const customCfg = resolveProfileConfig({}, { profile: 'beginner', topN: 3, filters: { minLowestBountyUsd: 250 } });
assert.equal(customCfg.topN, 3);
assert.equal(customCfg.filters.minLowestBountyUsd, 250);

console.log('✅ Todos los tests de engine.js y los 5 perfiles de hacker pasaron correctamente.');
console.log(`Escaneados: ${report.totalScanned} | Inactivos: ${report.activeAudit.discardedInactiveTotal} | Descartados otros criterios: ${report.activeAudit.discardedOtherReasonsOnly} | Supervivientes: ${report.survivors.length}`);
console.log('Top ranking:', report.top.map((p, i) => `#${i + 1} ${p.name} (${p.score}/100)`).join(' | '));
