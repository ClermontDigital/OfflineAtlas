#!/bin/sh
# Gives the atlas a secure address (https), which phones and tablets need before they'll keep maps for when they're
# away from this server. It works with no internet: the atlas makes its own certificate, and each device is told once
# to trust it (the page at http://<this computer>:8095/trust.html says how).
#
#   ./https.sh          set up, check or renew what ATLAS_HTTPS and ATLAS_HTTPS_NAMES in .env ask for. update.sh runs
#                       this. With no names given it uses the address this computer has now, so it follows a change
#   ./https.sh --new    throw the certificate away and make a new one. Every device has to trust the new one
#
# What it makes, in https/:
#   root.crt, root.key  the certificate devices trust, good for ten years. It can only vouch for web addresses on a
#                       home or office network (192.168.x.x and the like, names ending .local or .home.arpa) and
#                       the names in ATLAS_HTTPS_NAMES: never for a public website. Never share root.key: whoever
#                       has it can pretend to be this atlas, or another address on your network, to those devices.
#                       It stays here: no container is given it
#   proxy/              all the offline-atlas-https container gets: a certificate for this atlas's own addresses,
#                       signed with the one above and good for a little over two years, its key, and its settings.
#                       Running this again in the second year renews it
set -eu
# names are split on spaces below: never let the shell match them against file names
set -f
cd "$(dirname "$0")"
[ -f .env ] && { set -a; . ./.env; set +a; }
say() { echo "$(date '+%F %T') $*"; }
fail() { say "Secure address: $*"; exit 1; }
mkdir -p data/places

if [ "${ATLAS_HTTPS:-no}" != yes ]; then rm -f data/places/https.json data/places/atlas-root.crt; exit 0; fi
PORT=${ATLAS_HTTPS_PORT:-8443}
case $PORT in ''|*[!0-9]*) fail "ATLAS_HTTPS_PORT has to be a number" ;; esac
[ "$PORT" -ge 1 ] && [ "$PORT" -le 65535 ] || fail "ATLAS_HTTPS_PORT has to be between 1 and 65535"
command -v openssl >/dev/null || fail "needs openssl"

is_ip() { echo "$1" | grep -Eq '^[0-9]{1,3}(\.[0-9]{1,3}){3}$'; }
# addresses that only exist on a home or office network, or between your own devices (the last is what Tailscale uses)
home_ip() { echo "$1" | grep -Eq '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.)'; }
home_name() { case $1 in *.local|*.home.arpa) return 0 ;; *) return 1 ;; esac; }

names=$(echo "${ATLAS_HTTPS_NAMES:-}" | tr ',' ' ' | tr 'A-Z' 'a-z')
# nothing given: use the address this computer has on the network right now, and its name. Run again (update.sh does)
# after the address changes; devices don't need to trust anything new, because the certificate covers every home address
if [ -z "$(echo $names)" ]; then
  ip=$( (ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -1) || true)
  [ -n "$ip" ] || ip=$( (ipconfig getifaddr "$(route -n get default 2>/dev/null | awk '/interface:/{print $2}')" 2>/dev/null) || true)
  [ -n "$ip" ] || ip=$( (hostname -I 2>/dev/null | tr ' ' '\n' | grep -E '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)' | head -1) || true)
  host=$( (hostname -s 2>/dev/null || hostname 2>/dev/null) | tr 'A-Z' 'a-z' | sed 's/\..*//')
  case $host in ''|*[!a-z0-9-]*|-*|*-|localhost) host= ;; esac
  names="$ip${host:+ $host.local}"
  [ -n "$(echo $names)" ] || fail "couldn't work out this computer's address. Put it in ATLAS_HTTPS_NAMES in .env, the way people type it: 192.168.1.20 or atlas.local"
fi
names=$(for n in $names; do echo "$n"; done | awk '!seen[$0]++' | tr '\n' ' ')
names=${names% }

