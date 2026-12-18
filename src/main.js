import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { fetchOpportunities, enrichCandidateDetails } from './reader.js';
import { parseRawProgram, applyDiscardFilters, scoreProgram, computeCohortStats, rankTop } from './engine.js';
import { HACKER_PROFILES, PROFILE_IDS, listProfiles, resolveProfileConfig } from './profiles.js';
import * as D from './discord.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');

function loadRawConfig() {
  const examplePath = path.join(root, 'config.example.json');
  const basePath = path.join(root, 'config.json');
  const localPath = path.join(root, 'config.local.json');
  const fallback = fs.existsSync(examplePath) ? JSON.parse(fs.readFileSync(examplePath, 'utf8')) : {};
  const base = fs.existsSync(basePath) ? JSON.parse(fs.readFileSync(basePath, 'utf8')) : fallback;
  const local = fs.existsSync(localPath) ? JSON.parse(fs.readFileSync(localPath, 'utf8')) : {};
  const merged = {
    ...base,
    ...local,
    filters: { ...(base.filters || {}), ...(local.filters || {}) },
    scoring: {
      ...(base.scoring || {}),
      ...(local.scoring || {}),
      weights: { ...(base.scoring?.weights || {}), ...(local.scoring?.weights || {}) },
      assetWeights: { ...(base.scoring?.assetWeights || {}), ...(local.scoring?.assetWeights || {}) },
    },
  };
  if (process.env.DISCORD_WEBHOOK_URL) {
    merged.webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  }
  return merged;
}

function parseCliArgs(argv) {
  const args = {
    help: false,
    listProfiles: false,
    interactive: false,
    dryRun: false,
    profile: null,
    topN: null,
    filters: {},
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--list-profiles') args.listProfiles = true;
    else if (a === '--interactive' || a === '-i') args.interactive = true;
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--profile' && argv[i + 1]) args.profile = argv[++i];
    else if (a.startsWith('--profile=')) args.profile = a.slice('--profile='.length);
    else if (a === '--top' && argv[i + 1]) args.topN = Number(argv[++i]);
    else if (a === '--min-bounty' && argv[i + 1]) args.filters.minLowestBountyUsd = Number(argv[++i]);
    else if (a === '--max-signal' && argv[i + 1]) args.filters.maxSignalRequirement = Number(argv[++i]);
    else if (a === '--min-eff' && argv[i + 1]) args.filters.minEfficiencyPct = Number(argv[++i]);
    else if (a === '--allow-web3') args.filters.discardPureWeb3OrCryptoOnly = false;
    else if (a === '--no-web3') args.filters.discardPureWeb3OrCryptoOnly = true;
  }
  return args;
}

function printHelp() {
  console.log(`
Scope Radar — Escáner determinista de programas HackerOne por perfil de auditor de seguridad

Uso:
  node src/main.js [opciones]

Opciones:
  --profile <id>     Perfil a usar (${PROFILE_IDS.join(' | ')})
  --interactive, -i  Menú interactivo para elegir perfil y ajustar filtros
  --list-profiles    Muestra los 5 perfiles disponibles con sus filtros y pesos
  --top <n>          Cantidad de programas en el Top (ej. 10)
  --min-bounty <usd> Override del payout mínimo en USD
  --max-signal <n>   Override del Signal requirement máximo
  --min-eff <pct>    Override de Response Efficiency mínima (%)
  --allow-web3       No descartar programas puramente Web3 / Smart Contracts
  --dry-run          Ejecuta sin enviar a Discord (guarda en data/last_report.json)
  --help, -h         Muestra esta ayuda
`);
}

function printProfilesTable() {
  console.log('\nPerfiles disponibles en H1 Radar:\n');
  listProfiles().forEach((p, idx) => {
    const f = p.filters;
    const assets = Object.entries(p.scoring.assetWeights || {})
      .map(([k, v]) => `${k}(+${v})`)
      .join(', ');
    console.log(`  [${idx + 1}] ${p.emoji} ${p.id} — ${p.name}`);
    console.log(`      ${p.description}`);
    console.log(
      `      Filtros: Signal <= ${f.maxSignalRequirement} | Eff >= ${f.minEfficiencyPct}% | ` +
      `Ratio90d <= ${f.maxReceivedToResolvedRatio90d}:1 | MinBounty >= $${f.minLowestBountyUsd} | ` +
      `Web3Only=${f.discardPureWeb3OrCryptoOnly ? 'Descartar' : 'Permitir'}`
    );
    console.log(`      Assets prioritarios: ${assets}\n`);
  });
}

