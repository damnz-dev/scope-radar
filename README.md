# Scope Radar

[![CI](https://github.com/damnz-dev/scope-radar/actions/workflows/test.yml/badge.svg)](https://github.com/damnz-dev/scope-radar/actions/workflows/test.yml)

Escáner determinista y de baja cadencia para [HackerOne Opportunities](https://hackerone.com/opportunities/all/search) basado en Chrome real (`puppeteer-core`), diseñado para filtrar, puntuar y priorizar programas de bug bounty según **5 perfiles de auditor de seguridad** y enviar el ranking final a Discord (o mostrarlo localmente con `--dry-run`).

---

## Qué es y para qué sirve

Buscar buenos programas en HackerOne suele implicar revisar cientos de tarjetas manualmente para descartar VDPs sin recompensa, programas pausados, scopes con requisitos de `Signal` altos o nichos fuera de tu stack. **Scope Radar** automatiza exclusivamente esa **clasificación previa**:

- Se conecta a tu ventana real de Chrome (perfil aislado) para leer el listado público de oportunidades a ritmo lento con *jitter*.
- Valida estado **activo** real (cruzando GraphQL con avisos visibles de cierre o migración).
- Inspecciona el detalle de los mejores candidatos (`Signal requirement`, ratio recibido/resuelto en 90 días, `Gold Standard Safe Harbor`, exclusiones de Wildcard).
- Calcula estadísticas del cohorte (mediana y MAD) y genera un **Top N determinista** adaptado al perfil elegido.

> **Disclaimer ético:** Scope Radar **únicamente lee información pública** del directorio de oportunidades para ayudar a priorizar objetivos legítimos de bug bounty. **No** ejecuta escaneos activos contra objetivos, **no** explota vulnerabilidades y **no** automatiza el envío de reportes. Respeta siempre los términos de servicio de la plataforma y las políticas de cada programa.

---

## Instalación

**Requisitos:**
- Node.js `>= 18`
- **Google Chrome** instalado (o cualquier navegador basado en Chromium compatible con CDP en el puerto `9223`, como Brave, indicando su ejecutable en `chromePath` dentro de `config.local.json`)

```bash
git clone https://github.com/damnz-dev/scope-radar.git
cd scope-radar
npm install
```

---

## Configuración

Los secretos y ajustes locales **no se guardan** en `config.json`:

1. **Archivo local (recomendado):** copia la plantilla y añade tu webhook de Discord:
   ```bash
   cp config.example.json config.local.json
   ```
   *(En Windows PowerShell: `Copy-Item config.example.json config.local.json`)*

2. **Variable de entorno (opcional):** puedes definir `DISCORD_WEBHOOK_URL` en tu shell o usando `.env.example` como referencia:
   ```powershell
   $env:DISCORD_WEBHOOK_URL = "https://discord.com/api/webhooks/YOUR_WEBHOOK_ID/YOUR_WEBHOOK_TOKEN"
   ```

> `config.json`, `config.local.json`, `.env`, `data/` (salvo `.gitkeep`), `node_modules/`, `chrome-profile/` y `*.log` están excluidos en `.gitignore`. Si no existe `config.json`, el proyecto usa automáticamente `config.example.json` como base.

---

## Los 5 Perfiles de Auditor de Seguridad

| ID | Perfil | Enfoque principal | Signal máx. | Payout mín. | Web3 puro |
|---|---|---|---|---|---|
| `beginner` | 🌱 **Rookie / First-Bounty Hunter** | Baja competencia, alta eficiencia y Web2 accesible sin requisito de Signal | `0.0` | `$50` | Descarta |
| `web_api` | 🎯 **Web & API Pentester** *(default)* | APIs, Wildcards, URLs y apps Web2 modernas con buen balance retorno/eficiencia | `1.5` | `$100` | Descarta |
| `high_roller` | 💎 **High-Bounty / Critical Hunter** | Techos altos (`$5k–$10k+`) y mínimos sólidos (`$200+`) | `3.0` | `$200` | Permite |
| `mobile_iot` | 📱 **Mobile, Binary & IoT Hunter** | Android, iOS, Hardware/IoT, binarios/ejecutables y código fuente | `2.0` | `$50` | Permite |
| `web3_crypto` | ⛓️ **Web3 / Smart Contract Auditor** | Smart Contracts, Blockchain, DeFi, ZK y protocolos criptográficos | `2.5` | `$100` | Permite |

Puedes consultar los filtros y pesos exactos de cada perfil ejecutando:
```bash
npm run profiles
```

---

## Uso

### Modo interactivo
Permite elegir el perfil (`1–5`) y ajustar `min-bounty`, `max-signal` y `topN` desde la terminal:
```bash
npm run interactive
```
*(En Windows también puedes usar `Iniciar Scope Radar.bat`.)*

### Flags CLI
```bash
# Ejecutar con un perfil concreto
node src/main.js --profile beginner

# Ajustar parámetros sobre el perfil seleccionado
node src/main.js --profile high_roller --top 15 --min-bounty 300 --max-signal 2 --min-eff 70

# Permitir o excluir programas puramente Web3
node src/main.js --profile web_api --allow-web3
node src/main.js --profile high_roller --no-web3

# Ejecutar sin enviar a Discord (imprime el Top en consola y guarda data/last_report.json)
node src/main.js --profile web_api --dry-run
```

---

## Ejemplo de salida (`--dry-run`, datos ficticios)

```text
[09:14:02] Modo --dry-run activo (no se enviará a Discord). Perfil: web_api
[09:14:03] Conectado a Chrome. Perfil activo: web_api (Web & API Pentester)
[09:15:18] Listado leído: 410 programas encontrados.
[09:15:18] Filtro preliminar: 285 descartados en card · 125 candidatos (inspeccionando detalle de 40).
[09:17:45] Filtro "activo": 210 inactivos | 75 activos descartados por otros criterios.
[09:17:45] Análisis terminado. Escaneados: 410 | Descartados: 285 | Supervivientes: 34 | Top: 5

Top seleccionado (--dry-run):
```

| # | Programa (ejemplo) | Score | Payout | Efficiency | Resueltos | Signal req | Assets |
|---|---|---|---|---|---|---|---|
| 1 | **Acme Cloud API** | `88/100` | `$250 – $10,000` | `95%` | `18` | `0` | `API, Wildcard` |
| 2 | **Northstar SaaS** | `81/100` | `$150 – $5,000` | `91%` | `26` | `1` | `URL, Web, Domain` |
| 3 | **Helios Payments** | `76/100` | `$300 – $15,000` | `88%` | `64` | `1` | `API, URL` |
| 4 | **Kestrel Auth** | `72/100` | `$200 – $4,000` | `93%` | `42` | `0` | `Domain, Wildcard` |
| 5 | **Boreal DevTools** | `68/100` | `$100 – $3,000` | `86%` | `55` | `0` | `API, Source Code` |

---

## Tests

La suite determinista valida el parser, los filtros de estado activo, desempates y los 5 perfiles sin abrir Chrome ni enviar webhooks:

```bash
npm test
```

---

## Licencia

Distribuido bajo licencia **MIT**. Consulta el archivo [LICENSE](LICENSE) para más detalles.
