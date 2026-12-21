#!/bin/bash
# Gives GitHub what it needs to sign and notarise the Mac app, as repository secrets of this repo, so the
# "Desktop apps" workflow makes a Mac app that opens without any warning. Run it on the Mac that has the
# certificate, once (and again when the certificate is renewed):
#
#   desktop/scripts/mac-signing-secrets.sh --key-id KEYID --issuer ISSUER-UUID [--p8 FILE] [--p12 FILE] [--repo OWNER/REPO]
#
#   --key-id, --issuer  an App Store Connect API key (Users and Access, Integrations, Team Keys), for notarising.
#                       The key needs the Developer role or higher.
#   --p8                the key's file (default: ~/.appstoreconnect/private_keys/AuthKey_KEYID.p8)
#   --p12               your "Developer ID Application" certificate with its private key, exported from Keychain
#                       Access (right-click it, Export). Without it, the script exports it from your login keychain:
#                       macOS asks for your password once for each key in the keychain, and only the Developer ID
#                       one goes to GitHub.
#
# It needs the GitHub CLI (gh), signed in with access to the repository's secrets. Nothing is left on disk.
set -euo pipefail

REPO=ClermontDigital/OfflineAtlas KEY_ID='' ISSUER='' P8='' P12=''
while [[ $# -gt 0 ]]; do
  case "$1" in
    --key-id) KEY_ID=$2; shift 2 ;;
    --issuer) ISSUER=$2; shift 2 ;;
    --p8) P8=$2; shift 2 ;;
    --p12) P12=$2; shift 2 ;;
    --repo) REPO=$2; shift 2 ;;
    -h|--help) sed -n '2,20p' "$0"; exit 0 ;;
    *) echo "Unknown option $1 (see --help)" >&2; exit 1 ;;
  esac
done
[[ -n $KEY_ID && -n $ISSUER ]] || { echo "Give --key-id and --issuer (see --help)" >&2; exit 1; }
P8=${P8:-$HOME/.appstoreconnect/private_keys/AuthKey_$KEY_ID.p8}
[[ -f $P8 ]] || { echo "No API key file at $P8" >&2; exit 1; }
command -v gh >/dev/null || { echo "Install the GitHub CLI first: brew install gh" >&2; exit 1; }
# the Mac's own openssl (LibreSSL) writes a .p12 that the security tool on GitHub's Macs can read
OPENSSL=/usr/bin/openssl

WORK=$(mktemp -d)
chmod 700 "$WORK"
trap 'rm -rf "$WORK"' EXIT
PASS=$($OPENSSL rand -base64 30 | tr -d '\n/+=')

NAME=$(security find-identity -v -p codesigning | awk -F'"' '/Developer ID Application/ {print $2; exit}')
[[ -n $NAME ]] || { echo "No Developer ID Application certificate in your keychain" >&2; exit 1; }
echo "Certificate: $NAME"

if [[ -n $P12 ]]; then
  read -r -s -p "The password you gave $P12 when exporting it: " IN; echo
  $OPENSSL pkcs12 -in "$P12" -passin "pass:$IN" -nodes -out "$WORK/all.pem"
else
  echo "Exporting from the login keychain: macOS asks for your password for each key in it."
  EXPORT=$($OPENSSL rand -hex 16)
  security export -t identities -f pkcs12 -P "$EXPORT" -o "$WORK/all.p12" >/dev/null
  $OPENSSL pkcs12 -in "$WORK/all.p12" -passin "pass:$EXPORT" -nodes -out "$WORK/all.pem"
fi

# just the Developer ID certificate and the private key that goes with it
python3 - "$WORK/all.pem" "$WORK" "$NAME" <<'PY'
import re, subprocess, sys
pem, work, name = sys.argv[1], sys.argv[2], sys.argv[3]
text = open(pem).read()
blocks = re.findall(r'((?:[^\n]*\n)*?)(-----BEGIN ([A-Z ]+)-----\n.*?-----END \3-----\n)', text, re.S)
certs = [(head, body) for head, body, kind in blocks if kind == 'CERTIFICATE']
keys = [(head, body) for head, body, kind in blocks if 'PRIVATE KEY' in kind]
cert = next((b for h, b in certs if f'CN={name}' in h.replace(' = ', '=') or f'CN = {name}' in h), None)
if not cert:
    sys.exit('The Developer ID certificate is not in the export')
def modulus(cmd, body):
    return subprocess.run(['/usr/bin/openssl', cmd, '-noout', '-modulus'], input=body, capture_output=True, text=True).stdout
want = modulus('x509', cert)
key = next((b for h, b in keys if modulus('rsa', b) == want), None)
if not key:
    sys.exit('The private key for the Developer ID certificate is not in the export')
open(f'{work}/cert.pem', 'w').write(cert)
open(f'{work}/key.pem', 'w').write(key)
PY
rm -f "$WORK/all.pem" "$WORK/all.p12"
$OPENSSL pkcs12 -export -inkey "$WORK/key.pem" -in "$WORK/cert.pem" -name "$NAME" -certpbe PBE-SHA1-3DES -keypbe PBE-SHA1-3DES \
  -passout "pass:$PASS" -out "$WORK/developer-id.p12"
rm -f "$WORK/key.pem"

base64 -i "$WORK/developer-id.p12" | tr -d '\n' | gh secret set MAC_CERTIFICATE --repo "$REPO"
gh secret set MAC_CERTIFICATE_PASSWORD --repo "$REPO" --body "$PASS"
gh secret set APPLE_API_KEY --repo "$REPO" < "$P8"
gh secret set APPLE_API_KEY_ID --repo "$REPO" --body "$KEY_ID"
gh secret set APPLE_API_ISSUER --repo "$REPO" --body "$ISSUER"
echo "Done. The next Mac build of $REPO is signed with \"$NAME\" and notarised."