async function promptProfileSelection(baseCfg, cli) {
  printProfilesTable();
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const defaultId = cli.profile || baseCfg.profile || 'web_api';
    const answer = (await rl.question(`Elige perfil [1-${PROFILE_IDS.length} o ID] (Enter = ${defaultId}): `)).trim();
    let selected = defaultId;
    if (answer) {
      const num = Number(answer);
      if (Number.isInteger(num) && num >= 1 && num <= PROFILE_IDS.length) {
        selected = PROFILE_IDS[num - 1];
      } else if (HACKER_PROFILES[answer]) {
        selected = answer;
      } else {
        throw new Error(`Selección inválida "${answer}".`);
      }
    }

    const preview = resolveProfileConfig(baseCfg, { ...cli, profile: selected });
    const minB = (await rl.question(`Payout mínimo USD (Enter = $${preview.filters.minLowestBountyUsd}): `)).trim();
    if (minB !== '' && Number.isFinite(Number(minB))) cli.filters.minLowestBountyUsd = Number(minB);

    const maxS = (await rl.question(`Signal máximo (Enter = ${preview.filters.maxSignalRequirement}): `)).trim();
    if (maxS !== '' && Number.isFinite(Number(maxS))) cli.filters.maxSignalRequirement = Number(maxS);

    const topN = (await rl.question(`Cantidad en Top (Enter = ${preview.topN}): `)).trim();
    if (topN !== '' && Number.isInteger(Number(topN)) && Number(topN) > 0) cli.topN = Number(topN);

    cli.profile = selected;
  } finally {
    rl.close();
  }
}

const save = (f, v) => {
  fs.mkdirSync(dataDir, { recursive: true });
  const p = path.join(dataDir, f);
  fs.writeFileSync(p + '.tmp', JSON.stringify(v, null, 2));
  fs.renameSync(p + '.tmp', p);
};
const log = (...a) => {
  fs.mkdirSync(dataDir, { recursive: true });
  const l = `[${new Date().toLocaleTimeString()}] ${a.join(' ')}`;
  console.log(l);
  fs.appendFileSync(path.join(dataDir, 'log.txt'), l + '\n');
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

function chromeExe(cfg) {
  const e = process.env;
  return [
    cfg.chromePath,
    `${e.PROGRAMFILES}\\Google\\Chrome\\Application\\chrome.exe`,
    `${e['PROGRAMFILES(X86)']}\\Google\\Chrome\\Application\\chrome.exe`,
    `${e.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(p => p && fs.existsSync(p));
}

// Chrome real con perfil propio: el usuario ve la ventana e inicia sesión si hace falta
async function connect(cfg) {
  for (let i = 0; i < 30; i++) {
    try {
      return await puppeteer.connect({ browserURL: `http://127.0.0.1:${cfg.debugPort}`, defaultViewport: null });
    } catch {
      if (i === 0) {
        const exe = chromeExe(cfg);
        if (!exe) throw new Error('No encuentro Chrome: indica la ruta en config.json (chromePath)');
        const profile = path.join(process.env.LOCALAPPDATA || os.homedir(), 'H1Radar', 'chrome-profile');
        spawn(
          exe,
          [`--remote-debugging-port=${cfg.debugPort}`, `--user-data-dir=${profile}`, '--no-first-run'],
          { detached: true, stdio: 'ignore' }
        ).unref();
      }
      await sleep(1000);
    }
  }
  throw new Error('No pude conectar con Chrome');
}

