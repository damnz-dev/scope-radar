const sleep = ms => new Promise(r => setTimeout(r, ms));

async function post(url, body) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ allowed_mentions: { parse: [] }, ...body }),
    });
    if (r.status === 429) {
      const j = await r.json().catch(() => ({}));
      await sleep(((j.retry_after || 2) + 0.5) * 1000);
      continue;
    }
    if (!r.ok) throw new Error('Discord respondió ' + r.status);
    return;
  }
  throw new Error('Discord: límite de mensajes');
}

export const text = (cfg, msg) => post(cfg.webhookUrl, { content: msg });

const TIER_COLOR = {
  Alta: 0x2ecc71,
  Media: 0x3498db,
  Baja: 0x95a5a6,
};

function formatPayout(p) {
  if (p.bounty_label) return p.bounty_label;
  if (p.payout_min != null && p.payout_max != null) {
    return `$${p.payout_min.toLocaleString('en-US')} – $${p.payout_max.toLocaleString('en-US')}`;
  }
  if (p.payout_min != null) return `$${p.payout_min.toLocaleString('en-US')}+`;
  if (p.payout_max != null) return `Up to $${p.payout_max.toLocaleString('en-US')}`;
  return 'N/D';
}

function formatSafeHarbor(val) {
  if (val === 'gold') return 'Gold Standard';
  if (val === 'partial') return 'Sí (Parcial)';
  return 'N/D';
}

export async function sendOpportunityReport(cfg, report) {
  const { profile, totalScanned, top, survivors, discarded, discardByReason, activeAudit, stats } = report;

  const topReasons = Object.entries(discardByReason || {})
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en'))
    .slice(0, 5)
    .map(([reason, count]) => `${reason}: ${count}`)
    .join(' · ');

  const auditLine = activeAudit
    ? `• Filtro "activo": **${activeAudit.discardedInactiveTotal}** inactivos (VDP/offers_bounties=false: ${activeAudit.byOffersBountiesFalse}, estado/submission_state: ${activeAudit.bySubmissionStateOrPaused}, texto cierre/migración: ${activeAudit.byClosingTextNotice}, override texto: ${activeAudit.byTextOverrideOverGraphql}) · **${activeAudit.discardedOtherReasonsOnly}** activos descartados por otros criterios`
    : null;

  const medianLine = stats?.count
    ? `Mediana cohorte válido: mín \`$${Math.round(stats.medianMinBounty ?? 0)}\` · resueltos \`${Math.round(stats.medianResolved ?? 0)}\` · efficiency \`${Math.round(stats.medianEfficiency ?? 0)}%\``
    : 'Sin cohorte válido para medianas.';

  const profileLine = profile?.name
    ? `• Perfil activo: ${profile.emoji || '🎯'} **${profile.name}** (\`${profile.id}\`)`
    : null;

  const headerLines = [
    `🛰️ **Scope Radar — Reporte Único Completado**`,
    ...(profileLine ? [profileLine] : []),
    `• Escaneados: **${totalScanned}** | Descartados: **${discarded.length}** | Supervivientes: **${survivors.length}** | Top mostrado: **${top.length}**`,
    ...(auditLine ? [auditLine] : []),
    `• ${medianLine}`,
    ...(topReasons ? [`• Principales descartes: ${topReasons}`] : []),
  ];

  if (!top.length) {
    await post(cfg.webhookUrl, {
      content: headerLines.join('\n') + '\n\n⚠️ Ningún programa superó todos los filtros de descarte en esta ejecución.',
    });
    return;
  }

  for (let i = 0; i < top.length; i += 10) {
    const embeds = top.slice(i, i + 10).map((p, idx) => {
      const rank = i + idx + 1;
      const eff = p.efficiency_pct != null ? `${p.efficiency_pct}%` : 'N/D';
      const res = p.reports_resolved != null ? p.reports_resolved : 'N/D';
      const sig = p.signal_req != null ? p.signal_req : 'Sin req / N/D';
      const assets = p.asset_types?.length ? p.asset_types.join(', ') : 'N/D';
      const why = (p.breakdown || []).map(b => `• ${b}`).join('\n');

      return {
        title: `#${rank} · ${p.name} (Score: ${p.score}/100 · Prioridad ${p.tier})`.slice(0, 250),
        url: p.url,
        color: TIER_COLOR[p.tier] ?? 0x95a5a6,
        description: [
          `**Payout:** ${formatPayout(p)}`,
          `**Efficiency:** ${eff} · **Resueltos:** ${res} · **Signal req:** ${sig}`,
          `**Assets:** ${assets} · **Safe Harbor:** ${formatSafeHarbor(p.safe_harbor)}`,
          ...(why ? [`\n**Por qué destaca:**\n${why}`] : []),
        ].join('\n').slice(0, 4000),
      };
    });

    await post(cfg.webhookUrl, {
      content: i === 0 ? headerLines.join('\n') : undefined,
      embeds,
    });
    await sleep(1200);
  }
}
