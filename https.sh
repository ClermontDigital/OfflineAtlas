#!/bin/sh
# Gives the atlas a secure address (https), which phones and tablets need before they'll keep maps for when they're
# away from this server. It works with no internet: the atlas makes its own certificate, and each device is told once
# to trust it (the page at http://<this computer>:8095/trust.html says how).
#
#   ./https.sh          set up, or check, what ATLAS_HTTPS and ATLAS_HTTPS_NAMES in .env ask for (update.sh runs this).
#                       With no names given it uses the address this computer has now, so it follows a change of address
#   ./https.sh --new    throw the certificate away and make a new one. Every device has to trust the new one
#
# What it makes, in https/ (never share root.key: whoever has it can pretend to be this atlas):
#   root.crt, root.key  the certificate devices trust. Good for ten years. It can only vouch for addresses on a home
#                       network (192.168.x.x and the like, names ending .local, .lan, .home.arpa or .internal) and
#                       the names in ATLAS_HTTPS_NAMES, so it's no use for pretending to be a bank
#   Caddyfile           settings for the offline-atlas-https container, which signs its own short-lived certificates
#                       with the one above and renews them by itself
set -eu
cd "$(dirname "$0")"
[ -f .env ] && { set -a; . ./.env; set +a; }
say() { echo "$(date '+%F %T') $*"; }
mkdir -p data/places

