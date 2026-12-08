# Déployer VOxee sur un parc (VDI, GPO, Intune)

Ce guide s'adresse aux administrateurs. Il explique comment installer VOxee pour tous les
utilisateurs d'une machine et lui fournir à l'avance la région et la clé API Oxeegen. Ainsi
configuré, VOxee est prêt dès le premier lancement : l'utilisateur ne voit que la visite guidée,
sans rien à saisir.

## 1. Le principe : le fichier machine

VOxee lit à chaque démarrage un fichier commun à tous les utilisateurs de la machine :

| Système | Chemin |
|---|---|
| Windows | `C:\ProgramData\VOxee\oxeegen.env` |
| macOS | `/Library/Application Support/VOxee/oxeegen.env` |
| Linux | `/etc/voxee/oxeegen.env` |

```ini
OXEEGEN_REGION=eu              # eu, us ou both
OXEEGEN_API_KEY=sk-...         # clé de la région
# Pour both, une clé par région :
# OXEEGEN_EU_API_KEY=sk-...
# OXEEGEN_US_API_KEY=sk-...
```

Quand ce fichier est valide :

- l'onboarding se réduit à la visite guidée ;
- tous les modules (transcription, nettoyage, agent, traduction, notes) utilisent la région
  indiquée (l'UE d'abord avec `both`) ;
- dans Réglages → Clé API Oxeegen, la clé apparaît comme « Définie par votre administrateur » et
  ne peut pas être modifiée.

Un fichier invalide (région inconnue, clé absente ou contenant un espace) est ignoré :
l'utilisateur retrouve l'onboarding complet. Le journal de l'app indique la raison, sans jamais
citer la clé : `[voxee] the managed Oxeegen connection in … is not applied: …`.

Le fichier est lu au démarrage. Après une nouvelle clé, l'utilisateur doit quitter VOxee, icône
de la zone de notification comprise.

Il existe trois façons de déposer ce fichier, détaillées ci-dessous.

## 2. Avec le `.msi` (recommandé pour Intune, SCCM, scripts)

Le `.msi` (`VOxee-X.Y.Z.msi`, publié avec chaque release) installe VOxee pour toute la machine
dans `C:\Program Files\VOxee`, sans interface. Il accepte ces propriétés :

| Propriété | Rôle |
|---|---|
| `OXEEGEN_REGION` | `eu`, `us` ou `both` (`eu` par défaut si une clé est fournie) |
| `OXEEGEN_API_KEY` | Clé de la région (une seule région) |
| `OXEEGEN_EU_API_KEY`, `OXEEGEN_US_API_KEY` | Une clé par région (obligatoires avec `both`) |

```bat
msiexec /i VOxee-1.3.0.msi /qn OXEEGEN_REGION=eu OXEEGEN_API_KEY=sk-...
msiexec /i VOxee-1.3.0.msi /qn OXEEGEN_REGION=both OXEEGEN_EU_API_KEY=sk-... OXEEGEN_US_API_KEY=sk-...
```

- La commande doit être lancée en administrateur (sinon code 1925).
- Les clés sont des propriétés cachées : elles n'apparaissent dans aucun journal msiexec, même
  avec `/l*v`.
- Une région ou une clé invalide fait échouer l'installation (code 1603) et rien n'est installé.
- **Mêmes fichiers, nouvelle clé :** relancez avec `REINSTALL=ALL REINSTALLMODE=vomus` et les
  nouvelles propriétés.
- **Mise à jour :** déployez le `.msi` suivant. VOxee installé par `.msi` ne se met jamais à jour
  tout seul. Un `.msi` déployé sans propriétés conserve le fichier machine existant.
- **Désinstallation :** le fichier machine est conservé, les données des utilisateurs aussi.

## 3. Par GPO, avec un `.mst`

L'installation logicielle par GPO ne transmet pas de propriétés msiexec. Le script
`new-voxee-mst.ps1`, publié avec le `.msi`, fabrique une transformation pour un client :

```powershell
.\new-voxee-mst.ps1 -Msi .\VOxee-1.3.0.msi -Region eu -Out .\client-a.mst
```

- La clé est demandée masquée. **Collez-la par clic droit** : Ctrl+V peut corrompre une saisie
  masquée.
- Le même `.mst` s'applique aux `.msi` suivants (pas de contrôle de produit ni de version).
- Déclarez le `.mst` dans l'onglet Modifications du package, en mode **Avancé**, dès sa création :
  on ne peut pas l'ajouter après coup.
- En ligne de commande : `msiexec /i VOxee-1.3.0.msi TRANSFORMS=client-a.mst /qn`.
- **La clé est en clair dans le `.mst`.** Restreignez le partage aux ordinateurs du client.

## 4. Image VDI ou installeur classique

Avec le `setup.exe` (qui, lui, se met à jour automatiquement) :

```bat
VOxee-Setup-1.3.0.exe /S /allusers
powershell -ExecutionPolicy Bypass -File voxee-machine-config.ps1 -Region eu -ApiKey sk-...
```

`voxee-machine-config.ps1` est publié avec chaque release et installé dans le dossier
`resources` de VOxee. Lancé en administrateur, il écrit le fichier machine avec les bons droits :
lecture pour les utilisateurs, écriture pour SYSTEM et les administrateurs. Vous pouvez aussi
déposer le fichier vous-même, par GPO de fichiers ou dans l'image VDI.

Avec des profils non persistants, c'est le fichier machine qui évite de refaire la configuration
à chaque session : déposez-le dans l'image, pas dans le profil.

## 5. Sécurité

- La clé est lisible par tous les utilisateurs de la machine. C'est voulu : VOxee tourne sous le
  compte de chacun.
- Au démarrage, VOxee recopie la clé dans les réglages chiffrés de l'utilisateur (DPAPI), pour
  les modules qui la lisent.
- Le `.msi` n'est pas signé. SmartScreen peut avertir lors d'une installation manuelle, pas lors
  d'un déploiement GPO ou Intune.

## 6. Dépannage

| Symptôme | Piste |
|---|---|
| Code 1603 | Relancez avec `/l*v` et cherchez `Return value 3` : région invalide, clé absente pour une région, ou clé contenant un espace ou un guillemet |
| Code 1925 | La commande n'est pas lancée en administrateur |
| Code 1618 | Une autre installation est en cours |
| L'onboarding complet s'affiche | Le fichier existe-t-il ? La région est-elle `eu`, `us` ou `both` ? Chaque région a-t-elle sa clé ? Voir le journal de l'app |
| Erreur d'authentification | Clé d'une autre région (une clé EU ne marche pas sur le serveur US), ou clé tronquée au collage |
