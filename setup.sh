#!/usr/bin/env bash
# Sets up a production server: writes .env and, if you want, starts the site.
#
#   ./setup.sh           ask the few questions a computer cannot answer
#   ./setup.sh --check   only check .env; changes nothing
#
# Passwords and keys are created here and never replaced once they exist, so it
# is safe to run again to change an answer. Service keys (Stripe, SendGrid, AI,
# video) are not asked: enter them on the site under Admin > Settings.
set -euo pipefail
umask 077
cd "$(dirname "$0")"

ENV_FILE=.env
SECRETS="POSTGRES_PASSWORD REDIS_PASSWORD APP_SECRET JWT_ACCESS_SECRET JWT_REFRESH_SECRET CRYPTO_MASTER_KEY DOCUMENTS_ENCRYPTION_KEY"
ANSWERS="APP_URL NEXT_PUBLIC_APP_URL NEXT_PUBLIC_API_URL NEXT_PUBLIC_WS_URL CORS_ORIGINS EMAIL_FROM NEXT_PUBLIC_LEGAL_NAME NEXT_PUBLIC_LEGAL_ADDRESS NEXT_PUBLIC_LEGAL_EMAIL NEXT_PUBLIC_LEGAL_JURISDICTION"

say() { printf '%s\n' "$*"; }
stop() { printf 'Stopped: %s\n' "$*" >&2; exit 1; }
compose() { docker compose -f docker-compose.yml -f docker-compose.prod.yml "$@"; }

# read_value KEY: its value in .env, without quotes
read_value() {
  local value
  value=$(sed -n "s/^$1=//p" "$ENV_FILE" 2>/dev/null | tail -n 1)
  case "$value" in
    \'*\') value=${value#\'}; value=${value%\'}; value=$(printf '%s' "$value" | sed "s/\\\\'/'/g") ;;
    \"*\") value=${value#\"}; value=${value%\"} ;;
  esac
  printf '%s' "$value"
}

# save KEY VALUE: replaces the line, or adds it
save() {
  local value=$2
  case "$value" in
    *[!A-Za-z0-9_./:@,+-]*) value="'$(printf '%s' "$value" | sed "s/'/\\\\'/g")'" ;;
  esac
  KEY="$1=" LINE="$1=$value" awk '
    index($0, ENVIRON["KEY"]) == 1 { if (!done) print ENVIRON["LINE"]; done = 1; next }
    { print }
    END { if (!done) print ENVIRON["LINE"] }' "$ENV_FILE" > "$ENV_FILE.new"
  mv "$ENV_FILE.new" "$ENV_FILE"
}

# Empty, or the example value: everyone can read those on GitHub.
is_sample() {
  case "$1" in
    ''|*CHANGE_ME*|your-*|*your_*|dev-*|dev_*) return 0 ;;
  esac
  return 1
}

# ask KEY QUESTION [PATTERN HINT]: keeps the current answer on Enter
ask() {
  local current answer
  current=$(read_value "$1")
  if is_sample "$current"; then current=; fi
  while true; do
    if [ -n "$current" ]; then printf '%s [%s]: ' "$2" "$current"; else printf '%s: ' "$2"; fi
    IFS= read -r answer || stop "no answer"
    answer=${answer:-$current}
    if [ -n "$answer" ] && [[ "$answer" =~ ${3:-.} ]]; then break; fi
    say "  ${4:-Please enter a value.}"
  done
  save "$1" "$answer"
}

yes_no() {
  local answer
  printf '%s [y/N]: ' "$1"
  IFS= read -r answer || return 1
  [[ "$answer" =~ ^[Yy] ]]
}

# Present, and valid for at least another day.
has_certificate() {
  [ -s nginx/ssl/privkey.pem ] && [ -s nginx/ssl/fullchain.pem ] &&
    openssl x509 -checkend 86400 -noout -in nginx/ssl/fullchain.pem >/dev/null 2>&1
}

check() {
  local key bad=0
  [ -f "$ENV_FILE" ] || stop "there is no .env yet. Run ./setup.sh"
  for key in $SECRETS $ANSWERS; do
    if is_sample "$(read_value "$key")"; then say "  $key is missing or still the example value"; bad=1; fi
  done
  for key in $SECRETS; do
    if [ "$(read_value "$key" | wc -c)" -lt 16 ]; then say "  $key is too short"; bad=1; fi
  done
  [ "$bad" = 0 ] || return 1
  say "All needed values are set in .env."
}

