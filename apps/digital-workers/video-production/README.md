# Carbon Harbor Digital Workers — Video Production

Builds the 7 edited 1080p Microsoft Teams demonstration clips for **Barnacle** (Compliance) and **Albatross** (Commercial Growth) from raw screen recordings in `D:\AMA-Capstone\.raw-video\` (gitignored).

## Outputs

- **Edited 1080p MP4 clips (`docs/cbam/video/*.mp4`)**: ~9.6 MB total across all 7 clips (9 min 12 s raw compressed to 3 min 10 s with `10×`–`14×` wait speed-up pills). Automatically copied into `apps/cbam-backend/public/video/` by `tools/cbam-tests/build.mjs` so Carbon Harbor's built-in **Present mode** plays them full-screen without switching windows.
- **Standalone Demo Player (`docs/cbam/teams-demo-player.html`)**: Offline browser deck alternating **Explain slide → Full-screen Video slide** for each clip.
- **Portable single-file HTML (`artifacts/carbon-harbor-teams-demo-single.html`)**: Optional self-contained single HTML with all 7 MP4 clips base64-inlined (~13 MB).

## Rebuild Commands

```powershell
# Re-render all 7 edited clips from .raw-video/01.mp4..07.mp4
python apps/digital-workers/video-production/build_clips.py

# Build single-file portable offline HTML backup (optional)
python apps/digital-workers/video-production/build_single_player.py

# Rebuild Carbon Harbor UI bundle (copies docs/cbam/video/*.mp4 into apps/cbam-backend/public/video/)
node tools/cbam-tests/build.mjs
```
