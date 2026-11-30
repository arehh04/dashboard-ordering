# Demo deployment (live)

- **Web:** Vercel (https://product-erp-zeta.vercel.app), root directory `apps/web` (uses `apps/web/vercel.json`). `VITE_API_URL` is set to the API's public URL; set `ENABLE_EXPERIMENTAL_COREPACK=1` so Vercel uses the repo's pnpm version.
- **API:** Render (https://dashboard-ordering-api.onrender.com), from the `render.yaml` Blueprint (Docker, free plan). `CORS_ORIGINS` is set in the Blueprint, so changing the web URL means editing `render.yaml` and pushing. SQLite on the free tier is ephemeral, so data is reseeded on each start.
- GitHub Pages can host only the static web build, not the API.

This is a demo topology. See `docs/DESIGN.md` section 15 for what production would need.
