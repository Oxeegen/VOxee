// Brand (VOxee): electron-builder `msiProjectCreated` hook.
//
// Injects into electron-builder's generated project.wxs the public properties an
// administrator passes to msiexec (or through a .mst transform), and the custom
// actions that write the machine file read by brand/helpers/machineConfig.js:
//
//   msiexec /i VOxee-X.Y.Z.msi /qn OXEEGEN_REGION=eu OXEEGEN_API_KEY=sk-...
//
// Why custom actions and not the IniFile table: Windows Installer writes IniFile
// values in clear in a `/l*v` log even for hidden properties. Here the keys, the
// command line that carries them and both actions are hidden, so no msiexec log
// contains a key.
//
// The machine file is not a component: an uninstall, or an upgrade deployed
// without properties, leaves it as it is.

const fs = require("fs");

const KEY_PROPERTIES = ["OXEEGEN_API_KEY", "OXEEGEN_EU_API_KEY", "OXEEGEN_US_API_KEY"];
const ALL_PROPERTIES = ["OXEEGEN_REGION", ...KEY_PROPERTIES];
const ANCHOR = "<MediaTemplate";

function buildFragment() {
  const condition = `(${ALL_PROPERTIES.join(" OR ")}) AND NOT (REMOVE~="ALL")`;
  const q = "&quot;";
  const command = [
    `${q}[System64Folder]WindowsPowerShell\\v1.0\\powershell.exe${q}`,
    "-NoProfile -NonInteractive -ExecutionPolicy Bypass",
    `-File ${q}[APPLICATIONFOLDER]resources\\voxee-machine-config.ps1${q}`,
    `-Region ${q}[OXEEGEN_REGION]${q}`,
    `-ApiKey ${q}[OXEEGEN_API_KEY]${q}`,
    `-EuKey ${q}[OXEEGEN_EU_API_KEY]${q}`,
    `-UsKey ${q}[OXEEGEN_US_API_KEY]${q}`,
  ].join(" ");
  return [
    "<!-- VOxee: administrator-managed Oxeegen connection (brand/msi/msiProjectCreated.js) -->",
    '<Property Id="OXEEGEN_REGION" Secure="yes"/>',
    ...KEY_PROPERTIES.map((id) => `<Property Id="${id}" Secure="yes" Hidden="yes"/>`),
    '<Property Id="VoxeeWriteMachineConfig" Hidden="yes"/>',
    `<CustomAction Id="VoxeeSetMachineConfig" Property="VoxeeWriteMachineConfig" Value="${command}" Execute="immediate" HideTarget="yes"/>`,
    '<CustomAction Id="VoxeeWriteMachineConfig" BinaryKey="WixCA" DllEntry="WixQuietExec64" Execute="deferred" Impersonate="no" Return="check" HideTarget="yes"/>',
    "<InstallExecuteSequence>",
    `  <Custom Action="VoxeeSetMachineConfig" Before="VoxeeWriteMachineConfig"><![CDATA[${condition}]]></Custom>`,
    `  <Custom Action="VoxeeWriteMachineConfig" After="InstallFiles"><![CDATA[${condition}]]></Custom>`,
    "</InstallExecuteSequence>",
    "",
  ].join("\n    ");
}

function withMachineConfig(wxs) {
  const at = wxs.indexOf(ANCHOR);
  if (at < 0 || wxs.indexOf(ANCHOR, at + 1) >= 0) {
    // Fail the build rather than ship an .msi that silently ignores the properties.
    throw new Error(
      `VOxee msiProjectCreated: expected exactly one ${ANCHOR} in the electron-builder template; adapt brand/msi/msiProjectCreated.js`
    );
  }
  return `${wxs.slice(0, at)}${buildFragment()}${wxs.slice(at)}`;
}

async function msiProjectCreated(projectFile) {
  const wxs = fs.readFileSync(projectFile, "utf8");
  fs.writeFileSync(projectFile, withMachineConfig(wxs), "utf8");
}

module.exports = msiProjectCreated;
module.exports.default = msiProjectCreated;
module.exports.withMachineConfig = withMachineConfig;
