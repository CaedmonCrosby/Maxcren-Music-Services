# Retired Netlify edge functions

Production uses **Cloudflare Pages Functions** under `/functions`.

| Former Netlify function | Cloudflare replacement |
|-------------------------|------------------------|
| `edge-functions/auth-guard.ts` | `functions/_middleware.js` |
| `edge-functions/delete-user.ts` | `functions/api/delete-user.js` |

These files are historical reference only and are not deployed.
