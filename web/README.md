# Muscle Map web front

Angular app served next to the API (same origin): `/api` and `/auth` go to `muscle-api`.

```sh
npm install
npm start          # http://localhost:4200, proxies /api and /auth to the API on :8080
npm test           # unit tests (Vitest)
npm run build      # dist/web
```

`/demo` shows the app on a made-up year of training, no account needed. The files in
`public/demo/` are computed by the real engine; after a change of coefficients, write them
again with `UPDATE_DEMO=1 cargo test -p muscle-api --test demo` (the test fails until then).
