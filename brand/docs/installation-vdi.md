# Deploying VOxee across a fleet (VDI, GPO, Intune)

This guide is for administrators. It explains how to install VOxee for every user of a machine
and provide the Oxeegen region and API key in advance. Configured this way, VOxee is ready from
the first launch: the user only sees the guided tour, with nothing to enter.

## 1. How it works: the machine file

On every start, VOxee reads a file shared by all users of the machine:

| System | Path |
|---|---|
| Windows | `C:\ProgramData\VOxee\oxeegen.env` |
| macOS | `/Library/Application Support/VOxee/oxeegen.env` |
| Linux | `/etc/voxee/oxeegen.env` |

```ini
OXEEGEN_REGION=eu              # eu, us or both
OXEEGEN_API_KEY=sk-...         # the region's key
# With both, one key per region:
# OXEEGEN_EU_API_KEY=sk-...
# OXEEGEN_US_API_KEY=sk-...
```

When this file is valid:

- onboarding is reduced to the guided tour;
- every feature (transcription, cleanup, agent, translation, notes) uses the given region (the
  EU first with `both`);
- in Settings → Oxeegen API key, the key shows as "Set by your administrator" and can't be
  changed.

An invalid file (unknown region, missing key, or a key containing a space) is ignored: the user
gets the full onboarding. The app log gives the reason, never quoting the key:
`[voxee] the managed Oxeegen connection in … is not applied: …`.

The file is read at startup. After a key change, the user must quit VOxee, including its
notification area icon.

There are three ways to put this file in place, described below.

## 2. With the `.msi` (recommended for Intune, SCCM, scripts)

The `.msi` (`VOxee-X.Y.Z.msi`, published with each release) installs VOxee for the whole machine
in `C:\Program Files\VOxee`, without any UI. It accepts these properties:

| Property | Purpose |
|---|---|
| `OXEEGEN_REGION` | `eu`, `us` or `both` (`eu` by default when a key is given) |
| `OXEEGEN_API_KEY` | The region's key (single region) |
| `OXEEGEN_EU_API_KEY`, `OXEEGEN_US_API_KEY` | One key per region (required with `both`) |

```bat
msiexec /i VOxee-1.3.0.msi /qn OXEEGEN_REGION=eu OXEEGEN_API_KEY=sk-...
msiexec /i VOxee-1.3.0.msi /qn OXEEGEN_REGION=both OXEEGEN_EU_API_KEY=sk-... OXEEGEN_US_API_KEY=sk-...
```

- Run the command as an administrator (otherwise error 1925).
- The keys are hidden properties: they appear in no msiexec log, even with `/l*v`.
- An invalid region or key fails the installation (error 1603) and nothing is installed.
- **Same files, new key:** run again with `REINSTALL=ALL REINSTALLMODE=vomus` and the new
  properties.
- **Updates:** deploy the next `.msi`. VOxee installed from the `.msi` never updates itself. A
  `.msi` deployed without properties keeps the existing machine file.
- **Uninstall:** the machine file is kept, and so is user data.

## 3. Through GPO, with a `.mst`

GPO software installation can't pass msiexec properties. The `new-voxee-mst.ps1` script,
published with the `.msi`, builds a transform for a customer:

```powershell
.\new-voxee-mst.ps1 -Msi .\VOxee-1.3.0.msi -Region eu -Out .\customer-a.mst
```

- The key is prompted for, masked. **Paste it with a right-click**: Ctrl+V can corrupt masked
  input.
- The same `.mst` applies to later `.msi` versions (no product or version check).
- Add the `.mst` on the package's Modifications tab, in **Advanced** mode, when you create the
  package: it can't be added afterwards.
- From the command line: `msiexec /i VOxee-1.3.0.msi TRANSFORMS=customer-a.mst /qn`.
- **The key is in plain text in the `.mst`.** Restrict the share to the customer's computers.

## 4. VDI image or regular installer

With `setup.exe` (which does update itself automatically):

```bat
VOxee-Setup-1.3.0.exe /S /allusers
powershell -ExecutionPolicy Bypass -File voxee-machine-config.ps1 -Region eu -ApiKey sk-...
```

`voxee-machine-config.ps1` is published with each release and installed in VOxee's `resources`
folder. Run as an administrator, it writes the machine file with the right permissions: read for
users, write for SYSTEM and administrators. You can also put the file in place yourself, with a
GPO file preference or in the VDI image.

With non-persistent profiles, the machine file is what saves redoing the setup every session:
put it in the image, not in the profile.

## 5. Security

- Every user of the machine can read the key. This is by design: VOxee runs under each user's
  account.
- At startup, VOxee copies the key into the user's encrypted settings (DPAPI), for the features
  that read it there.
- The `.msi` is not signed. SmartScreen may warn on a manual install, not on a GPO or Intune
  deployment.

## 6. Troubleshooting

| Symptom | What to check |
|---|---|
| Error 1603 | Run again with `/l*v` and look for `Return value 3`: invalid region, missing key for a region, or a key containing a space or a quote |
| Error 1925 | The command wasn't run as an administrator |
| Error 1618 | Another installation is in progress |
| The full onboarding shows | Does the file exist? Is the region `eu`, `us` or `both`? Does each region have its key? See the app log |
| Authentication error | A key for another region (an EU key doesn't work on the US server), or a key cut off when pasted |
