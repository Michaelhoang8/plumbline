#!/usr/bin/env bash
# Fetch and run the RealWorld implementations under test, each at a pinned commit.
#
#   tools/backend.sh fetch NAME        clone NAME into subjects/NAME at its commit (subjects.json)
#   tools/backend.sh run NAME          install and run it in the foreground on its port
#   tools/backend.sh wait NAME         wait until it answers GET /tags
set -euo pipefail
cd "$(dirname "$0")/.."
cmd=$1; name=$2
field() { node -e "const s=require('./subjects.json');const b=[...s.backends,s.frontend].find(x=>x.name==='$name');process.stdout.write(String(b['$1']))"; }
dir=subjects/$name

case $cmd in
fetch)
  repo=$(field repo); commit=$(field commit)
  rm -rf "$dir"; mkdir -p "$dir"
  git -C "$dir" init -q
  git -C "$dir" fetch -q --depth 1 "https://github.com/$repo" "$commit"
  git -C "$dir" checkout -q FETCH_HEAD
  echo "$name: $repo @ ${commit:0:10}"
  ;;
run)
  port=$(field port)
  cd "$dir"
  case $name in
  django)
    python -m venv .venv && . .venv/bin/activate
    # the project's declared dependencies, with the binary PostgreSQL driver it imports
    # unconditionally; jwtninja is unpinned upstream, so the version tested is pinned here
    pip install -q "django==5.2.1" "django-cors-headers==4.3.1" "django-extensions==3.2.3" "django-ninja==1.4.1" \
      "jwtninja==1.1.0" "email-validator==2.1.1" "markdown==3.4.3" "pydantic>=2.9.2" "typing-extensions>=4.12.2" \
      coreapi psycopg2-binary
    export DEBUG=True DATABASE_URL="file:memdb1?mode=memory&cache=shared" USE_FAST_HASHER=True DJANGO_SETTINGS_MODULE=config.settings
    exec python -c "import django; django.setup(); from django.core.management import call_command; call_command('migrate', verbosity=0); call_command('runserver', '127.0.0.1:$port', '--noreload')"
    ;;
  gin)
    go build -o conduit .
    mkdir -p data
    PORT=$port DB_PATH=./data/conduit.db GIN_MODE=release exec ./conduit
    ;;
  express)
    npm ci --no-audit --no-fund
    export DATABASE_URL=${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:5432/conduit} JWT_SECRET=plumbline-test-secret NODE_ENV=production PORT=$port
    npx prisma generate
    npx prisma migrate deploy
    exec npx nx serve api --watch=false
    ;;
  spring)
    exec ./gradlew --no-daemon -q bootRun --args="--server.port=$port"
    ;;
  esac
  ;;
wait)
  port=$(field port); base=$(field base)
  for i in $(seq 1 180); do
    if curl -sf -o /dev/null "http://127.0.0.1:$port$base/tags"; then echo "$name is up on :$port"; exit 0; fi
    sleep 2
  done
  echo "$name did not start" >&2; exit 1
  ;;
esac
