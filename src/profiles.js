export const HACKER_PROFILES = {
  beginner: {
    id: 'beginner',
    emoji: '🌱',
    name: 'Rookie / First-Bounty Hunter',
    description: 'Sin requisitos de Signal, baja competencia y alta eficiencia de respuesta en assets Web2 accesibles.',
    filters: {
      maxSignalRequirement: 0.0,
      minEfficiencyPct: 60,
      maxReceivedToResolvedRatio90d: 120,
      minLowestBountyUsd: 50,
      discardSeePolicyForBounty: true,
      discardClosingOrMigrating: true,
      discardPureWeb3OrCryptoOnly: true,
    },
    scoring: {
      lowCompetitionMaxResolved: 40,
      highEfficiencyMinPct: 80,
      goodMinBountyUsd: 50,
      goodMaxBountyUsd: 1000,
      weights: {
        comboLowCompHighEff: 38,
        lowComp: 22,
        medComp: 12,
        highEff: 20,
        medEff: 12,
        lowEff: 5,
        assetCap: 22,
        goodRangePayout: 14,
        goodMinPayout: 8,
        goodMaxPayout: 5,
        aboveMedianPayout: 4,
        goldSafeHarbor: 14,
        partialSafeHarbor: 6,
        heavyWildcardPenalty: 12,
        specializedAssetPenalty: 10,
      },
      assetWeights: {
        Web: 10,
        URL: 10,
        Domain: 8,
        API: 8,
        Wildcard: 6,
      },
    },
  },

  web_api: {
    id: 'web_api',
    emoji: '🎯',
    name: 'Web & API Pentester',
    description: 'Prioriza APIs, Wildcards y aplicaciones Web2 modernas con buen balance de eficiencia y pagos.',
    filters: {
      maxSignalRequirement: 1.5,
      minEfficiencyPct: 55,
      maxReceivedToResolvedRatio90d: 180,
      minLowestBountyUsd: 100,
      discardSeePolicyForBounty: true,
      discardClosingOrMigrating: true,
      discardPureWeb3OrCryptoOnly: true,
    },
    scoring: {
      lowCompetitionMaxResolved: 30,
      highEfficiencyMinPct: 85,
      goodMinBountyUsd: 100,
      goodMaxBountyUsd: 2500,
      weights: {
        comboLowCompHighEff: 32,
        lowComp: 18,
        medComp: 10,
        highEff: 18,
        medEff: 10,
        lowEff: 4,
        assetCap: 28,
        goodRangePayout: 18,
        goodMinPayout: 10,
        goodMaxPayout: 8,
        aboveMedianPayout: 5,
        goldSafeHarbor: 12,
        partialSafeHarbor: 5,
        heavyWildcardPenalty: 14,
        specializedAssetPenalty: 8,
      },
      assetWeights: {
        API: 14,
        Wildcard: 12,
        URL: 9,
        Web: 9,
        Domain: 8,
      },
    },
  },

  high_roller: {
    id: 'high_roller',
    emoji: '💎',
    name: 'High-Bounty / Critical Hunter',
    description: 'Enfocado en techos altos ($5k–$10k+) y mínimos sólidos ($200+), tolerando más competencia y Signal.',
    filters: {
      maxSignalRequirement: 3.0,
      minEfficiencyPct: 50,
      maxReceivedToResolvedRatio90d: 250,
      minLowestBountyUsd: 200,
      discardSeePolicyForBounty: true,
      discardClosingOrMigrating: true,
      discardPureWeb3OrCryptoOnly: false,
    },
    scoring: {
      lowCompetitionMaxResolved: 25,
      highEfficiencyMinPct: 80,
      goodMinBountyUsd: 250,
      goodMaxBountyUsd: 10000,
      weights: {
        comboLowCompHighEff: 20,
        lowComp: 12,
        medComp: 8,
        highEff: 15,
        medEff: 9,
        lowEff: 4,
        assetCap: 20,
        goodRangePayout: 36,
        goodMinPayout: 20,
        goodMaxPayout: 22,
        aboveMedianPayout: 10,
        goldSafeHarbor: 10,
        partialSafeHarbor: 4,
        heavyWildcardPenalty: 10,
        specializedAssetPenalty: 0,
      },
      assetWeights: {
        API: 10,
        Wildcard: 10,
        'Source Code': 8,
        URL: 6,
        Web: 6,
        Domain: 6,
        'Smart Contract': 6,
      },
    },
  },

  mobile_iot: {
    id: 'mobile_iot',
    emoji: '📱',
    name: 'Mobile, Binary & IoT Hunter',
    description: 'Prioriza Android, iOS, binarios/ejecutables, Hardware/IoT y código fuente fuera de la saturación web.',
    filters: {
      maxSignalRequirement: 2.0,
      minEfficiencyPct: 45,
      maxReceivedToResolvedRatio90d: 220,
      minLowestBountyUsd: 50,
      discardSeePolicyForBounty: true,
      discardClosingOrMigrating: true,
      discardPureWeb3OrCryptoOnly: false,
    },
    scoring: {
      lowCompetitionMaxResolved: 35,
      highEfficiencyMinPct: 80,
      goodMinBountyUsd: 100,
      goodMaxBountyUsd: 2500,
      weights: {
        comboLowCompHighEff: 26,
        lowComp: 16,
        medComp: 10,
        highEff: 14,
        medEff: 8,
        lowEff: 3,
        assetCap: 35,
        goodRangePayout: 18,
        goodMinPayout: 10,
        goodMaxPayout: 8,
        aboveMedianPayout: 5,
        goldSafeHarbor: 10,
        partialSafeHarbor: 4,
        heavyWildcardPenalty: 6,
        specializedAssetPenalty: 0,
      },
      assetWeights: {
        Android: 14,
        iOS: 14,
        Hardware: 14,
        Mobile: 12,
        Executable: 12,
        'Source Code': 12,
        API: 8,
      },
    },
  },

  web3_crypto: {
    id: 'web3_crypto',
    emoji: '⛓️',
    name: 'Web3 / Smart Contract Auditor',
    description: 'Diseñado para Smart Contracts, Blockchain, DeFi, ZK y protocolos criptográficos sin descartarlos.',
    filters: {
      maxSignalRequirement: 2.5,
      minEfficiencyPct: 40,
      maxReceivedToResolvedRatio90d: 250,
      minLowestBountyUsd: 100,
      discardSeePolicyForBounty: true,
      discardClosingOrMigrating: true,
      discardPureWeb3OrCryptoOnly: false,
    },
    scoring: {
      lowCompetitionMaxResolved: 30,
      highEfficiencyMinPct: 80,
      goodMinBountyUsd: 200,
      goodMaxBountyUsd: 10000,
      weights: {
        comboLowCompHighEff: 22,
        lowComp: 14,
        medComp: 8,
        highEff: 14,
        medEff: 8,
        lowEff: 3,
        assetCap: 35,
        goodRangePayout: 26,
        goodMinPayout: 14,
        goodMaxPayout: 16,
        aboveMedianPayout: 6,
        goldSafeHarbor: 12,
        partialSafeHarbor: 5,
        heavyWildcardPenalty: 6,
        specializedAssetPenalty: 0,
      },
      assetWeights: {
        'Smart Contract': 18,
        Blockchain: 16,
        'Source Code': 10,
        API: 6,
        Domain: 4,
      },
    },
  },
};

