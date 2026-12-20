# Warmachine Tactics — ripped assets

Assets ripped from the Steam install of **Warmachine Tactics**
(`F:\SteamLibrary\steamapps\common\Warmachine Tactics`, UE4.6-era build,
`EngineVersion=2616418`, pak format v3, zlib, **unencrypted**).

Everything in this folder except this README is gitignored (multi-GB, local only).

## Layout

- `raw/` — every file from all 61 `.pak` files, extracted byte-for-byte.
  **24,500 files, ~31.2 GB** (23,011 `.uasset`, 680 `.umap`, 483 `.res`, 199 `.png`, fonts, `.ini`, …).
  Paths are as stored in the paks: most under `WarmachineGame/Content/…`, DLC chunks under bare
  top-level folders (`Characters/…`, `Environments/…`, `Maps/…`, `Audio_Temp/…`, `Engine/…`).
  There were **no duplicate filenames** across paks.
- `converted/` — usable conversions (details below). Provider paths preserved
  (`WarmachineGame/Content/…`, `Engine/Content/…`).
- `tools/` — the rip scripts and the third-party tools used (gitignored, local copies).

## How the raw rip was made

UE 5.8 `UnrealPak.exe` (already installed with the engine) reads these v3 paks fine:

```
UnrealPak.exe <pak> -Extract "Warmachine Tactics\raw"
```

`tools/extract_raw.py` does all 61 paks (numeric order, resumable via markers in
`tools/logs/extracted_done/`, per-pak logs alongside). Source paks:
`…\Warmachine Tactics\WarmachineGame\Content\Paks\pakchunk*-WindowsNoEditor.pak` (10.1 GB total).

## How the converted rip was made

CUE4Parse (the library behind FModel) via **cue4parse-mcp v1.2.0**
(<https://github.com/sinnafuls/cue4parse-mcp>), configured as `GAME_UE4_6` in
`tools/cue4parse-mcp/v1.2.0/games.json`, driven over its MCP stdio interface:

1. `tools/classify_assets.py` — walks the provider tree and `inspect_asset`s all
   **23,691 packages** (0 errors) → `tools/logs/classified.json`
   (e.g. 5,318 SoundWave, 4,751 AnimSequence, 3,697 Texture2D, 1,351 StaticMesh, 488 SkeletalMesh, 680 World).
2. `tools/export_batches.py` — batch exports (≤500/batch, resumable via
   `tools/logs/export_done/`, per-job status in `tools/logs/batches/`):
   - **mesh**: SkeletalMesh + StaticMesh (+ DestructibleMesh) → **`.glb`** (highest LOD),
     with dependency textures exported as PNG and materials as JSON alongside.
   - **textures**: Texture2D/TextureCube/MediaTexture → **`.png`**.
   - **anim**: AnimSequence → **`.psa`**.
   - **audio**: SoundWave → original cooked payload (`.ogg`/`.wav`/… as detected).

Converted result: **16,560 files, ~19.9 GB** in `converted/`

| Format | Files | Size | From |
|---|---|---|---|
| `.glb` | 1,850 | 4.9 GB | SkeletalMesh/StaticMesh |
| `.png` | 3,655 | 6.3 GB | Texture2D (+ mesh dependencies) |
| `.hdr` | 21 | 46 MB | HDR/cube textures |
| `.psa` | 4,747 | 8.6 GB | AnimSequence |
| `.ogg` | 5,318 | 129 MB | SoundWave (original Vorbis payloads) |
| `.json` | 969 | 2 MB | material definitions (mesh dependencies) |

Spot-checked: `.glb` headers/geometry (e.g. Charger warjack, 31,680 verts, skinned),
PNG dimensions, `.psa` `ANIMHEAD` magic, `.ogg` `OggS` magic.

Failures: **69 of 15,660 batch items** — 4 AnimSequences CUE4Parse can't read,
1 StaticMesh (`Town_Building_Tapestry1`, invalid tangent), 22 Dark Seduction motion-comic
textures (`Failed to decode texture mip -1`), and 42 `.umap` World packages that were only in
the texture list because they contain baked light-map textures. Full list:
`tools/logs/known_failures.txt`; per-job summaries in `tools/logs/batches/`.

## Notes / not converted

- `.umap` level files (680) stay **raw only** — the mesh/texture assets they reference are
  exported individually under `converted/`, but level layouts are not rebuilt.
- Light-map/shadow-map textures baked inside maps, SoundCues, Blueprints and DataTables were
  not separately converted (raw copies preserved; JSON/datatable export is available on demand
  with the same cue4parse-mcp config, or FModel/UnrealExporter).
- Tools that were evaluated and **not** used for meshes: UnrealExporter (texture→PNG/JSON only,
  no mesh export) and Ue4Export (JSON/texture only).

## Re-running

```powershell
# raw (re-run skips finished paks)
& "C:\Users\damon\AppData\Local\Python\pythoncore-3.14-64\python.exe" "Warmachine Tactics\tools\extract_raw.py"

# converted (re-run skips finished batches; delete a marker in tools\logs\export_done to redo one)
& "C:\Users\damon\AppData\Local\Python\pythoncore-3.14-64\python.exe" "Warmachine Tactics\tools\export_batches.py" --kind all
```

Original game files remain untouched in the Steam library; this folder is a downstream copy.
