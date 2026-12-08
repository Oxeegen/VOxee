const test = require("node:test");
const assert = require("node:assert/strict");

const {
  machineConfigPath,
  parseEnv,
  parseMachineConfig,
  readMachineConfig,
  applyToEnvironmentManager,
  publicState,
  MANAGED_CODE,
} = require("../helpers/machineConfig");
const { withMachineConfig } = require("../msi/msiProjectCreated");

const FAKE_EU = "sk-fake-eu-0000";
const FAKE_US = "sk-fake-us-1111";

test("the machine file lives in a machine-wide folder per platform", () => {
  assert.equal(
    machineConfigPath({ platform: "win32", env: { ProgramData: "D:\\PD" } }),
    "D:\\PD\\VOxee\\oxeegen.env"
  );
  assert.equal(
    machineConfigPath({ platform: "win32", env: {} }),
    "C:\\ProgramData\\VOxee\\oxeegen.env"
  );
  assert.equal(
    machineConfigPath({ platform: "darwin", env: {} }),
    "/Library/Application Support/VOxee/oxeegen.env"
  );
  assert.equal(machineConfigPath({ platform: "linux", env: {} }), "/etc/voxee/oxeegen.env");
  assert.equal(
    machineConfigPath({ platform: "win32", env: { VOXEE_MACHINE_CONFIG: "/tmp/x.env" } }),
    "/tmp/x.env"
  );
});

test("parseEnv takes a BOM, CRLF, comments, export and quotes", () => {
  const text =
    "\uFEFF# admin\r\nexport OXEEGEN_REGION=\"eu\"\r\nOXEEGEN_API_KEY=sk-abc # note\r\nX='q v'\r\nbad line\r\n";
  assert.deepEqual(parseEnv(text), { OXEEGEN_REGION: "eu", OXEEGEN_API_KEY: "sk-abc", X: "q v" });
});

test("one region takes the generic key, a region-specific key takes precedence", () => {
  assert.deepEqual(parseMachineConfig({ OXEEGEN_REGION: "EU", OXEEGEN_API_KEY: FAKE_EU }).config, {
    region: "eu",
    regions: ["eu"],
    keys: { eu: FAKE_EU },
  });
  assert.deepEqual(
    parseMachineConfig({
      OXEEGEN_REGION: "us",
      OXEEGEN_API_KEY: "generic",
      OXEEGEN_US_API_KEY: FAKE_US,
    }).config.keys,
    { us: FAKE_US }
  );
});

test("both regions need a key each", () => {
  assert.deepEqual(
    parseMachineConfig({
      OXEEGEN_REGION: "both",
      OXEEGEN_EU_API_KEY: FAKE_EU,
      OXEEGEN_US_API_KEY: FAKE_US,
    }).config.keys,
    { eu: FAKE_EU, us: FAKE_US }
  );
  const missing = parseMachineConfig({ OXEEGEN_REGION: "both", OXEEGEN_EU_API_KEY: FAKE_EU });
  assert.equal(missing.config, undefined);
  assert.match(missing.problem, /region us/);
});

test("an invalid file is refused without quoting any value", () => {
  for (const values of [
    {},
    { OXEEGEN_REGION: "asia", OXEEGEN_API_KEY: FAKE_EU },
    { OXEEGEN_REGION: "eu" },
    { OXEEGEN_REGION: "eu", OXEEGEN_API_KEY: "sk-has space" },
  ]) {
    const { config, problem } = parseMachineConfig(values);
    assert.equal(config, undefined);
    assert.ok(problem);
    assert.ok(!problem.includes("sk-"), "the problem never quotes a key");
    assert.ok(!problem.includes("asia"), "the problem never quotes a value");
  }
});

test("a missing file is simply not managed; an unreadable one is reported", () => {
  const enoent = Object.assign(new Error("nope"), { code: "ENOENT" });
  assert.deepEqual(
    readMachineConfig({
      filePath: "/x",
      readFile: () => {
        throw enoent;
      },
    }),
    { config: null, filePath: "/x" }
  );
  const eacces = Object.assign(new Error("nope"), { code: "EACCES" });
  assert.match(
    readMachineConfig({
      filePath: "/x",
      readFile: () => {
        throw eacces;
      },
    }).problem,
    /EACCES/
  );
  const ok = readMachineConfig({
    filePath: "/x",
    readFile: () => `OXEEGEN_REGION=eu\nOXEEGEN_API_KEY=${FAKE_EU}\n`,
  });
  assert.equal(ok.config.region, "eu");
});

test("managed keys are served by the getters and their saves are refused", () => {
  class EnvironmentManager {
    getOxeegenEuKey() {
      return "user-eu";
    }
    saveOxeegenEuKey() {
      return { success: true };
    }
    getOxeegenUsKey() {
      return "user-us";
    }
    saveOxeegenUsKey() {
      return { success: true };
    }
  }
  applyToEnvironmentManager(EnvironmentManager, {
    region: "eu",
    regions: ["eu"],
    keys: { eu: FAKE_EU },
  });
  const env = new EnvironmentManager();
  assert.equal(env.getOxeegenEuKey(), FAKE_EU);
  assert.deepEqual(env.saveOxeegenEuKey("other"), { success: false, code: MANAGED_CODE });
  // The region the administrator did not set stays the user's.
  assert.equal(env.getOxeegenUsKey(), "user-us");
  assert.deepEqual(env.saveOxeegenUsKey("x"), { success: true });
});

test("the renderer learns the managed regions, never the keys", () => {
  assert.deepEqual(publicState(null), { managed: false });
  const state = publicState({
    region: "both",
    regions: ["eu", "us"],
    keys: { eu: FAKE_EU, us: FAKE_US },
  });
  assert.deepEqual(state, { managed: true, region: "both", regions: ["eu", "us"] });
  assert.ok(!JSON.stringify(state).includes("sk-"));
});

test("the .msi hook adds hidden properties and the SYSTEM custom action before MediaTemplate", () => {
  const wxs = '<Product>\n    <MajorUpgrade/>\n    <MediaTemplate EmbedCab="yes"/>\n</Product>';
  const out = withMachineConfig(wxs);
  assert.ok(out.indexOf("VoxeeWriteMachineConfig") < out.indexOf("<MediaTemplate"));
  for (const id of ["OXEEGEN_API_KEY", "OXEEGEN_EU_API_KEY", "OXEEGEN_US_API_KEY"]) {
    assert.match(out, new RegExp(`<Property Id="${id}" Secure="yes" Hidden="yes"/>`));
  }
  assert.match(out, /<Property Id="OXEEGEN_REGION" Secure="yes"\/>/);
  assert.match(
    out,
    /DllEntry="WixQuietExec64" Execute="deferred" Impersonate="no" Return="check" HideTarget="yes"/
  );
  assert.match(out, /NOT \(REMOVE~="ALL"\)/);
  assert.match(out, /resources\\voxee-machine-config\.ps1/);
  assert.throws(() => withMachineConfig("<Product/>"), /MediaTemplate/);
});