async function runOnce(cfg, dryRun = false) {
  const meta = cfg.profileMeta;
  if (!dryRun) {
    await D.text(cfg, `🛰️ **H1 Radar** conectado (${meta.emoji} **${meta.name}**). Iniciando escaneo lento en hackerone.com/opportunities/all...`)
      .catch(e => {
        console.error('No pude escribir en Discord:', e.message);
        process.exit(1);
      });
  } else {
    log(`Modo --dry-run activo (no se enviará a Discord). Perfil: ${meta.id}`);
  }

  const browser = await connect(cfg);
  log(`Conectado a Chrome. Perfil activo: ${meta.id} (${meta.name})`);

  try {
    const pages = await browser.pages();
    const page = pages.find(p => p.url().startsWith('https://hackerone.com')) || pages[0] || await browser.newPage();

    const onCaptcha = () =>
      dryRun
        ? Promise.resolve(log('⚠️ CAPTCHA detectado en Chrome: resuélvelo para continuar.'))
        : D.text(cfg, '⚠️ Verificación anti-bot / CAPTCHA en HackerOne: resuélvela en Chrome para continuar.');

    // Paso 1: Escaneo lento del listado
    const rawListings = await fetchOpportunities(page, cfg, log, onCaptcha);
    log(`Listado leído: ${rawListings.length} programas encontrados.`);

    if (!rawListings.length) {
      if (!dryRun) {
        await D.text(cfg, '⚠️ H1 Radar no encontró programas en el listado. Revisa si Chrome cargó la página correctamente.');
      }
      return;
    }

    rawListings.sort((a, b) => (a.handle || '').localeCompare(b.handle || '', 'en', { sensitivity: 'base' }));

    const prelimDiscarded = [];
    const prelimValid = [];

    for (const raw of rawListings) {
      const parsed = parseRawProgram(raw);
      const check = applyDiscardFilters(parsed, cfg);
      if (check.discarded) prelimDiscarded.push(raw);
      else prelimValid.push({ raw, parsed });
    }

    const prelimStats = computeCohortStats(prelimValid.map(x => x.parsed));
    const prelimCandidates = prelimValid.map(({ raw, parsed }) => ({
      raw,
      parsed,
      prelimScore: scoreProgram(parsed, prelimStats, cfg).score,
    }));

    prelimCandidates.sort((a, b) =>
      b.prelimScore - a.prelimScore ||
      a.parsed.name.localeCompare(b.parsed.name, 'en', { sensitivity: 'base' }) ||
      (a.parsed.handle || '').localeCompare(b.parsed.handle || '', 'en', { sensitivity: 'base' })
    );
    const maxDetails = cfg.maxDetailPages ?? 40;
    const toEnrich = prelimCandidates.slice(0, maxDetails).map(x => x.raw);
    const skippedEnrich = prelimCandidates.slice(maxDetails).map(x => x.raw);

    log(
      `Filtro preliminar: ${prelimDiscarded.length} descartados en card · ` +
      `${prelimCandidates.length} candidatos (inspeccionando detalle de ${toEnrich.length}).`
    );

    // Paso 2: Lectura lenta del detalle de cada candidato
    const enriched = [];
    for (let i = 0; i < toEnrich.length; i++) {
      const c = toEnrich[i];
      log(`[${i + 1}/${toEnrich.length}] Revisando detalle de ${c.handle}...`);
      const full = await enrichCandidateDetails(page, c, cfg, log, onCaptcha);
      enriched.push(full);
    }

    const eligibleHandles = new Set(enriched.map(x => (x.handle || '').toLowerCase()));
    const allPrograms = [...prelimDiscarded, ...enriched, ...skippedEnrich];
    const report = rankTop(allPrograms, cfg, cfg.topN ?? 10, { eligibleHandles });
    const a = report.activeAudit;
    const nowIso = new Date().toISOString();

    save('last_report.json', { generatedAt: nowIso, ...report });

    log(
      `Filtro "activo": ${a.discardedInactiveTotal} inactivos | ` +
      `${a.discardedOtherReasonsOnly} activos descartados por otros criterios.`
    );
    log(
      `Análisis terminado. Escaneados: ${report.totalScanned} | ` +
      `Descartados: ${report.discarded.length} | Supervivientes: ${report.survivors.length} | ` +
      `Top: ${report.top.length}`
    );

    if (dryRun) {
      console.log('\nTop seleccionado (--dry-run):');
      report.top.forEach((p, idx) => {
        console.log(`  #${idx + 1} ${p.name} (${p.score}/100 · ${p.tier}) — ${p.url}`);
      });
    } else {
      await D.sendOpportunityReport(cfg, report);
      log('Reporte enviado a Discord. Cerrando H1 Radar.');
    }
  } finally {
    await browser.disconnect().catch(() => {});
  }
}

async function main() {
  const cli = parseCliArgs(process.argv.slice(2));
  if (cli.help) {
    printHelp();
    return;
  }
  if (cli.listProfiles) {
    printProfilesTable();
    return;
  }

  const rawCfg = loadRawConfig();
  if (cli.interactive) {
    await promptProfileSelection(rawCfg, cli);
  }

  const cfg = resolveProfileConfig(rawCfg, cli);
  const hasWebhook = /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(cfg.webhookUrl || '');
  if (!cli.dryRun && !hasWebhook) {
    console.error('Falta webhookUrl válido (config.local.json, config.json o DISCORD_WEBHOOK_URL). Usa --dry-run para probar sin Discord.');
    process.exit(1);
  }

  await runOnce(cfg, cli.dryRun);
}

main()
  .then(() => process.exit(0))
  .catch(async e => {
    log('Error fatal:', e.message);
    process.exit(1);
  });
