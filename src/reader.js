const sleep = ms => new Promise(r => setTimeout(r, ms));
const randBetween = (min, max) => Math.round(min + Math.random() * Math.max(0, max - min));

const RESERVED_HANDLES = new Set([
  'opportunities', 'hackers', 'users', 'sign_in', 'directory', 'settings',
  'bugs', 'organizations', 'teams', 'leaderboard', 'blog', 'about', 'contact',
  'privacy', 'terms', 'security', 'careers', 'customers', 'resources', 'product',
  'solutions', 'services', 'events', 'press', 'partners', 'legal', 'disclosure',
  'kb', 'support', 'docs', 'graphql', 'programs', 'hacktivity', 'reports',
  'inbox', 'notifications', 'search', 'pricing', 'platform', 'faq', 'help',
  'assets', 'policies', 'bounties', 'cwe', 'owasp', 'cve', 'all', 'new'
]);

export const captchaPresent = page => page.evaluate(() => {
  const hasFrame = !!document.querySelector(
    'iframe[src*="captcha-delivery"],iframe[src*="datadome"],iframe[src*="challenges.cloudflare.com"],iframe[src*="hcaptcha"],iframe[src*="recaptcha"],#captcha-container,#cf-challenge-running'
  );
  const title = document.title || '';
  const bodySnippet = (document.body?.innerText || '').slice(0, 800);
  const isChallenge = /just a moment|attention required|verify you are human|captcha|access denied/i.test(title) ||
    /verify you are human|checking your browser before accessing/i.test(bodySnippet);
  return hasFrame || isChallenge;
}).catch(() => false);

function mergeNonNull(target, src) {
  for (const [k, v] of Object.entries(src)) {
    if (v === null || v === undefined || v === '') continue;
    if (Array.isArray(v)) {
      if (!v.length) continue;
      const prev = Array.isArray(target[k]) ? target[k] : [];
      target[k] = [...new Set([...prev, ...v])];
    } else if (
      target[k] == null ||
      target[k] === '' ||
      k === 'raw_text' ||
      k === 'scope_text' ||
      k === 'ends_in_text'
    ) {
      if ((k === 'raw_text' || k === 'scope_text') && target[k]) {
        target[k] = `${target[k]} ${v}`.slice(0, 8000);
      } else {
        target[k] = v;
      }
    }
  }
  return target;
}

