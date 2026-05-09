# QARANT — Setup & Deployment

## 1. Install dependencies
```bash
npm install
```

## 2. Supabase setup
1. Create a project at supabase.com
2. In SQL Editor, run: `supabase/migrations/001_init.sql`
3. Copy your project URL and keys into `.env.local`

## 3. Telegram Bot setup
1. Message @BotFather on Telegram → /newbot → copy the token
2. Set webhook (run once after deploying to Vercel):
```
curl -X POST https://api.telegram.org/bot<TOKEN>/setWebhook \
  -H "Content-Type: application/json" \
  -d '{"url":"https://your-app.vercel.app/api/telegram/webhook","secret_token":"YOUR_TG_WEBHOOK_SECRET"}'
```

## 4. Environment variables
Copy `.env.example` to `.env.local` and fill in all values.

## 5. Deploy to Vercel
```bash
npx vercel --prod
```
Add all env vars in the Vercel dashboard (Settings → Environment Variables).

## 6. URLs

| Page | Path |
|------|------|
| Executive dashboard | `/dashboard` |
| Inspector report | `/inspector/issue/[id]` |
| Agency portal | `/portal/issues/[id]?token=[token]` |

## Key fixes from original codebase

| Bug | Fix |
|-----|-----|
| Markers accumulate on every re-fetch | Track markers by issue ID in a Map ref, remove stale ones |
| sla-check cron had no auth | Added Bearer token check matching weather-preempt |
| GeoJSON boundary resolver (not buildable) | Replaced with AI category-based agency lookup |
| WhatsApp (not buildable in 48h) | Telegram Bot API — full citizen intake webhook implemented |
| Agency self-reports resolution | One-time token system; resolution sets PENDING_VERIFICATION, not CLOSED |
| Inspector can fake closing photo location | HTML5 Geolocation enforces 50m radius server-side |
| OpenAI dependency | Replaced with Anthropic Claude API throughout |
| Weather cron: empty floodZones = silent fail | Hardcoded Narimanov fallback coordinates added |
| Missing supabase.ts | lib/supabase.ts (browser) + lib/supabase-server.ts (service key) |
| Hardcoded checkpoint coords in inspector UI | Issue fetched from DB by params.id |
