#!/bin/sh
# certbot runs this after it got or renewed a certificate (--deploy-hook, set in
# setup.sh). Copies it to nginx/ssl, where nginx reads it within 6 hours.
set -eu
umask 077
to=${SSL_DIR:-/ssl}
for file in privkey fullchain; do
  cp -L "$RENEWED_LINEAGE/$file.pem" "$to/$file.pem.new"
done
# The certificate itself is public, and setup.sh reads its end date.
chmod 644 "$to/fullchain.pem.new"
# Both copies worked: put them in place together.
mv "$to/privkey.pem.new" "$to/privkey.pem"
mv "$to/fullchain.pem.new" "$to/fullchain.pem"
