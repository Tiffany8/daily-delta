#!/usr/bin/env bash
# One-time provisioning + first deploy for build step 2 (BUILD.md).
# Safe to re-run: every phase skips itself if its work is already done.
#
#   ./scripts/provision.sh
#
# Needs: supabase CLI (logged in), vercel CLI (logged in), node.
set -euo pipefail
cd "$(dirname "$0")/.."

ORG_ID=zdnsuxzfyloscvrwfwrt # Tiffany's Supabase org
REGION=us-east-1            # matches careos/linecoach; Vercel default iad1 is next door
NAME=daily-delta

# ── 1. Supabase project + schema ────────────────────────────────────────────
if [ -f .env.local ] && grep -q '^DATABASE_URL=.*supabase' .env.local; then
  echo "· Supabase already provisioned (.env.local has DATABASE_URL)"
else
  if ! supabase projects list -o json | node -e \
    "const l=JSON.parse(require('fs').readFileSync(0,'utf8'));process.exit(l.some(p=>p.name==='$NAME')?0:1)"; then
    PW=$(openssl rand -hex 16)
    echo "· creating Supabase project $NAME in $REGION"
    supabase projects create "$NAME" --org-id "$ORG_ID" --db-password "$PW" --region "$REGION" >/dev/null
    printf 'SUPABASE_DB_PASSWORD=%s\n' "$PW" > .env.local
  fi
  PW=$(grep '^SUPABASE_DB_PASSWORD=' .env.local | cut -d= -f2-)
  REF=$(supabase projects list -o json | node -e \
    "const l=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(l.find(p=>p.name==='$NAME').id)")
  echo "· waiting for the database and applying the migration (ref $REF)"
  URL=$(SUPABASE_REF="$REF" SUPABASE_DB_PASSWORD="$PW" SUPABASE_REGION="$REGION" \
    node scripts/db-bootstrap.mjs)
  printf 'DATABASE_URL=%s\nSUPABASE_DB_PASSWORD=%s\n' "$URL" "$PW" > .env.local
fi
DATABASE_URL=$(grep '^DATABASE_URL=' .env.local | cut -d= -f2-)
export DATABASE_URL

# ── 2. Import the nine fixtures ─────────────────────────────────────────────
COUNT=$(node -e "const{Pool}=require('pg');const p=new Pool({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false}});p.query('select count(*)::int as n from digests').then(r=>{console.log(r.rows[0].n);p.end()})")
if [ "$COUNT" -ge 9 ]; then
  echo "· digests already imported ($COUNT rows)"
else
  echo "· importing fixtures (validation report follows; exit 2 = known failures, still imported)"
  npm run import || [ $? -eq 2 ]
fi

# ── 3. Vercel: link, env, deploy ────────────────────────────────────────────
if [ ! -f .vercel/project.json ]; then
  echo "· linking Vercel project"
  vercel link --yes >/dev/null
fi
if ! vercel env ls production 2>/dev/null | grep -q '^ *DATABASE_URL'; then
  echo "· setting DATABASE_URL in Vercel (production)"
  printf '%s' "$DATABASE_URL" | vercel env add DATABASE_URL production
fi
echo "· deploying to production"
vercel deploy --prod --yes
