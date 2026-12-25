#!/usr/bin/env bash
# Conecta el equipo con el panel del propietario (página «Cámaras»).
#   sudo ./conectar.sh                 activa el aviso y muestra la huella
#   sudo ./conectar.sh --desconectar   lo quita y borra la clave
#
# No toca el servicio de cámaras. La clave se genera aquí y no se muestra nunca; la
# huella que aparece en pantalla no es secreta.
set -euo pipefail

aqui="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
destino=/opt/karuma-vision-aviso
clave=/etc/karuma-vision/panel_token
sistema=/etc/systemd/system

[[ $EUID -eq 0 ]] || { echo "Hay que ejecutarlo con sudo." >&2; exit 1; }

case "${1:-}" in
  --desconectar)
    if [[ -e $sistema/karuma-vision-aviso.timer ]]; then
      systemctl disable --now karuma-vision-aviso.timer
      systemctl stop karuma-vision-aviso.service
    fi
    rm -rf "$destino" "$clave" "$sistema"/karuma-vision-aviso.{service,timer}
    systemctl daemon-reload
    echo "Desconectado. El panel dirá que no hay noticias del equipo."
    exit 0 ;;
  "") ;;
  *) echo "Opción desconocida: $1" >&2; exit 1 ;;
esac

[[ -e /etc/karuma-vision/config.aplicada.toml ]] \
  || { echo "Primero hay que instalar: sudo ./install.sh" >&2; exit 1; }

if [[ ! -s $clave ]]; then
  (umask 077; python3 -c 'import secrets; print(secrets.token_urlsafe(32), end="")' > "$clave.nuevo")
  mv -f "$clave.nuevo" "$clave"
fi
install -d -m 755 "$destino"
install -m 644 "$aqui/avisar.py" "$destino/"
install -m 644 "$aqui"/karuma-vision-aviso.{service,timer} "$sistema/"
systemctl daemon-reload
systemctl enable --now karuma-vision-aviso.timer

echo
echo "Huella del equipo (VISION_DEVICE_SHA256):"
sha256sum < "$clave" | cut -d' ' -f1
echo
if systemctl start karuma-vision-aviso.service; then
  echo "Conectado: el panel ha recibido el estado."
else
  echo "El panel aún no lo acepta. Es normal hasta configurar allí la huella."
  journalctl -u karuma-vision-aviso.service -n 3 --no-pager -o cat || true
fi
