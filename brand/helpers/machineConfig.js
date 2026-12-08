// Brand (VOxee): administrator-managed Oxeegen connection for VDI / MSI installs.
//
// An administrator (MSI properties, a .mst transform, a VDI image or a plain file
// copy) drops a machine-wide file that carries the Oxeegen region and API key:
//
//   Windows  %ProgramData%\VOxee\oxeegen.env
//   macOS    /Library/Application Support/VOxee/oxeegen.env
//   Linux    /etc/voxee/oxeegen.env
//   (VOXEE_MACHINE_CONFIG overrides the path, for development and tests)
//
//   OXEEGEN_REGION=eu            # eu | us | both
//   OXEEGEN_API_KEY=sk-...       # or OXEEGEN_EU_API_KEY / OXEEGEN_US_API_KEY (take precedence)
//
// The file is read once at startup. When valid, the managed region keys are served
// by the Oxeegen key getters instead of the user's own, saves of those keys are
// refused, and the renderer learns (without the keys) that the connection is
// managed, so it skips the setup steps of the brand onboarding and locks the key
// fields. An invalid file is ignored and logged without any value.
//
// Self-registered from main.js (`install(ipcMain)`) to keep upstream files clean.

const fs = require("fs");
const path = require("path");

const REGIONS = ["eu", "us"];
const REGION_CHOICES = new Set(["eu", "us", "both"]);
const KEY_ENV = { eu: "OXEEGEN_EU_API_KEY", us: "OXEEGEN_US_API_KEY" };
const KEY_GETTERS = { eu: "getOxeegenEuKey", us: "getOxeegenUsKey" };
const KEY_SAVERS = { eu: "saveOxeegenEuKey", us: "saveOxeegenUsKey" };
const MANAGED_CODE = "MANAGED_BY_ADMIN";

function machineConfigPath({
  platform = process.platform,
  env = process.env,
  productName = "VOxee",
} = {}) {
  if (env.VOXEE_MACHINE_CONFIG) return env.VOXEE_MACHINE_CONFIG;
  if (platform === "win32") {
    return path.win32.join(env.ProgramData || "C:\\ProgramData", productName, "oxeegen.env");
  }
  if (platform === "darwin") {
    return path.posix.join("/Library/Application Support", productName, "oxeegen.env");
  }
  return path.posix.join("/etc", productName.toLowerCase(), "oxeegen.env");
}

/** Minimal dotenv parser: BOM, CRLF, comments, `export`, single/double quotes. */
function parseEnv(text) {
  const out = {};
  const source = String(text || "").replace(/^\uFEFF/, "");
  for (const rawLine of source.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("export ")) line = line.slice(7).trim();
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const name = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    const quote = value[0];
    if ((quote === '"' || quote === "'") && value.indexOf(quote, 1) > 0) {
      value = value.slice(1, value.indexOf(quote, 1));
    } else {
      const hash = value.search(/\s#/);
      if (hash >= 0) value = value.slice(0, hash).trim();
    }
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) out[name] = value;
  }
  return out;
}

/**
 * Validates parsed values. Returns `{ config }` or `{ problem }`; a problem never
 * quotes a value, since it may be a key.
 */
function parseMachineConfig(values) {
  const region = String(values.OXEEGEN_REGION || "")
    .trim()
    .toLowerCase();
  if (!REGION_CHOICES.has(region)) {
    return { problem: "OXEEGEN_REGION must be eu, us or both" };
  }
  const generic = String(values.OXEEGEN_API_KEY || "").trim();
  const regions = region === "both" ? REGIONS : [region];
  const keys = {};
  for (const r of regions) {
    const key = String(values[KEY_ENV[r]] || "").trim() || generic;
    if (!key) return { problem: `no API key for region ${r}` };
    if (/\s/.test(key)) return { problem: `the API key for region ${r} contains whitespace` };
    keys[r] = key;
  }
  return { config: { region, regions, keys } };
}

function readMachineConfig({ filePath = machineConfigPath(), readFile = fs.readFileSync } = {}) {
  let text;
  try {
    text = readFile(filePath, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") return { config: null, filePath };
    return { config: null, filePath, problem: `cannot read the file (${error?.code || "error"})` };
  }
  const { config, problem } = parseMachineConfig(parseEnv(text));
  return { config: config || null, filePath, problem };
}

/** Serves managed keys through the Oxeegen getters and refuses their saves. */
function applyToEnvironmentManager(EnvironmentManager, config) {
  for (const r of config.regions) {
    const key = config.keys[r];
    EnvironmentManager.prototype[KEY_GETTERS[r]] = function () {
      return key;
    };
    EnvironmentManager.prototype[KEY_SAVERS[r]] = function () {
      return { success: false, code: MANAGED_CODE };
    };
  }
}

/** What the renderer may know: never the keys. */
function publicState(config) {
  if (!config) return { managed: false };
  return { managed: true, region: config.region, regions: [...config.regions] };
}

let state = { managed: false };

function install(ipcMain, { EnvironmentManager, logger, productName } = {}) {
  const log = logger || safeLogger();
  const name = productName || require("../config/brand.config.json").productName || "VOxee";
  const { config, filePath, problem } = readMachineConfig({
    filePath: machineConfigPath({ productName: name }),
  });
  if (problem) {
    log.warn?.(`[voxee] the managed Oxeegen connection in ${filePath} is not applied: ${problem}`);
  }
  if (config) {
    applyToEnvironmentManager(
      EnvironmentManager || require("../../src/helpers/environment"),
      config
    );
    log.info?.(`[voxee] Oxeegen connection managed by the administrator (region ${config.region})`);
  }
  state = publicState(config);
  ipcMain.handle("brand-managed-config", () => state);
  return state;
}

function safeLogger() {
  try {
    return require("../../src/helpers/debugLogger");
  } catch {
    return console;
  }
}

module.exports = {
  install,
  machineConfigPath,
  parseEnv,
  parseMachineConfig,
  readMachineConfig,
  applyToEnvironmentManager,
  publicState,
  MANAGED_CODE,
};
