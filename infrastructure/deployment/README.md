# Demo deployment (unverified until deployed)

- **Web:** Vercel, root directory `apps/web` (uses `apps/web/vercel.json`). Set `VITE_API_URL` to the API's public URL.
- **API:** Render, from `render.yaml` (Docker). Set `CORS_ORIGINS` to the web origin. SQLite on the free tier is ephemeral, so data is reseeded on each start.
- GitHub Pages can host only the static web build, not the API.

This is a demo topology. See `docs/DESIGN.md` section 15 for what production would need.
