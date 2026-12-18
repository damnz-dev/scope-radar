const med = a => {
  if (!a || !a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export const median = med;
export const mad = a => {
  const m = med(a);
  if (m == null) return null;
  return med(a.map(x => Math.abs(x - m)));
};

const CLOSING_RE = /(ends?\s+in\s+\d+\s*(?:days?|hours?|weeks?|d|h)|stops?\s+accepting\s+submissions|no\s+longer\s+accepting\s+submissions|\bmigrating\b|(?:program|bounty)\s+migration|closing\s+soon|program\s+is\s+closing)/i;
const SEE_POLICY_RE = /see\s+policy(?:\s+page)?\s+for\s+bount(?:y|ies)|bounty\s+(?:details|table)\s+(?:on|in)\s+policy/i;
const SPECIALIZED_RE = /\b(?:smart\s+contracts?|blockchain|solidity|evm|defi|web3|consensus\s+bft|sd-jwt\s+vc|zero[- ]knowledge|zk[- ]?snark|zk[- ]?stark|cryptographic\s+protocol|protocol\s+cryptography|rust\s+node)\b/i;
const HEAVY_EXCLUSION_RE = /(?:wildcard|\*\.[a-z0-9-]+)[\s\S]{0,160}(?:exclud|out\s+of\s+scope|ineligible|except)|(?:out\s+of\s+scope|exclud(?:ed|ing)|core\s+ineligible\s+findings)[\s\S]{0,160}(?:wildcard|subdomains?|\*\.[a-z0-9-]+)/i;

function parseMoneyToken(token) {
  if (!token) return null;
  const cleaned = String(token).replace(/\u00a0/g, ' ').trim();
  const m = cleaned.match(/[€$£]?\s*([\d,]+(?:\.\d+)?)\s*([km])?/i);
  if (!m) return null;
  let num = parseFloat(m[1].replace(/,/g, ''));
  if (!Number.isFinite(num)) return null;
  const suffix = (m[2] || '').toLowerCase();
  if (suffix === 'k') num *= 1000;
  else if (suffix === 'm') num *= 1000000;
  return Math.round(num);
}

export function parseMoneyRange(text) {
  if (!text || typeof text !== 'string') return { min: null, max: null, seePolicy: true };
  const s = text.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || SEE_POLICY_RE.test(s)) return { min: null, max: null, seePolicy: true };

  const rangeMatch = s.match(/([€$£]\s*[\d,]+(?:\.\d+)?\s*[km]?)\s*(?:-|–|—|to)\s*([€$£]?\s*[\d,]+(?:\.\d+)?\s*[km]?)/i);
  if (rangeMatch) {
    const a = parseMoneyToken(rangeMatch[1]);
    const b = parseMoneyToken(rangeMatch[2]);
    if (a != null && b != null) return { min: Math.min(a, b), max: Math.max(a, b), seePolicy: false };
  }

  const upToMatch = s.match(/up\s+to\s+([€$£]\s*[\d,]+(?:\.\d+)?\s*[km]?)/i);
  if (upToMatch) {
    const max = parseMoneyToken(upToMatch[1]);
    if (max != null) return { min: null, max, seePolicy: false };
  }

  const minMatch = s.match(/(?:min(?:imum)?(?:\s+bounty)?|from|starting\s+at)\s*[:\s]*([€$£]\s*[\d,]+(?:\.\d+)?\s*[km]?)/i);
  if (minMatch) {
    const min = parseMoneyToken(minMatch[1]);
    if (min != null) return { min, max: null, seePolicy: false };
  }

  const singleMatch = s.match(/([€$£]\s*[\d,]+(?:\.\d+)?\s*[km]?)/i);
  if (singleMatch) {
    const val = parseMoneyToken(singleMatch[1]);
    if (val != null) return { min: val, max: val, seePolicy: false };
  }

  return { min: null, max: null, seePolicy: true };
}

const ASSET_MAP = [
  [/smart[_\s-]*contract/i, 'Smart Contract'],
  [/blockchain|web3|defi/i, 'Blockchain'],
  [/wildcard/i, 'Wildcard'],
  [/\bapi\b/i, 'API'],
  [/domain|cidr/i, 'Domain'],
  [/\burl\b|website|web\s*app/i, 'URL'],
  [/\bweb\b/i, 'Web'],
  [/android|google_play_app_id/i, 'Android'],
  [/\bios\b|apple_store_app_id/i, 'iOS'],
  [/mobile/i, 'Mobile'],
  [/source[_\s-]*code/i, 'Source Code'],
  [/executable|binary|desktop/i, 'Executable'],
  [/hardware|iot/i, 'Hardware'],
];

const WEB2_ASSETS = new Set(['API', 'Domain', 'Wildcard', 'URL', 'Web']);
const SPECIALIZED_ASSETS = new Set(['Smart Contract', 'Blockchain']);

export function normalizeAssetTypes(rawAssets, fallbackText = '') {
  const out = new Set();
  const list = Array.isArray(rawAssets) ? rawAssets : [];
  for (const item of list) {
    const s = String(item || '').trim();
    if (!s) continue;
    let matched = false;
    for (const [re, label] of ASSET_MAP) {
      if (re.test(s)) { out.add(label); matched = true; break; }
    }
    if (!matched && s.length <= 32) out.add(s);
  }
  if (!out.size && fallbackText) {
    for (const [re, label] of ASSET_MAP) {
      if (re.test(fallbackText)) out.add(label);
    }
  }
  return [...out].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
}

function toNum(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function extractHandle(raw) {
  if (raw.handle) return String(raw.handle).replace(/^\/+|\/+$/g, '').trim();
  if (raw.url) {
    try {
      const u = new URL(raw.url, 'https://hackerone.com');
      const seg = u.pathname.split('/').filter(Boolean)[0];
      if (seg) return seg;
    } catch { /* ignore */ }
  }
  return null;
}

export function evaluateActiveStatus(program) {
  const inactiveReasons = [];
  const hasSubState = typeof program.submission_state === 'string' && program.submission_state.trim() !== '';

  if (program.offers_bounties === false || program.team_type === 'Engagements::VulnerabilityDisclosureProgram') {
    inactiveReasons.push('No activo: offers_bounties=false (VDP sin recompensa monetaria)');
  } else if (hasSubState && program.offers_bounties !== true) {
    inactiveReasons.push(`No activo: offers_bounties=${program.offers_bounties} (se requiere offers_bounties=true)`);
  }

  if (program.state && /paused|suspended|disabled|closed/i.test(program.state)) {
    inactiveReasons.push(`No activo: estado del programa ${program.state}`);
  }

  let active_check_source;
  if (hasSubState) {
    const subState = program.submission_state.trim();
    const subOpen = /^open$/i.test(subState);
    if (!subOpen) {
      inactiveReasons.push(`No activo: submission_state=${subState}`);
      active_check_source = 'graphql';
    } else if (program.ends_in_text) {
      inactiveReasons.push(
        `No activo: aviso de cierre/migración en texto ("${program.ends_in_text}") priorizado sobre submission_state=${subState}`
      );
      active_check_source = 'text_override_over_graphql';
    } else {
      active_check_source = 'graphql';
    }
  } else {
    active_check_source = 'text_fallback';
    if (program.ends_in_text) {
      inactiveReasons.push(`No activo: aviso de cierre/migración en texto ("${program.ends_in_text}") [fallback texto]`);
    }
  }

  return {
    is_active: inactiveReasons.length === 0,
    inactive_reasons: inactiveReasons,
    active_check_source,
  };
}

export function parseRawProgram(raw = {}) {
  const handle = extractHandle(raw);
  const name = (raw.name || raw.title || handle || 'Unknown').trim();
  const url = raw.url || (handle ? `https://hackerone.com/${handle}` : null);

  const rawText = [raw.raw_text, raw.summary_text, raw.closing_text, raw.scope_text, raw.bounty_label, raw.bounty_text]
    .filter(Boolean)
    .join(' ');

  const team_type = raw.team_type ? String(raw.team_type).trim() : null;
  const offers_bounties =
    typeof raw.offers_bounties === 'boolean'
      ? raw.offers_bounties
      : team_type === 'Engagements::VulnerabilityDisclosureProgram'
        ? false
        : null;
  const submission_state = raw.submission_state ? String(raw.submission_state).trim() : null;
  const state = raw.state ? String(raw.state).trim() : null;

  const explicitMin = toNum(raw.payout_min ?? raw.min_bounty);
  const explicitMax = toNum(raw.payout_max ?? raw.max_bounty);
  const bountyText = raw.bounty_label || raw.bounty_text || '';
  const parsedMoney = parseMoneyRange(bountyText);

  let payout_min = explicitMin ?? parsedMoney.min;
  let payout_max = explicitMax ?? parsedMoney.max;
  const see_policy_for_bounty =
    offers_bounties !== false &&
    (raw.see_policy_for_bounty === true || (explicitMin == null && explicitMax == null && parsedMoney.seePolicy));

  let bounty_label = bountyText.trim();
  if (!bounty_label) {
    if (offers_bounties === false) bounty_label = 'VDP (sin bounty monetario)';
    else if (see_policy_for_bounty) bounty_label = 'See policy page for bounty';
    else if (payout_min != null && payout_max != null && payout_min !== payout_max) {
      bounty_label = `$${payout_min.toLocaleString('en-US')} – $${payout_max.toLocaleString('en-US')}`;
    } else if (payout_min != null) bounty_label = `$${payout_min.toLocaleString('en-US')}+`;
    else if (payout_max != null) bounty_label = `Up to $${payout_max.toLocaleString('en-US')}`;
  }

  let efficiency_pct = toNum(raw.efficiency_pct ?? raw.response_efficiency_percentage);
  if (efficiency_pct == null && rawText) {
    const m = rawText.match(/(\d{1,3})\s*%\s*(?:response\s*)?efficiency/i) || rawText.match(/response\s+efficiency[^0-9]{0,20}(\d{1,3})\s*%/i);
    if (m) efficiency_pct = Number(m[1]);
  }

  let reports_resolved = toNum(raw.reports_resolved ?? raw.resolved_report_count);
  if (reports_resolved == null && rawText) {
    const m = rawText.match(/(\d[\d,]*)\s+reports?\s+resolved/i);
    if (m) reports_resolved = Number(m[1].replace(/,/g, ''));
  }

  const hackers_thanked = toNum(raw.hackers_thanked);
  const reports_received_90d = toNum(raw.reports_received_90d);
  const explicit_resolved_90d = toNum(raw.reports_resolved_90d);
  const reports_resolved_90d =
    explicit_resolved_90d ?? (reports_received_90d != null && reports_resolved != null ? reports_resolved : null);

  let signal_req = toNum(raw.signal_req ?? raw.signal_requirement);
  if (signal_req == null && rawText) {
    const m = rawText.match(/signal\s*(?:requirement|req|threshold)?\s*[:>=≥]?\s*(-?\d+(?:\.\d+)?)/i);
    if (m) signal_req = Number(m[1]);
  }

  let ends_in_text = raw.ends_in_text ? String(raw.ends_in_text).trim() : null;
  if (!ends_in_text && rawText) {
    const m = rawText.match(CLOSING_RE);
    if (m) ends_in_text = m[1].trim();
  }

  const asset_types = normalizeAssetTypes(raw.asset_types, raw.scope_text || rawText);
  const hasWeb2Tier = raw.has_web2_tier === true || asset_types.some(a => WEB2_ASSETS.has(a));
  const hasSpecialized =
    asset_types.some(a => SPECIALIZED_ASSETS.has(a)) ||
    SPECIALIZED_RE.test(raw.scope_text || raw.summary_text || '');

  const is_pure_specialized_scope =
    raw.is_pure_specialized_scope === true || (hasSpecialized && !hasWeb2Tier);

  let safe_harbor =
    raw.gold_standard_safe_harbor === true || raw.safe_harbor === 'gold'
      ? 'gold'
      : raw.safe_harbor || null;
  if (!safe_harbor) {
    if (/gold\s+standard\s+safe\s+harbor/i.test(rawText)) safe_harbor = 'gold';
    else if (/safe\s+harbor/i.test(rawText)) safe_harbor = 'partial';
  }

  const has_heavy_wildcard_exclusions =
    raw.has_heavy_wildcard_exclusions === true ||
    (asset_types.includes('Wildcard') && HEAVY_EXCLUSION_RE.test(rawText));

  const activeEval = evaluateActiveStatus({
    offers_bounties,
    team_type,
    submission_state,
    state,
    ends_in_text,
  });

  return {
    handle,
    name,
    url,
    offers_bounties,
    team_type,
    submission_state,
    state,
    is_active: activeEval.is_active,
    inactive_reasons: activeEval.inactive_reasons,
    active_check_source: activeEval.active_check_source,
    payout_min,
    payout_max,
    see_policy_for_bounty,
    bounty_label,
    reports_resolved,
    hackers_thanked,
    reports_received_90d,
    reports_resolved_90d,
    efficiency_pct,
    ends_in_text,
    signal_req,
    asset_types,
    safe_harbor,
    has_heavy_wildcard_exclusions,
    is_pure_specialized_scope,
  };
}

export function applyDiscardFilters(program, cfg = {}) {
  const f = cfg.filters || {};
  const reasons = [];

  if (f.discardClosingOrMigrating !== false && program.is_active === false) {
    reasons.push(...program.inactive_reasons);
  } else if (f.discardClosingOrMigrating !== false && program.ends_in_text) {
    reasons.push(`No activo: aviso de cierre/migración ("${program.ends_in_text}")`);
  }

  const maxSig = f.maxSignalRequirement ?? 1.0;
  if (program.signal_req != null && program.signal_req > maxSig) {
    reasons.push(`Signal requirement > ${maxSig} (${program.signal_req})`);
  }

  const minEff = f.minEfficiencyPct ?? 50;
  if (program.efficiency_pct != null && program.efficiency_pct < minEff) {
    reasons.push(`Response efficiency < ${minEff}% (${program.efficiency_pct}%)`);
  }

  const maxRatio = f.maxReceivedToResolvedRatio90d ?? 200;
  if (program.reports_received_90d != null && program.reports_resolved_90d != null) {
    const rec = program.reports_received_90d;
    const res = program.reports_resolved_90d;
    if ((res === 0 && rec > maxRatio) || (res > 0 && rec / res > maxRatio)) {
      reasons.push(`Ratio 90d > ${maxRatio}:1 (${rec}/${res})`);
    }
  }

  if (f.discardPureWeb3OrCryptoOnly !== false && program.is_pure_specialized_scope) {
    reasons.push('Dominio ultra especializado sin tier Web2 accesible');
  }

  if (f.discardSeePolicyForBounty !== false && program.offers_bounties !== false) {
    if (program.see_policy_for_bounty || (program.payout_min == null && program.payout_max == null)) {
      reasons.push('Sin rango visible ("See policy page for bounty")');
    }
  }

  const minBounty = f.minLowestBountyUsd ?? 50;
  if (program.payout_min != null && program.payout_min < minBounty) {
    reasons.push(`Payout mínimo < $${minBounty} ($${program.payout_min})`);
  }

  return { discarded: reasons.length > 0, reasons };
}

export function scoreProgram(program, cohortStats = {}, cfg = {}) {
  const { discarded, reasons } = applyDiscardFilters(program, cfg);
  if (discarded) {
    return {
      score: 0,
      tier: 'Descartado',
      discarded: true,
      discardReasons: reasons,
      breakdown: reasons,
    };
  }

  const sc = cfg.scoring || {};
  const w = sc.weights || {};
  const lowCompMax = sc.lowCompetitionMaxResolved ?? 30;
  const highEffMin = sc.highEfficiencyMinPct ?? 85;
  const goodMin = sc.goodMinBountyUsd ?? 100;
  const goodMax = sc.goodMaxBountyUsd ?? 2000;

  let score = 0;
  const breakdown = [];

  // 1. Competencia + response efficiency
  const res = program.reports_resolved;
  const eff = program.efficiency_pct;
  const comboPts = w.comboLowCompHighEff ?? 35;
  const lowCompPts = w.lowComp ?? 18;
  const medCompPts = w.medComp ?? 10;
  const highEffPts = w.highEff ?? 18;
  const medEffPts = w.medEff ?? 10;
  const lowEffPts = w.lowEff ?? 4;

  if (res != null && res < lowCompMax && eff != null && eff > highEffMin) {
    score += comboPts;
    breakdown.push(`🔥 Poca competencia (${res} resueltos < ${lowCompMax}) + alta eficiencia (${eff}% > ${highEffMin}%) (+${comboPts})`);
  } else {
    if (res != null) {
      if (res < lowCompMax) {
        score += lowCompPts;
        breakdown.push(`🔥 Poca competencia (${res} resueltos) (+${lowCompPts})`);
      } else if (res < 100) {
        score += medCompPts;
        breakdown.push(`Competencia moderada (${res} resueltos) (+${medCompPts})`);
      } else if (cohortStats.medianResolved != null && res < cohortStats.medianResolved) {
        score += 5;
        breakdown.push(`Resueltos bajo la mediana (${res} vs ${Math.round(cohortStats.medianResolved)}) (+5)`);
      }
    }
    if (eff != null) {
      if (eff > highEffMin) {
        score += highEffPts;
        breakdown.push(`⚡ Alta response efficiency (${eff}%) (+${highEffPts})`);
      } else if (eff >= 70) {
        score += medEffPts;
        breakdown.push(`Buena response efficiency (${eff}%) (+${medEffPts})`);
      } else {
        score += lowEffPts;
        breakdown.push(`Response efficiency aceptable (${eff}%) (+${lowEffPts})`);
      }
    }
  }

  // 2. Asset types compatibles con el perfil seleccionado
  const assetWeights = sc.assetWeights || {
    API: 10,
    Wildcard: 10,
    Domain: 8,
    URL: 8,
    Web: 8,
  };
  const assetCap = w.assetCap ?? 25;
  let assetPts = 0;
  const matchedAssets = [];
  for (const tag of program.asset_types) {
    const pts = assetWeights[tag];
    if (pts > 0) {
      assetPts += pts;
      matchedAssets.push(tag);
    }
  }
  assetPts = Math.min(assetCap, assetPts);
  if (assetPts > 0) {
    score += assetPts;
    breakdown.push(`🎯 Stack compatible: ${matchedAssets.join(', ')} (+${assetPts})`);
  }
  const specPenalty = w.specializedAssetPenalty ?? 8;
  if (specPenalty > 0 && program.asset_types.some(a => SPECIALIZED_ASSETS.has(a))) {
    score -= specPenalty;
    breakdown.push(`⚠️ Incluye Smart Contracts (-${specPenalty})`);
  }

  // 3. Payout mínimo/techo + comparación con mediana del cohorte
  const hasGoodMin = program.payout_min != null && program.payout_min >= goodMin;
  const hasGoodMax = program.payout_max != null && program.payout_max >= goodMax;
  const rangePts = w.goodRangePayout ?? 20;
  const minPts = w.goodMinPayout ?? 10;
  const maxPts = w.goodMaxPayout ?? 8;
  const medPayPts = w.aboveMedianPayout ?? 5;

  if (hasGoodMin && hasGoodMax) {
    score += rangePts;
    breakdown.push(`💰 Rango sólido (mín ≥ $${goodMin} y techo ≥ $${goodMax.toLocaleString('en-US')}) (+${rangePts})`);
  } else if (hasGoodMin) {
    score += minPts;
    breakdown.push(`💵 Payout mínimo sólido (≥ $${goodMin}) (+${minPts})`);
  } else if (hasGoodMax) {
    score += maxPts;
    breakdown.push(`📈 Techo atractivo (≥ $${goodMax.toLocaleString('en-US')}) (+${maxPts})`);
  }

  if (cohortStats.medianMinBounty != null && program.payout_min != null && program.payout_min > cohortStats.medianMinBounty) {
    score += medPayPts;
    breakdown.push(`📊 Payout mínimo sobre mediana ($${program.payout_min} > $${Math.round(cohortStats.medianMinBounty)}) (+${medPayPts})`);
  }

  // 4. Gold Standard Safe Harbor
  const goldPts = w.goldSafeHarbor ?? 12;
  const partialPts = w.partialSafeHarbor ?? 5;
  if (program.safe_harbor === 'gold') {
    score += goldPts;
    breakdown.push(`🛡️ Gold Standard Safe Harbor (+${goldPts})`);
  } else if (program.safe_harbor === 'partial') {
    score += partialPts;
    breakdown.push(`🛡️ Safe Harbor parcial (+${partialPts})`);
  }

  // 5. Penalización si Wildcard tiene exclusiones grandes visibles
  const wildPen = w.heavyWildcardPenalty ?? 12;
  if (wildPen > 0 && program.has_heavy_wildcard_exclusions) {
    score -= wildPen;
    breakdown.push(`⚠️ Wildcard con exclusiones grandes visibles (-${wildPen})`);
  }

  const finalScore = Math.max(1, Math.min(100, Math.round(score)));
  const tier = finalScore >= 65 ? 'Alta' : finalScore >= 40 ? 'Media' : 'Baja';
  return {
    score: finalScore,
    tier,
    discarded: false,
    discardReasons: [],
    breakdown,
  };
}

export function computeCohortStats(programs) {
  const minBounties = programs.map(p => p.payout_min).filter(v => v != null);
  const maxBounties = programs.map(p => p.payout_max).filter(v => v != null);
  const resolvedCounts = programs.map(p => p.reports_resolved).filter(v => v != null);
  const efficiencies = programs.map(p => p.efficiency_pct).filter(v => v != null);

  return {
    count: programs.length,
    medianMinBounty: median(minBounties),
    madMinBounty: mad(minBounties),
    medianMaxBounty: median(maxBounties),
    madMaxBounty: mad(maxBounties),
    medianResolved: median(resolvedCounts),
    madResolved: mad(resolvedCounts),
    medianEfficiency: median(efficiencies),
    madEfficiency: mad(efficiencies),
  };
}

export function rankTop(rawPrograms, cfg = {}, n = cfg.topN ?? 10, opts = {}) {
  const parsed = rawPrograms.map(parseRawProgram);
  const preSurvivors = [];
  const discarded = [];

  for (const p of parsed) {
    const res = applyDiscardFilters(p, cfg);
    if (res.discarded) {
      discarded.push({ ...p, score: 0, tier: 'Descartado', discarded: true, discardReasons: res.reasons, breakdown: res.reasons });
    } else {
      preSurvivors.push(p);
    }
  }

  const stats = computeCohortStats(preSurvivors);
  const byName = (a, b) =>
    a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) ||
    (a.handle || '').localeCompare(b.handle || '', 'en', { sensitivity: 'base' });

  const eligibleHandles = opts.eligibleHandles instanceof Set ? opts.eligibleHandles : null;
  const allScoredSurvivors = preSurvivors
    .map(p => ({ ...p, ...scoreProgram(p, stats, cfg) }))
    .sort((a, b) => b.score - a.score || byName(a, b));

  const survivors = eligibleHandles
    ? allScoredSurvivors.filter(p => eligibleHandles.has((p.handle || '').toLowerCase()))
    : allScoredSurvivors;
  const uninspectedCount = allScoredSurvivors.length - survivors.length;

  discarded.sort(byName);

  const rawDiscardCounts = {};
  for (const d of discarded) {
    for (const r of d.discardReasons) {
      const key = r.split('(')[0].split('[')[0].trim();
      rawDiscardCounts[key] = (rawDiscardCounts[key] || 0) + 1;
    }
  }
  const discardByReason = Object.fromEntries(
    Object.entries(rawDiscardCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en'))
  );

  const activeAudit = {
    discardedInactiveTotal: parsed.filter(p => !p.is_active).length,
    discardedOtherReasonsOnly: discarded.filter(d => d.is_active).length,
    byOffersBountiesFalse: parsed.filter(p => p.offers_bounties === false).length,
    bySubmissionStateOrPaused: parsed.filter(
      p =>
        (p.submission_state && !/^open$/i.test(p.submission_state)) ||
        (p.state && /paused|suspended|disabled|closed/i.test(p.state))
    ).length,
    byClosingTextNotice: parsed.filter(p => Boolean(p.ends_in_text)).length,
    byTextOverrideOverGraphql: parsed.filter(p => p.active_check_source === 'text_override_over_graphql').length,
    decidedByGraphql: parsed.filter(p => p.active_check_source === 'graphql').length,
    decidedByTextOverride: parsed.filter(p => p.active_check_source === 'text_override_over_graphql').length,
    decidedByTextFallback: parsed.filter(p => p.active_check_source === 'text_fallback').length,
  };

  return {
    profile: cfg.profileMeta || (cfg.profile ? { id: cfg.profile } : null),
    totalScanned: parsed.length,
    top: survivors.slice(0, n),
    survivors,
    uninspectedCount,
    discarded,
    discardByReason,
    activeAudit,
    stats,
  };
}
