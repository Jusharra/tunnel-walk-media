# Minimum viable first episode: no paid AI video API

With six image panels (either created using local ComfyUI, original drawings or appropriately licensed artwork), FFmpeg can produce six gently animated vertical shots. This is a **motion-comic/animated-webtoon** fallback, not full-body AI motion animation.

1. Production Engine → Storyboard Pipeline → download local ComfyUI scene prompts JSON.
2. Generate or draw six storyboard frames, named `panel-01.png` to `panel-06.png`, then optionally upload and approve them in Storyboard Pipeline.
3. Save them in `generated-panels/`.
4. Run `python tools/animate_panels.py storyboard-local-prompts.json --panel-dir generated-panels --output-dir episode-clips`.
5. Production Engine / Assets & Animation → download assembly manifest; copy `shot-01.mp4` ... `shot-06.mp4` into the folder containing that manifest.
6. Optionally supply a recorded or locally synthesized `audio.wav` and run `python tools/assemble_episode.py episode-assembly.json`.
7. Review the complete `episode-master.mp4`. Add subtitles, sound and polish in a free editor if needed.
8. Upload the final MP4 to Assets & Animation, approve it and complete Publishing Center release workflow.

This path requires no Anthropic, OpenAI, Sunburst or cloud video-generation requests. It does require user-provided/computed artwork, FFmpeg installed, local compute time, and any storage/transmission costs. The system cannot generate finished video without source imagery or a local model already set up.