if [ "${1:-}" = --check ]; then check; exit; fi
[ $# = 0 ] || stop "unknown option $1. Use ./setup.sh or ./setup.sh --check"
command -v openssl >/dev/null || stop "openssl is not installed"

if [ ! -f "$ENV_FILE" ]; then
  if docker volume ls -q 2>/dev/null | grep -qi "^$(basename "$PWD" | tr -cd '[:alnum:]_-')_postgres_data$"; then
    say "This computer already has a database for this folder, but .env is missing."
    say "New passwords will not open it. Put your saved copy of .env back if you have one."
    yes_no "Continue with new passwords anyway?" || stop "nothing was changed"
  fi
  cp .env.example "$ENV_FILE"
fi
chmod 600 "$ENV_FILE"

say ""
say "1 of 4: Web address"
domain=$(read_value APP_URL); domain=${domain#https://}
if is_sample "$domain"; then domain=; fi
while true; do
  if [ -n "$domain" ]; then printf 'Domain [%s]: ' "$domain"; else printf 'Domain, for example consult.example.com: '; fi
  IFS= read -r answer || stop "no answer"
  answer=${answer:-$domain}; answer=${answer#http://}; answer=${answer#https://}; answer=${answer%%/*}
  answer=$(printf '%s' "$answer" | tr '[:upper:]' '[:lower:]')
  if [[ "$answer" =~ ^([A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$ ]]; then break; fi
  say "  Please enter a domain without spaces, for example consult.example.com"
done
domain=$answer
for key in APP_URL NEXT_PUBLIC_APP_URL NEXT_PUBLIC_WS_URL CORS_ORIGINS; do save "$key" "https://$domain"; done
save NEXT_PUBLIC_API_URL "https://$domain/api/v1"
if is_sample "$(read_value EMAIL_FROM | sed 's/^no-reply@//')"; then save EMAIL_FROM "no-reply@$domain"; fi

say ""
say "2 of 4: Business details, shown on the terms, privacy and refund pages"
ask NEXT_PUBLIC_LEGAL_NAME "Business name"
ask NEXT_PUBLIC_LEGAL_ADDRESS "Business address, on one line"
ask NEXT_PUBLIC_LEGAL_EMAIL "Contact email" '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' "Please enter an email address."
ask NEXT_PUBLIC_LEGAL_JURISDICTION "Country or state whose law applies"

say ""
say "3 of 4: Off-site backups"
say "Without a second place, losing this server loses the backups too."
if yes_no "Do you have a private S3 bucket (or a compatible one) for backups?"; then
  ask BACKUP_S3_BUCKET "Bucket name" '^[a-z0-9][a-z0-9.-]+$' "Bucket names have small letters, digits, dots and dashes."
  ask AWS_REGION "Region"
  ask AWS_ACCESS_KEY_ID "Access key ID"
  current=$(read_value AWS_SECRET_ACCESS_KEY)
  printf 'Secret access key (not shown%s): ' "${current:+, Enter keeps the current one}"
  IFS= read -rs answer || stop "no answer"; say ""
  answer=${answer:-$current}
  [ -n "$answer" ] || stop "the secret access key is needed for off-site backups"
  save AWS_SECRET_ACCESS_KEY "$answer"
  printf 'Endpoint address, only when it is not Amazon [%s]: ' "$(read_value BACKUP_S3_ENDPOINT)"
  IFS= read -r answer || stop "no answer"
  if [ -n "$answer" ]; then save BACKUP_S3_ENDPOINT "$answer"; fi
fi

created=0
for key in $SECRETS; do
  if is_sample "$(read_value "$key")"; then save "$key" "$(openssl rand -hex 32)"; created=$((created + 1)); fi
done
say ""
say "Saved in .env. New passwords and keys created: $created."
say "IMPORTANT: keep a copy of .env in a safe place away from this server, such as a"
say "password manager. Without it, the backups and saved service keys cannot be read."
check

say ""
say "4 of 4: Start the site"
if ! has_certificate; then
  say "The site needs a certificate for $domain. Let's Encrypt gives one for free, and it is"
  say "renewed automatically. The domain has to point to this server already, and port 80 has"
  say "to be open. Their terms: https://letsencrypt.org/repository/"
  if yes_no "Do you accept their terms and want to get one now?"; then
    mkdir -p nginx/ssl
    # Port 80 has to be free for a moment.
    compose stop nginx >/dev/null 2>&1 || true
    compose run --rm --no-deps -p 80:80 --entrypoint certbot certbot certonly --standalone \
      --non-interactive --agree-tos --email "$(read_value NEXT_PUBLIC_LEGAL_EMAIL)" \
      -d "$domain" --deploy-hook /install-certificate.sh ||
      say "That did not work. The lines above say why."
  fi
fi
if ! has_certificate; then
  say "Without that, put a certificate for $domain into nginx/ssl/ as fullchain.pem and privkey.pem"
  say "(README, \"Production deployment\"). Then run ./setup.sh again."
  exit 0
fi
yes_no "Build and start it now? This takes several minutes." || exit 0
compose up -d --build

if yes_no "Create the first super admin now?"; then
  printf 'Email: '; IFS= read -r SEED_ADMIN_EMAIL
  while true; do
    printf 'Password, at least 12 characters (not shown): '; IFS= read -rs SEED_ADMIN_PASSWORD; say ""
    printf 'The same password again: '; IFS= read -rs answer; say ""
    if [ "${#SEED_ADMIN_PASSWORD}" -ge 12 ] && [ "$SEED_ADMIN_PASSWORD" = "$answer" ]; then break; fi
    say "  Too short, or the two are different."
  done
  export SEED_ADMIN_EMAIL SEED_ADMIN_PASSWORD # Passed by name, so they are not visible in the process list.
  compose run --rm -e SEED_ADMIN_EMAIL -e SEED_ADMIN_PASSWORD backend node dist/seed/seed.js
fi
say ""
say "Done. Sign in at https://$domain with an authenticator app at hand: admins set up two-factor first."
say "Then enter your service keys under Admin > Settings."