function walkGraphqlNode(node, outMap, meta = {}) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) walkGraphqlNode(item, outMap, meta);
    return;
  }

  if (typeof node.opportunities_search?.total_count === 'number') {
    meta.totalCount = node.opportunities_search.total_count;
  }

  const handle = typeof node.handle === 'string' ? node.handle.trim() : null;
  if (handle && /^[a-z0-9_.-]+$/i.test(handle) && !RESERVED_HANDLES.has(handle.toLowerCase())) {
    const key = handle.toLowerCase();
    const existing = outMap.get(key) || { handle };

    const assets = [];
    const scopeEdges = node.structured_scopes?.edges || node.structured_scopes?.nodes || node.in_scope_assets || [];
    if (Array.isArray(scopeEdges)) {
      for (const edge of scopeEdges) {
        const sc = edge?.node || edge;
        if (sc?.eligible_for_submission === false) continue;
        if (sc?.asset_type) assets.push(String(sc.asset_type));
      }
    }
    if (node.structured_scope_stats && typeof node.structured_scope_stats === 'object') {
      for (const [k, count] of Object.entries(node.structured_scope_stats)) {
        if (typeof count === 'number' && count > 0) assets.push(k);
      }
    }

    const extractNum = (...keys) => {
      for (const k of keys) {
        const val = node[k];
        if (typeof val === 'number' && Number.isFinite(val)) return val;
        if (typeof val === 'string' && /^-?\d+(\.\d+)?$/.test(val.trim())) return Number(val);
        if (val && typeof val === 'object' && typeof val.amount === 'number' && Number.isFinite(val.amount)) return val.amount;
      }
      return null;
    };

    const offersBounties =
      typeof node.offers_bounties === 'boolean'
        ? node.offers_bounties
        : node.team_type === 'Engagements::VulnerabilityDisclosureProgram'
          ? false
          : null;

    const parsed = {
      handle,
      name: node.name || null,
      url: `https://hackerone.com/${handle}`,
      payout_min: extractNum('minimum_bounty_table_value', 'min_bounty', 'bounty_min', 'base_bounty'),
      payout_max: extractNum('maximum_bounty_table_value', 'max_bounty', 'bounty_max'),
      offers_bounties: offersBounties,
      team_type: node.team_type ? String(node.team_type) : null,
      submission_state: node.submission_state ? String(node.submission_state) : null,
      state: node.state ? String(node.state) : null,
      triage_active: typeof node.triage_active === 'boolean' ? node.triage_active : null,
      efficiency_pct: extractNum('cached_response_efficiency_percentage', 'response_efficiency_percentage'),
      reports_resolved: extractNum('resolved_report_count', 'resolved_reports_count'),
      hackers_thanked: extractNum('awarded_reporter_count', 'hackers_thanked_count', 'thanked_hackers_count'),
      signal_req: extractNum('required_signal', 'minimum_signal', 'signal_requirement', 'signal_threshold'),
      reports_received_90d: extractNum('reports_received_last_90_days', 'submitted_reports_last_90_days'),
      reports_resolved_90d: extractNum('reports_resolved_last_90_days', 'resolved_reports_last_90_days'),
      gold_standard_safe_harbor: (
        node.gold_standard === true ||
        node.gold_standard_safe_harbor === true ||
        node.declarative_policy?.protected_by_gold_standard_safe_harbor === true
      ) ? true : null,
      asset_types: assets,
      scope_text: node.policy ? String(node.policy).slice(0, 3000) : null,
    };

    outMap.set(key, mergeNonNull(existing, parsed));
  }

  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') walkGraphqlNode(val, outMap, meta);
  }
}

export function attachGraphqlCollector(page) {
  const gqlMap = new Map();
  const meta = { totalCount: null };
  const listener = async res => {
    try {
      const url = res.url();
      if (!/graphql|opportunities/i.test(url)) return;
      const ct = res.headers()['content-type'] || '';
      if (!ct.includes('application/json')) return;
      const json = await res.json().catch(() => null);
      if (json) walkGraphqlNode(json, gqlMap, meta);
    } catch { /* ignore response read errors */ }
  };
  page.on('response', listener);
  return { gqlMap, meta, detach: () => page.off('response', listener) };
}

async function waitCaptchaIfNeeded(page, log, onCaptcha) {
  if (!(await captchaPresent(page))) return false;
  await page.bringToFront();
  log('CAPTCHA / verificación anti-bot detectada: resuélvela en Chrome para continuar...');
  if (onCaptcha) await onCaptcha().catch(() => {});
  while (await captchaPresent(page)) await sleep(4000);
  log('Verificación completada, reanudando escaneo.');
  await sleep(2000);
  return true;
}

