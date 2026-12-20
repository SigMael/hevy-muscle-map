# Muscle Map web front

Angular app served next to the API (same origin): `/api` and `/auth` go to `muscle-api`.

```sh
npm install
npm start          # http://localhost:4200, proxies /api and /auth to the API on :8080
npm test           # unit tests (Vitest)
npm run build      # dist/web
```

`/demo` shows the dashboard with synthetic data (`public/demo/`), no account needed.