export const PROFILE_IDS = Object.keys(HACKER_PROFILES);

export function listProfiles() {
  return PROFILE_IDS.map(id => {
    const p = HACKER_PROFILES[id];
    return {
      id: p.id,
      emoji: p.emoji,
      name: p.name,
      description: p.description,
      filters: structuredClone(p.filters),
      scoring: structuredClone(p.scoring),
    };
  });
}

export function resolveProfileConfig(baseCfg = {}, overrides = {}) {
  const requestedId = overrides.profile || baseCfg.profile || 'web_api';
  const profile = HACKER_PROFILES[requestedId];
  if (!profile) {
    throw new Error(`Perfil desconocido "${requestedId}". Opciones válidas: ${PROFILE_IDS.join(', ')}`);
  }

  const resolvedFilters = {
    ...structuredClone(profile.filters),
    ...(baseCfg.filters || {}),
    ...(overrides.filters || {}),
  };

  const baseScoring = structuredClone(profile.scoring);
  const cfgScoring = baseCfg.scoring || {};
  const ovScoring = overrides.scoring || {};

  const resolvedScoring = {
    ...baseScoring,
    ...cfgScoring,
    ...ovScoring,
    weights: {
      ...baseScoring.weights,
      ...(cfgScoring.weights || {}),
      ...(ovScoring.weights || {}),
    },
    assetWeights: {
      ...baseScoring.assetWeights,
      ...(cfgScoring.assetWeights || {}),
      ...(ovScoring.assetWeights || {}),
    },
  };

  return {
    ...baseCfg,
    profile: profile.id,
    profileMeta: {
      id: profile.id,
      emoji: profile.emoji,
      name: profile.name,
      description: profile.description,
    },
    topN: overrides.topN ?? baseCfg.topN ?? 10,
    filters: resolvedFilters,
    scoring: resolvedScoring,
  };
}