for n in $names; do
  case $n in
    *:*|*/*) fail "'$n' isn't an address this can use. Give a name or an address like 192.168.1.20, with no http:// and no port" ;;
    *[!a-z0-9.-]*|.*|*.|-*|*-|*..*|*.-*|*-.*) fail "'$n' doesn't look like a name or an address" ;;
  esac
  if is_ip "$n"; then
    for part in $(echo "$n" | tr '.' ' '); do [ "$part" -le 255 ] || fail "'$n' isn't an address: each of its four numbers is 255 at most"; done
  else
    case $n in *[a-z]*) ;; *) fail "'$n' isn't a name or a whole address like 192.168.1.20" ;; esac
    # the certificate vouches for a name and everything under it, so a name has to be narrow enough to be this
    # computer's own: "com" or "co.uk" would cover half the internet
    if [ "$n" != localhost ] && ! home_name "$n"; then
      case $n in
        *.*.*) ;;
        *.*) fail "'$n' is too wide a name: the certificate would vouch for every address ending in it. Give this computer's full name, like atlas.$n" ;;
        *) fail "'$n' has no ending. Use $n.local, or this computer's address like 192.168.1.20" ;;
      esac
    fi
  fi
done

# what the certificate may vouch for beyond home addresses, kept beside it: one line each, as listed when it was made
extra() { for n in $names; do if is_ip "$n"; then home_ip "$n" || echo "$n"; else home_name "$n" || echo "$n"; fi; done; }
covered() {
  if is_ip "$1"; then home_ip "$1" && return 0; else home_name "$1" && return 0; fi
  grep -qxF "$1" https/names 2>/dev/null
}
# a moment as openssl wants it (YYMMDDHHMMSSZ), so many days from now. GNU, BusyBox and BSD date differ
stamp() { t=$(($(date +%s) + $1 * 86400)); date -u -d "@$t" +%y%m%d%H%M%SZ 2>/dev/null || date -u -r "$t" +%y%m%d%H%M%SZ; }
until_of() { openssl x509 -in "$1" -noout -enddate | cut -d= -f2; }

mkdir -p https; chmod 700 https
if [ "${1:-}" = --new ] && [ -f https/root.crt ]; then
  # the old certificate is kept so it can be recognised on a device and removed; its key is destroyed
  mv https/root.crt "https/old-$(date +%Y%m%d-%H%M%S).crt"; rm -f https/root.key https/names; rm -rf https/proxy
  say "Secure address: the old certificate is finished with. Remove it from the devices that trusted it"
fi

if [ ! -f https/root.crt ] || [ ! -f https/root.key ]; then
  [ ! -f https/root.crt ] || fail "https/root.key is missing, so this certificate can't be used any more. Make a new one with ./https.sh --new, then trust it on every device"
  first=${names%% *}
  allow="permitted;IP:10.0.0.0/255.0.0.0,permitted;IP:172.16.0.0/255.240.0.0,permitted;IP:192.168.0.0/255.255.0.0,permitted;IP:100.64.0.0/255.192.0.0,permitted;DNS:local,permitted;DNS:home.arpa"
  for n in $(extra); do
    if is_ip "$n"; then allow="$allow,permitted;IP:$n/255.255.255.255"; else allow="$allow,permitted;DNS:$n"; fi
    say "Secure address: the certificate will also vouch for $n$(is_ip "$n" || echo ' and every name ending in it'), which isn't a home-network address"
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
basicConstraints = critical, CA:TRUE, pathlen:0
keyUsage = critical, keyCertSign, cRLSign
extendedKeyUsage = serverAuth
subjectKeyIdentifier = hash
nameConstraints = critical, $allow
EOF
  rm -f https/root.key
  if ( umask 077; openssl ecparam -name prime256v1 -genkey -noout -out https/root.key ) &&
     openssl req -x509 -new -key https/root.key -sha256 -days 3650 -config https/root.cnf -out https/root.new; then
    mv https/root.new https/root.crt; rm -f https/root.cnf
  else rm -f https/root.key https/root.new https/root.cnf; fail "openssl couldn't make the certificate"; fi
  extra > https/names; rm -rf https/proxy
  say "Secure address: made this atlas's certificate, good until $(until_of https/root.crt)"
fi

for n in $names; do
  covered "$n" || fail "this atlas's certificate can't vouch for '$n', which was added after it was made. Take it out of ATLAS_HTTPS_NAMES, or make a new certificate with ./https.sh --new (every device then has to trust the new one)"
done
# nothing here can renew what devices were told to trust: say so in good time
openssl x509 -in https/root.crt -noout -checkend 7776000 >/dev/null || say "Secure address: this atlas's certificate runs out on $(until_of https/root.crt). Make a new one with ./https.sh --new, then trust it on every device"

# the certificate the container answers with: this atlas's own addresses and nothing else. Made again when the
# addresses change, and when it has less than 400 days left
mkdir -p https/proxy; chmod 755 https/proxy
changed=
if [ "$(cat https/proxy/names 2>/dev/null || true)" != "$names" ] || [ ! -f https/proxy/site.key ] ||
   ! openssl x509 -in https/proxy/site.crt -noout -checkend 34560000 >/dev/null 2>&1; then
  work=https/signing; rm -rf $work; mkdir $work
  alt=$(for n in $names; do if is_ip "$n"; then printf 'IP:%s,' "$n"; else printf 'DNS:%s,' "$n"; fi; done)
  : > $work/index.txt; openssl rand -hex 16 > $work/serial
  cat > $work/ca.cnf <<EOF
[ca]
default_ca = atlas
[atlas]
database = $work/index.txt
serial = $work/serial
new_certs_dir = $work
default_md = sha256
policy = any
unique_subject = no
copy_extensions = none
[any]
organizationName = supplied
[req]
distinguished_name = dn
prompt = no
# no common name: older programs take one for a web address and check it against what the certificate may vouch for
[dn]
O = Offline Atlas
[site]
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature
extendedKeyUsage = serverAuth
subjectAltName = ${alt%,}
authorityKeyIdentifier = keyid
subjectKeyIdentifier = hash
EOF
  # starts a day ago, in case the clock here is ahead of a phone's with no internet to set either
  if ( umask 077; openssl ecparam -name prime256v1 -genkey -noout -out $work/site.key ) &&
     openssl req -new -key $work/site.key -config $work/ca.cnf -out $work/site.csr &&
     openssl ca -batch -config $work/ca.cnf -extensions site -cert https/root.crt -keyfile https/root.key \
       -startdate "$(stamp -1)" -enddate "$(stamp 820)" -notext -in $work/site.csr -out $work/site.crt >$work/log 2>&1 &&
     openssl verify -CAfile https/root.crt $work/site.crt >>$work/log 2>&1; then
    # the container reads these as an outsider: the folder above them keeps everyone else on this computer out
    chmod 644 $work/site.key $work/site.crt
    mv $work/site.crt https/proxy/site.crt; mv $work/site.key https/proxy/site.key; echo "$names" > https/proxy/names
    rm -rf $work; changed=yes
    say "Secure address: certificate for $(echo "$names" | sed 's/ /, /g') made, good until $(until_of https/proxy/site.crt)"
  else tail -5 $work/log 2>/dev/null || true; rm -rf $work; fail "openssl couldn't sign the certificate for $names"; fi
fi

first=${names%% *}
sites=$(for n in $names; do printf 'https://%s:%s, ' "$n" "$PORT"; done)
cat > https/proxy/Caddyfile.new <<EOF
# Written by https.sh from ATLAS_HTTPS_NAMES and ATLAS_HTTPS_PORT in .env. Change those and run it again.
{
	admin off
	auto_https off
	# a browser that asks for an address by number doesn't say which one it wants: the one certificate covers them all
	default_sni $first
	servers {
		protocols h1 h2
	}
}
${sites%, } {
	tls /https/site.crt /https/site.key
	# the routing engine, when it's there: a secure page can't talk to a plain http port
	handle_path /routes/* {
		reverse_proxy routes:8002
	}
	handle {
		reverse_proxy atlas:8080
	}
}
EOF
cmp -s https/proxy/Caddyfile.new https/proxy/Caddyfile 2>/dev/null || changed=yes
mv https/proxy/Caddyfile.new https/proxy/Caddyfile; chmod 644 https/proxy/Caddyfile https/proxy/names

# for the page: where the secure atlas is, and the certificate to hand to devices (never a key)
print=$(openssl x509 -in https/root.crt -noout -fingerprint -sha256 | cut -d= -f2)
list=$(for n in $names; do printf '"%s",' "$n"; done)
also=$(for n in $(cat https/names 2>/dev/null); do printf '"%s",' "$n"; done)
cp https/root.crt data/places/atlas-root.new; chmod 644 data/places/atlas-root.new; mv data/places/atlas-root.new data/places/atlas-root.crt
printf '{"names":[%s],"port":%s,"also":[%s],"until":"%s"}\n' "${list%,}" "$PORT" "${also%,}" "$(until_of https/root.crt)" > data/places/https.new
chmod 644 data/places/https.new; mv data/places/https.new data/places/https.json
say "Secure address: https://$first:$PORT. To use it on a phone, open http://$first:${ATLAS_PORT:-8095}/trust.html on the phone"
say "Secure address: the certificate devices are asked to trust has this fingerprint (SHA-256), to compare if you like: $print"
[ -z "$changed" ] || say "Secure address: start or restart it to use these settings: docker compose up -d --force-recreate https"
