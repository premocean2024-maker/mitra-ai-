# MITRA AI GEN 02 — Robot Face Edition

This version adds:
- removed old fixed compliment text
- per-visitor saved name
- new robot face interface with moving eyes and mouth
- face reacts to idle, listening, thinking, and speaking states
- text + voice replies remain enabled

## Run locally
1. Open this folder in VS Code.
2. Install requirements: `python -m pip install -r requirements.txt`
3. Make sure Ollama is running and `qwen2.5:3b` is available.
4. Start the app: `python app.py`
5. Open: http://127.0.0.1:8765

## Publish temporarily
Run in another terminal:
`cloudflared tunnel --url http://127.0.0.1:8765`

## Notes
- The face animation is a procedural 2D/3D-style canvas avatar, not a true imported 3D model.
- Visitor names are stored per browser.
- Media generation still requires external provider setup.
