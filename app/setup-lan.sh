#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
lan_ip=${1:-$(ipconfig getifaddr en0)}
case "$lan_ip" in
  10.*|192.168.*|172.1[6-9].*|172.2[0-9].*|172.3[01].*) ;;
  *) echo 'Укажи приватный IPv4-адрес Mac в сети Wi-Fi.' >&2; exit 1 ;;
esac
umask 077
mkdir -p .local
folder=.local/forever-lan
mkdir "$folder"
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 7 \
  -keyout "$folder/ca.key" -out "$folder/ca.pem" -subj '/CN=Forever LAN Test CA' \
  -addext 'basicConstraints=critical,CA:TRUE,pathlen:0' -addext 'keyUsage=critical,keyCertSign,cRLSign'
openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
  -keyout "$folder/server.key" -out "$folder/server.csr" -subj "/CN=$lan_ip"
cat > "$folder/server.ext" <<EXTENSIONS
subjectAltName=IP:$lan_ip
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature
extendedKeyUsage=serverAuth
EXTENSIONS
openssl x509 -req -in "$folder/server.csr" -CA "$folder/ca.pem" -CAkey "$folder/ca.key" \
  -CAcreateserial -days 7 -sha256 -extfile "$folder/server.ext" -out "$folder/server.pem"
openssl x509 -in "$folder/ca.pem" -outform DER -out "$folder/Forever LAN Test CA.cer"
cat > "$folder/launch.env" <<SETTINGS
FOREVER_ORIGIN=https://$lan_ip:4181
FOREVER_BIND=$lan_ip
FOREVER_TLS_CERT="$PWD/$folder/server.pem"
FOREVER_TLS_KEY="$PWD/$folder/server.key"
SETTINGS
printf 'Прямой адрес для Android — https://%s:4181\n' "$lan_ip"