export async function fetchOpportunities(page, cfg, log, onCaptcha) {
  const { gqlMap, meta, detach } = attachGraphqlCollector(page);
  const url = cfg.opportunitiesUrl || 'https://hackerone.com/opportunities/all/search';
  const scrollPasses = cfg.scrollPasses ?? 35;
  const scrollMin = cfg.scrollDelayMs?.min ?? 1800;
  const scrollMax = cfg.scrollDelayMs?.max ?? 2800;

  try {
    log('Cargando inventario:', url);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitCaptchaIfNeeded(page, log, onCaptcha);

    await page.waitForFunction(
      () => (document.body?.innerText || '').length > 400 && document.querySelectorAll('a[href]').length > 10,
      { timeout: 30000 }
    ).catch(() => {});
    await sleep(randBetween(scrollMin, scrollMax));

    let prevCount = 0;
    let stableRounds = 0;

    for (let pass = 1; pass <= scrollPasses; pass++) {
      await waitCaptchaIfNeeded(page, log, onCaptcha);

      const nudgeUp = stableRounds > 0;
      const count = await page.evaluate(nudge => {
        const main = document.querySelector('#main-content') || document.querySelector('main, [role="main"], .opportunities-list');
        if (main && main.scrollHeight > main.clientHeight) {
          if (nudge) main.scrollTop = Math.max(0, main.scrollTop - 400);
          main.scrollTop = main.scrollHeight;
        }
        if (nudge) window.scrollBy(0, -300);
        window.scrollTo(0, document.documentElement.scrollHeight);

        const loadBtn = [...document.querySelectorAll('button, a[role="button"]')]
          .find(b => /load more|show more|next/i.test((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')));
        if (loadBtn && !loadBtn.disabled) loadBtn.click();

        return document.querySelectorAll('a[href]').length;
      }, nudgeUp).catch(() => 0);

      await sleep(randBetween(scrollMin, scrollMax));

      const uniqueCards = await page.evaluate(reserved => {
        const resSet = new Set(reserved);
        const seen = new Set();
        for (const a of document.querySelectorAll('a[href]')) {
          const href = a.getAttribute('href') || '';
          const m = href.match(/^(?:https:\/\/hackerone\.com)?(?:\/opportunities\/programs)?\/([a-z0-9_.-]+)(?:[/?#].*)?$/i);
          if (!m) continue;
          const h = m[1].toLowerCase();
          if (resSet.has(h)) continue;
          const card = a.closest('article, li, [data-testid*="opportunity"], [data-testid*="program"], [class*="card" i], [class*="opportunity" i]') || a.parentElement?.parentElement;
          const txt = card?.innerText || '';
          if (txt.length > 30 && (/bounty|efficiency|resolved|see details|policy/i.test(txt))) seen.add(h);
        }
        return seen.size;
      }, [...RESERVED_HANDLES]).catch(() => count);

      const totalKnown = Math.max(uniqueCards, gqlMap.size);
      log(`Escaneando inventario... pasada ${pass}/${scrollPasses} (${totalKnown}/${meta.totalCount || '?'} programas)`);

      if (meta.totalCount && totalKnown >= meta.totalCount) {
        log(`Inventario completo cargado (${totalKnown}/${meta.totalCount} programas).`);
        break;
      }

      if (totalKnown > 0 && totalKnown === prevCount) {
        stableRounds++;
        if (stableRounds >= 5) {
          log(`Scroll completado tras ${pass} pasadas (${totalKnown} programas detectados).`);
          break;
        }
      } else {
        stableRounds = 0;
        prevCount = totalKnown;
      }
    }

    const domCards = await page.evaluate(reserved => {
      const resSet = new Set(reserved);
      const out = new Map();

      const findCard = a => {
        let el = a;
        for (let i = 0; i < 6 && el; i++) {
          const txt = el.innerText || '';
          if (txt.length >= 40 && txt.length <= 2200 && /bounty|efficiency|resolved|see details|safe harbor|policy/i.test(txt)) {
            if (el.querySelectorAll('a[href]').length <= 8) return el;
          }
          el = el.parentElement;
        }
        return a.closest('article, li, div') || a;
      };

      for (const a of document.querySelectorAll('a[href]')) {
        const href = a.getAttribute('href') || '';
        const m = href.match(/^(?:https:\/\/hackerone\.com)?(?:\/opportunities\/programs)?\/([a-z0-9_.-]+)(?:\/(?:policy_scopes|policy|opportunities|embedded_submissions).*)?(?:[?#].*)?$/i);
        if (!m) continue;
        const handle = m[1];
        const key = handle.toLowerCase();
        if (resSet.has(key)) continue;

        const card = findCard(a);
        const rawText = (card?.innerText || '').replace(/\u00a0/g, ' ').trim();
        if (!rawText || rawText.length < 20) continue;
        if (!/bounty|efficiency|resolved|see details|policy|safe harbor/i.test(rawText)) continue;

        const lines = rawText.split('\n').map(s => s.trim()).filter(Boolean);
        const nameCandidate = lines.find(l => l.length >= 2 && l.length <= 80 && !/^(see details|bounty|new|managed|gold standard)/i.test(l)) || handle;

        const effMatch = rawText.match(/(\d{1,3})\s*%\s*(?:response\s*)?efficiency/i) || rawText.match(/efficiency[^0-9]{0,15}(\d{1,3})\s*%/i);
        const resMatch = rawText.match(/(\d[\d,]*)\s+reports?\s+resolved/i);
        const thankedMatch = rawText.match(/(\d[\d,]*)\s+hackers?\s+thanked/i);
        const bountyLine = lines.find(l => /(\$\s*[\d,]+|see\s+policy(?:\s+page)?\s+for\s+bount)/i.test(l)) || '';

        const prev = out.get(key) || {};
        if (!prev.raw_text || rawText.length > prev.raw_text.length) {
          out.set(key, {
            handle,
            name: nameCandidate,
            url: `https://hackerone.com/${handle}`,
            bounty_label: bountyLine,
            efficiency_pct: effMatch ? Number(effMatch[1]) : null,
            reports_resolved: resMatch ? Number(resMatch[1].replace(/,/g, '')) : null,
            hackers_thanked: thankedMatch ? Number(thankedMatch[1].replace(/,/g, '')) : null,
            raw_text: rawText,
          });
        }
      }
      return [...out.values()];
    }, [...RESERVED_HANDLES]);

    const merged = new Map();
    for (const [k, v] of gqlMap.entries()) merged.set(k, { ...v });
    for (const card of domCards) {
      const k = card.handle.toLowerCase();
      merged.set(k, mergeNonNull(merged.get(k) || {}, card));
    }

    return [...merged.values()].sort((a, b) =>
      (a.handle || '').localeCompare(b.handle || '', 'en', { sensitivity: 'base' })
    );
  } finally {
    detach();
  }
}

export async function enrichCandidateDetails(page, candidate, cfg, log, onCaptcha) {
  const { gqlMap, detach } = attachGraphqlCollector(page);
  const dMin = cfg.detailDelayMs?.min ?? 1500;
  const dMax = cfg.detailDelayMs?.max ?? 2800;
  const targetUrl = candidate.url || `https://hackerone.com/${candidate.handle}`;

  try {
    await sleep(randBetween(dMin, dMax));
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await waitCaptchaIfNeeded(page, log, onCaptcha);

    await page.waitForFunction(
      () => {
        const t = document.body?.innerText || '';
        return (
          t.length > 600 &&
          /reports?\s*received\s*\|\s*90\s*days|last\s*report\s*resolved|hackers?\s*thanked/i.test(t)
        );
      },
      { timeout: 15000 }
    ).catch(() => {});
    await sleep(1500);

    const hasStructuredAssets = Array.isArray(candidate.asset_types) && candidate.asset_types.length > 0;
    const alreadyGold = candidate.gold_standard_safe_harbor === true || candidate.safe_harbor === 'gold';

    const detail = await page.evaluate(needScopeFallback => {
      const text = (document.body?.innerText || '').replace(/\u00a0/g, ' ');

      const sigMatch =
        text.match(/signal\s*(?:requirement|threshold|required)?\s*(?:is|:|>=|≥|of)?\s*(-?\d+(?:\.\d+)?)/i) ||
        text.match(/minimum\s+signal\s*(?:of|:|>=|≥)?\s*(-?\d+(?:\.\d+)?)/i);

      // 90-day received / resolved metrics (avoid matching "Last report resolved X days/months ago")
      let rec90 = null;
      let res90 = null;
      const recMatch =
        text.match(/reports?\s*received\s*\|\s*90\s*days\s*[:\t ]*(\d[\d,]*)/i) ||
        text.match(/(\d[\d,]*)\s*(?:reports?\s*received|submissions?\s*received)\s*(?:in\s*(?:the\s*)?last\s*90\s*days|\|\s*90\s*days)/i);
      const res90Match =
        text.match(/reports?\s*resolved\s*\|\s*90\s*days\s*[:\t ]*(\d[\d,]*)/i) ||
        text.match(/(\d[\d,]*)\s*reports?\s*resolved\s*(?:in\s*(?:the\s*)?last\s*90\s*days|\|\s*90\s*days)/i);
      if (recMatch) rec90 = Number(recMatch[1].replace(/,/g, ''));
      if (res90Match) res90 = Number(res90Match[1].replace(/,/g, ''));

      const hasGoldSafeHarbor = /gold\s+standard\s+safe\s+harbor/i.test(text);
      const hasSafeHarbor = hasGoldSafeHarbor || /safe\s+harbor/i.test(text);
      const hasHeavyExclusions =
        /(?:wildcard|\*\.[a-z0-9-]+)[\s\S]{0,160}(?:exclud|out\s+of\s+scope|ineligible|except)|(?:out\s+of\s+scope|exclud(?:ed|ing))[\s\S]{0,160}(?:wildcard|all\s+subdomains?|\*\.[a-z0-9-]+)/i.test(text);

      const closingMatch = text.match(/(ends?\s+in\s+\d+\s*(?:days?|hours?|weeks?|d|h)|stops?\s+accepting\s+submissions|no\s+longer\s+accepting\s+submissions|\bmigrating\b|(?:program|bounty)\s+migration|closing\s+soon|program\s+is\s+closing)/i);

      let assetTags = [];
      let scopeText = null;
      if (needScopeFallback) {
        const scopeEl = document.querySelector('[data-testid*="scope"], #scope, [class*="scope-table" i]');
        scopeText = scopeEl ? scopeEl.innerText : '';
        if (scopeText) {
          for (const kw of ['API', 'Wildcard', 'Domain', 'URL', 'Smart Contract', 'Blockchain', 'Android', 'iOS', 'Source Code', 'Executable', 'Hardware']) {
            if (new RegExp(`\\b${kw.replace(/\s+/g, '\\s+')}\\b`, 'i').test(scopeText)) assetTags.push(kw);
          }
        }
      }

      return {
        signal_req: sigMatch ? Number(sigMatch[1]) : null,
        reports_received_90d: rec90,
        reports_resolved_90d: res90,
        safe_harbor: hasGoldSafeHarbor ? 'gold' : hasSafeHarbor ? 'partial' : null,
        has_heavy_wildcard_exclusions: hasHeavyExclusions || null,
        ends_in_text: closingMatch ? closingMatch[1].trim() : null,
        ...(needScopeFallback && assetTags.length ? { asset_types: assetTags } : {}),
        ...(scopeText ? { scope_text: scopeText.slice(0, 4000) } : {}),
      };
    }, !hasStructuredAssets);

    const key = (candidate.handle || '').toLowerCase();
    const gqlDetail = gqlMap.get(key) || {};
    const merged = mergeNonNull({ ...candidate }, gqlDetail);

    const structuredAssets = Array.isArray(merged.asset_types) && merged.asset_types.length > 0;
    if (structuredAssets) {
      delete detail.asset_types;
      delete detail.scope_text;
    }
    if (alreadyGold || merged.gold_standard_safe_harbor === true) {
      detail.safe_harbor = 'gold';
    }

    return mergeNonNull(merged, detail);
  } catch (e) {
    log(`Aviso leyendo detalle de ${candidate.handle}: ${e.message}`);
    return candidate;
  } finally {
    detach();
  }
}