if [ "${ATLAS_HTTPS:-no}" != yes ]; then rm -f data/places/https.json data/places/atlas-root.crt; exit 0; fi
PORT=${ATLAS_HTTPS_PORT:-8443}
names=$(echo "${ATLAS_HTTPS_NAMES:-}" | tr ',' ' ' | tr 'A-Z' 'a-z')
names=$(for n in $names; do echo "$n"; done | awk '!seen[$0]++' | tr '\n' ' ')
# nothing given: use the address this computer has on the network right now, and its name. Run again (update.sh does)
# after the address changes; devices don't need to trust anything new, because the certificate covers every home address
if [ -z "$names" ]; then
  ip=$( (ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -1) || true)
  [ -n "$ip" ] || ip=$( (ipconfig getifaddr "$(route -n get default 2>/dev/null | awk '/interface:/{print $2}')" 2>/dev/null) || true)
  [ -n "$ip" ] || ip=$( (hostname -I 2>/dev/null | tr ' ' '\n' | grep -E '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)' | head -1) || true)
  host=$( (hostname -s 2>/dev/null || hostname 2>/dev/null) | tr 'A-Z' 'a-z' | sed 's/\..*//')
  case $host in ''|*[!a-z0-9-]*|-*|localhost) host= ;; esac
  names="$ip${host:+ $host.local}"; names=${names# }
  [ -n "$names" ] || { say "Secure address: couldn't work out this computer's address. Put it in ATLAS_HTTPS_NAMES in .env, the way people type it: 192.168.1.20 or atlas.local"; exit 1; }
fi
command -v openssl >/dev/null || { say "Secure address: needs openssl"; exit 1; }
for n in $names; do
  case $n in
    *:*|*/*) say "Secure address: '$n' isn't an address this can use. Give a name or an address like 192.168.1.20, with no http:// and no port"; exit 1 ;;
    *[!a-z0-9.-]*|.*|*.|-*) say "Secure address: '$n' doesn't look like a name or an address"; exit 1 ;;
  esac
done

is_ip() { echo "$1" | grep -Eq '^[0-9]{1,3}(\.[0-9]{1,3}){3}$'; }
# addresses that only exist on a home or office network, or between your own devices
home_ip() { echo "$1" | grep -Eq '^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2[0-9]|3[01])\.|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.)'; }
home_name() { case $1 in *.local|*.lan|*.home.arpa|*.internal) return 0 ;; *) return 1 ;; esac; }
# the certificate lists what it may vouch for; the names it was made with are kept beside it
covered() {
  if is_ip "$1"; then home_ip "$1" && return 0; else home_name "$1" && return 0; fi
  grep -qxF "$1" https/names 2>/dev/null
}

mkdir -p https; chmod 700 https
if [ "${1:-}" = --new ] && [ -f https/root.crt ]; then
  old=https/old-$(date +%Y%m%d-%H%M%S); mkdir "$old"; mv https/root.crt https/root.key "$old"/; mv https/names "$old"/ 2>/dev/null || true
  say "Secure address: the old certificate is in $old. Devices that trusted it can have it removed"
fi

if [ ! -f https/root.crt ] || [ ! -f https/root.key ]; then
  first=${names%% *}
  allow="permitted;IP:10.0.0.0/255.0.0.0,permitted;IP:172.16.0.0/255.240.0.0,permitted;IP:192.168.0.0/255.255.0.0,permitted;IP:100.64.0.0/255.192.0.0,permitted;IP:169.254.0.0/255.255.0.0,permitted;DNS:local,permitted;DNS:lan,permitted;DNS:home.arpa,permitted;DNS:internal"
  for n in $names; do
    if is_ip "$n"; then home_ip "$n" || allow="$allow,permitted;IP:$n/255.255.255.255"
    else home_name "$n" || allow="$allow,permitted;DNS:$n"; fi
  done
  cat > https/root.cnf <<EOF
[req]
distinguished_name = dn
x509_extensions = ca
prompt = no
[dn]
O = Offline Atlas
CN = Offline Atlas at $first ($(date +%Y-%m-%d))
[ca]
basicConstraints = critical, CA:TRUE, pathlen:1
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
nameConstraints = critical, $allow
EOF
  ( umask 077; openssl ecparam -name prime256v1 -genkey -noout -out https/root.key )
  openssl req -x509 -new -key https/root.key -sha256 -days 3650 -config https/root.cnf -out https/root.crt
  rm -f https/root.cnf
  for n in $names; do echo "$n"; done > https/names
  say "Secure address: made this atlas's certificate, good until $(openssl x509 -in https/root.crt -noout -enddate | cut -d= -f2)"
fi

for n in $names; do
  covered "$n" || { say "Secure address: this atlas's certificate can't vouch for '$n', which was added after it was made. Take it out of ATLAS_HTTPS_NAMES, or make a new certificate with ./https.sh --new (every device then has to trust the new one)"; exit 1; }
done
# when a certificate has run out or is about to, say so: nothing here can renew what devices were told to trust
openssl x509 -in https/root.crt -noout -checkend 7776000 >/dev/null || say "Secure address: this atlas's certificate runs out on $(openssl x509 -in https/root.crt -noout -enddate | cut -d= -f2). Make a new one with ./https.sh --new, then trust it on every device"

first=${names%% *}
sites=$(for n in $names; do printf 'https://%s:%s ' "$n" "$PORT"; done)
cat > https/Caddyfile.new <<EOF
# Written by https.sh from ATLAS_HTTPS_NAMES and ATLAS_HTTPS_PORT in .env. Change those and run it again.
{
	admin off
	auto_https disable_redirects
	skip_install_trust
	# a browser that asks for an address by number doesn't say which one it wants
	default_sni $first
	storage file_system /tmp/caddy
	pki {
		ca local {
			name "Offline Atlas"
			# long enough that a clock that's drifted with no internet to set it doesn't matter
			intermediate_lifetime 30d
			root {
				cert /https/root.crt
				key /https/root.key
			}
		}
	}
}
${sites% } {
	tls {
		issuer internal {
			lifetime 7d
		}
	}
	# the routing engine, when it's there: the page can't talk to a plain http port from a secure page
	handle_path /routes/* {
		reverse_proxy routes:8002
	}
	handle {
		reverse_proxy atlas:8080
	}
}
EOF
changed=; cmp -s https/Caddyfile.new https/Caddyfile 2>/dev/null || changed=yes
mv https/Caddyfile.new https/Caddyfile

# for the page: where the secure atlas is, and the certificate to hand to devices (never the key)
cp https/root.crt data/places/atlas-root.crt
print=$(openssl x509 -in https/root.crt -noout -fingerprint -sha256 | cut -d= -f2)
until=$(openssl x509 -in https/root.crt -noout -enddate | cut -d= -f2)
list=$(for n in $names; do printf '"%s",' "$n"; done)
printf '{"names":[%s],"port":%s,"fingerprint":"%s","until":"%s"}\n' "${list%,}" "$PORT" "$print" "$until" > data/places/https.new
mv data/places/https.new data/places/https.json
say "Secure address: https://$first:$PORT. To use it on a phone, open http://$first:${ATLAS_PORT:-8095}/trust.html on the phone"
[ -z "$changed" ] || say "Secure address: the settings changed. Start or restart it to use them: docker compose up -d --force-recreate https"
