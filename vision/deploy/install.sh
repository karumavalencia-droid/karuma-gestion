#!/usr/bin/env bash
# Instala o actualiza KARUMA Vision en Ubuntu Server 24.04.
#   sudo ./install.sh                    instala o actualiza; si falla, vuelve atrás
#   sudo ./install.sh --password         guarda la contraseña del grabador y aplica
#   sudo ./install.sh --aplicar          aplica los cambios de config.toml
#   sudo ./install.sh --probar-red [IP]  comprueba que el filtro de red funciona
#   sudo ./install.sh --uninstall        quita el servicio (conserva la configuración)
set -euo pipefail

aqui="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
app=/opt/karuma-vision
etc=/etc/karuma-vision
estado=/var/lib/karuma-vision
unidad=/etc/systemd/system/karuma-vision.service
red=$unidad.d/red.conf

error() { echo "$*" >&2; exit 1; }

vision() {  # vision <carpeta del código> <orden>
  PYTHONPATH="$1" PYTHONDONTWRITEBYTECODE=1 CREDENTIALS_DIRECTORY="$etc" \
    /usr/bin/python3 -P -m karuma_vision "$2" --config "$etc/config.toml"
}

# Permite solo la IP del grabador configurado; en modo simulado, ninguna.
filtrar_red() {
  local ip
  ip="$(vision "$app" red)"
  rm -f "$red"
  if [[ -n $ip ]]; then
    install -d -m 755 "$unidad.d"
    printf '[Service]\nIPAddressAllow=%s\n' "$ip" > "$red"
  fi
  systemctl daemon-reload
  echo "Red permitida: este equipo${ip:+ y el grabador $ip}"
}

arrancar() {
  systemctl restart karuma-vision || return 1
  sleep 10
  systemctl is-active --quiet karuma-vision || return 1
  local codigo=0
  karuma-vision status >/dev/null || codigo=$?
  [[ $codigo -ne 2 ]]  # 2 = no responde; 1 = responde con cámaras caídas
}

aplicar() {
  vision "$app" check || error "No se aplica nada: hay que corregir $etc/config.toml"
  filtrar_red
  arrancar || error "El servicio no arranca: journalctl -u karuma-vision -n 50"
  echo "Aplicado. Estado: karuma-vision status"
}

[[ $EUID -eq 0 ]] || error "Hay que ejecutarlo con sudo."
[[ -z ${1:-} || $1 == --uninstall || -d $app ]] || error "Primero hay que instalar: sudo ./install.sh"

case "${1:-}" in
  --password)
    IFS= read -rsp "Contraseña del grabador (no se muestra): " clave || true; echo
    [[ -n $clave ]] || error "Contraseña vacía; no se cambia nada."
    systemctl stop karuma-vision
    # Se escribe aparte y se renombra: un corte de luz no la deja a medias.
    (umask 077; printf '%s' "$clave" > "$etc/.rtsp_password.nuevo")
    sync "$etc/.rtsp_password.nuevo"
    mv -f "$etc/.rtsp_password.nuevo" "$etc/rtsp_password"
    sync "$etc"
    rm -f "$estado/bloqueo.json"  # contraseña nueva: se prueba ya
    aplicar
    exit 0 ;;
  --aplicar)
    aplicar
    exit 0 ;;
  --probar-red)
    ip="${2:-$(ip -4 route show default | awk '{print $3; exit}')}"
    [[ -n $ip ]] || error "No hay router por defecto; hay que indicar una IP."
    reglas=()
    while IFS= read -r r; do reglas+=(-p "$r"); done \
      < <(systemctl show karuma-vision -p IPAddressAllow -p IPAddressDeny)
    cp "$aqui/probar_red.py" "$app/probar_red.py"
    libre="$(systemd-run -q --pipe --wait /usr/bin/python3 "$app/probar_red.py" "$ip")"
    filtrada="$(systemd-run -q --pipe --wait "${reglas[@]}" /usr/bin/python3 "$app/probar_red.py" "$ip")"
    echo "$ip sin filtro: $libre; con el filtro del servicio: $filtrada"
    [[ $libre == responde ]] || error "NO CONCLUYENTE: esa IP no responde ni sin filtro. Pruebe con otra."
    [[ $filtrada != responde ]] || error "MAL: el servicio podría llegar a $ip."
    echo "BIEN: el filtro funciona."
    exit 0 ;;
  --uninstall)
    systemctl disable --now karuma-vision 2>/dev/null || true
    rm -rf "$unidad" "$unidad.d" "$app" "$app.anterior" "$app.nuevo" "$estado" \
      /usr/local/bin/karuma-vision
    systemctl daemon-reload
    echo "Servicio quitado. La configuración sigue en $etc."
    exit 0 ;;
  "") ;;
  *) error "Opción desconocida: $1" ;;
esac

if ! command -v ffmpeg >/dev/null || [[ ! -x /usr/bin/python3 ]]; then
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ffmpeg python3
fi
/usr/bin/python3 -c 'import sys; sys.exit(sys.version_info < (3, 11))' \
  || error "Hace falta Python 3.11 o posterior (Ubuntu 24.04)."

id karuma-vision &>/dev/null \
  || useradd --system --no-create-home --shell /usr/sbin/nologin karuma-vision

install -d -m 755 "$etc"
# Una actualización nunca pisa la configuración ni la contraseña existentes.
[[ -e $etc/config.toml ]] || install -m 644 "$aqui/config.simulada.toml" "$etc/config.toml"
[[ -e $etc/rtsp_password ]] || install -m 600 /dev/null "$etc/rtsp_password"
install -m 644 "$aqui/config.rtsp.example.toml" "$etc/config.rtsp.example.toml"

rm -rf "$app.nuevo"
install -d -m 755 "$app.nuevo/karuma_vision"
install -m 644 "$aqui"/../karuma_vision/*.py "$app.nuevo/karuma_vision/"
# La unidad viaja con el código: así ambos vuelven atrás juntos.
install -m 644 "$aqui/karuma-vision.service" "$app.nuevo/karuma-vision.service"
vision "$app.nuevo" check \
  || error "La versión nueva no acepta la configuración actual. No se ha cambiado nada."

cat > /usr/local/bin/karuma-vision <<'FIN'
#!/bin/sh
export PYTHONPATH=/opt/karuma-vision PYTHONDONTWRITEBYTECODE=1
export CREDENTIALS_DIRECTORY="${CREDENTIALS_DIRECTORY:-/etc/karuma-vision}"
exec /usr/bin/python3 -P -m karuma_vision "$@"
FIN
chmod 755 /usr/local/bin/karuma-vision

poner_unidad() {
  install -m 644 "$app/karuma-vision.service" "$unidad"
  filtrar_red
  systemctl enable --quiet karuma-vision
}

if [[ -d $app ]]; then
  rm -rf "$app.anterior"
  mv "$app" "$app.anterior"
fi
mv "$app.nuevo" "$app"
if poner_unidad && arrancar; then
  echo "Instalado. Estado: karuma-vision status"
  exit 0
fi

echo "La versión nueva no arranca." >&2
journalctl -u karuma-vision -n 10 --no-pager -o cat >&2 || true
[[ -f $app.anterior/karuma-vision.service ]] || error "No hay versión anterior a la que volver."
rm -rf "$app"
mv "$app.anterior" "$app"
poner_unidad
arrancar || error "Tampoco arranca la versión anterior."
error "Se ha vuelto a la versión anterior, que está funcionando."
