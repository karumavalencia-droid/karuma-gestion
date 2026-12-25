#!/usr/bin/env bash
# Instala o actualiza KARUMA Vision en Ubuntu Server 24.04.
#   sudo ./install.sh              instala, activa el arranque automático e inicia
#   sudo ./install.sh --password   guarda la contraseña del grabador y reinicia
#   sudo ./install.sh --uninstall  quita el servicio (conserva /etc/karuma-vision)
set -euo pipefail

aqui="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
app=/opt/karuma-vision
etc=/etc/karuma-vision
unidad=/etc/systemd/system/karuma-vision.service

[[ $EUID -eq 0 ]] || { echo "Hay que ejecutarlo con sudo." >&2; exit 1; }

case "${1:-}" in
  --password)
    [[ -d $etc ]] || { echo "Primero hay que instalar: sudo ./install.sh" >&2; exit 1; }
    IFS= read -rsp "Contraseña del grabador (no se muestra): " clave; echo
    [[ -n $clave ]] || { echo "Contraseña vacía; no se cambia nada." >&2; exit 1; }
    (umask 077; printf '%s' "$clave" > "$etc/rtsp_password")
    chmod 600 "$etc/rtsp_password"
    systemctl restart karuma-vision
    echo "Guardada. Estado: karuma-vision status"
    exit 0 ;;
  --uninstall)
    systemctl disable --now karuma-vision 2>/dev/null || true
    rm -rf "$unidad" "$app" /usr/local/bin/karuma-vision
    systemctl daemon-reload
    echo "Servicio quitado. La configuración sigue en $etc."
    exit 0 ;;
  "") ;;
  *) echo "Opción desconocida: $1" >&2; exit 1 ;;
esac

if ! command -v ffmpeg >/dev/null || [[ ! -x /usr/bin/python3 ]]; then
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ffmpeg python3
fi
/usr/bin/python3 -c 'import sys; sys.exit(sys.version_info < (3, 11))' \
  || { echo "Hace falta Python 3.11 o posterior (Ubuntu 24.04)." >&2; exit 1; }

id karuma-vision &>/dev/null \
  || useradd --system --no-create-home --shell /usr/sbin/nologin karuma-vision

rm -rf "$app.nuevo"
install -d -m 755 "$app.nuevo/karuma_vision"
install -m 644 "$aqui"/../karuma_vision/*.py "$app.nuevo/karuma_vision/"
rm -rf "$app"
mv "$app.nuevo" "$app"

install -d -m 755 "$etc"
# Una actualización nunca pisa la configuración ni la contraseña existentes.
[[ -e $etc/config.toml ]] || install -m 644 "$aqui/config.simulada.toml" "$etc/config.toml"
[[ -e $etc/rtsp_password ]] || install -m 600 /dev/null "$etc/rtsp_password"
install -m 644 "$aqui/config.rtsp.example.toml" "$etc/config.rtsp.example.toml"

cat > /usr/local/bin/karuma-vision <<'FIN'
#!/bin/sh
export PYTHONPATH=/opt/karuma-vision PYTHONDONTWRITEBYTECODE=1
export CREDENTIALS_DIRECTORY="${CREDENTIALS_DIRECTORY:-/etc/karuma-vision}"
exec /usr/bin/python3 -P -m karuma_vision "$@"
FIN
chmod 755 /usr/local/bin/karuma-vision

install -m 644 "$aqui/karuma-vision.service" "$unidad"
systemctl daemon-reload
systemctl enable karuma-vision
systemctl restart karuma-vision
echo "Instalado. Estado: karuma-vision status"
