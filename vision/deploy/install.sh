#!/usr/bin/env bash
# Instala o actualiza KARUMA Vision en Ubuntu Server 24.04.
#   sudo ./install.sh                     instala o actualiza; si falla, vuelve atrás
#   sudo ./install.sh --password          guarda la contraseña del grabador y aplica
#   sudo ./install.sh --aplicar           aplica los cambios de config.toml
#   sudo ./install.sh --probar-red [IP…]  comprueba que el filtro de red funciona
#   sudo ./install.sh --uninstall         quita el servicio (conserva la configuración)
#
# Códigos de salida: 0 bien; 1 no se ha podido (lo anterior sigue funcionando o
# no había nada); 2 el servicio ha quedado parado y hay que intervenir.
#
# Ojo: «set -e» no actúa dentro de una función llamada desde un «if», «&&» o
# «||». Por eso cada paso de las funciones lleva su propio «|| return 1».
set -euo pipefail

aqui="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
raiz="${KARUMA_VISION_RAIZ:-}"  # solo para las pruebas automáticas
app=$raiz/opt/karuma-vision
nueva=$app.nuevo
respaldo=$app.anterior
etc=$raiz/etc/karuma-vision
estado=$raiz/var/lib/karuma-vision
sistema=$raiz/etc/systemd/system
unidad=$sistema/karuma-vision.service
red=$unidad.d/red.conf
orden=$raiz/usr/local/bin/karuma-vision

aviso() { echo "$*" >&2; }
error() { aviso "$*"; exit 1; }
grave() { aviso "$*"; exit 2; }

vision() {  # vision <carpeta del código> <orden>
  PYTHONPATH="$1" PYTHONDONTWRITEBYTECODE=1 CREDENTIALS_DIRECTORY="$etc" \
    /usr/bin/python3 -P -m karuma_vision "$2" --config "$etc/config.toml"
}

# Escribe la IP del grabador configurado, o nada en modo simulado.
ip_grabador() {
  local ip
  ip="$(vision "$1" red)" || return 1
  [[ -z $ip || $ip =~ ^[0-9]+(\.[0-9]+){3}$ ]] || return 1
  printf '%s' "$ip"
}

# Copia y renombra: el destino nunca queda a medias.
colocar() {  # colocar <origen> <destino>
  local temporal
  temporal="$(dirname "$2")/.$(basename "$2").nuevo"
  install -m 644 "$1" "$temporal" || return 1
  mv -f "$temporal" "$2" || return 1
}

filtrar_red() {  # filtrar_red <IP o vacío>
  if [[ -z $1 ]]; then
    rm -f "$red" || return 1
  else
    install -d -m 755 "$unidad.d" || return 1
    printf '[Service]\nIPAddressAllow=%s\n' "$1" > "$unidad.d/.red.nuevo" || return 1
    chmod 644 "$unidad.d/.red.nuevo" || return 1
    mv -f "$unidad.d/.red.nuevo" "$red" || return 1
  fi
}

arrancar() {
  local pid codigo
  systemctl daemon-reload || return 1
  systemctl enable --quiet karuma-vision || return 1
  systemctl restart karuma-vision || return 1
  pid="$(systemctl show karuma-vision -p MainPID --value)" || return 1
  [[ $pid =~ ^[1-9][0-9]*$ ]] || return 1
  for _ in 1 2 3 4 5 6; do
    sleep 5
    codigo=0
    vision "$app" status >/dev/null 2>&1 || codigo=$?
    # 0 = todo bien; 3 = servicio sano con cámaras sin imagen, que no es un
    # fallo de instalación. Cualquier otro código no vale.
    [[ $codigo -eq 0 || $codigo -eq 3 ]] && break
  done
  [[ $codigo -eq 0 || $codigo -eq 3 ]] || return 1
  systemctl is-active --quiet karuma-vision || return 1
  # El mismo proceso de principio a fin: no se está reiniciando en bucle.
  [[ "$(systemctl show karuma-vision -p MainPID --value)" == "$pid" ]] || return 1
}

aplicar() {
  local ip
  vision "$app" check || error "No se aplica nada: hay que corregir $etc/config.toml"
  ip="$(ip_grabador "$app")" || error "No se aplica nada: no se obtiene la IP del grabador."
  filtrar_red "$ip" || error "No se aplica nada: no se puede escribir el filtro de red."
  arrancar || grave "El servicio no arranca bien: journalctl -u karuma-vision -n 50"
  echo "Red permitida: este equipo${ip:+ y el grabador $ip}"
  echo "Aplicado. Estado: karuma-vision status"
}

guardar_respaldo() {
  rm -rf "$respaldo" || return 1
  install -d -m 755 "$respaldo" || return 1
  if [[ -e $unidad ]]; then cp -p "$unidad" "$respaldo/unidad" || return 1; fi
  if [[ -e $red ]]; then cp -p "$red" "$respaldo/red.conf" || return 1; fi
}

poner_nueva() {  # poner_nueva <IP o vacío>
  if [[ -d $app ]]; then mv "$app" "$respaldo/app" || return 1; fi
  mv "$nueva" "$app" || return 1
  colocar "$app/karuma-vision.service" "$unidad" || return 1
  filtrar_red "$1" || return 1
  ln -sfn /opt/karuma-vision/karuma-vision "$orden" || return 1
  arrancar || return 1
}

# Devuelve código, unidad y filtro de red a como estaban, y lo comprueba.
restaurar() {
  if [[ -d $respaldo/app ]]; then
    rm -rf "$app" || return 1
    mv "$respaldo/app" "$app" || return 1
  fi
  colocar "$respaldo/unidad" "$unidad" || return 1
  if [[ -e $respaldo/red.conf ]]; then
    install -d -m 755 "$unidad.d" || return 1
    colocar "$respaldo/red.conf" "$red" || return 1
  else
    rm -f "$red" || return 1
  fi
  arrancar || return 1
}

quitar() {
  systemctl disable --now karuma-vision 2>/dev/null || true
  rm -rf "$unidad" "$unidad.d" "$app" "$nueva" "$respaldo" "$orden"
  systemctl daemon-reload || true
}

[[ $EUID -eq 0 || -n $raiz ]] || error "Hay que ejecutarlo con sudo."
[[ -z ${1:-} || $1 == --uninstall || -d $app ]] || error "Primero hay que instalar: sudo ./install.sh"

case "${1:-}" in
  --password)
    IFS= read -rsp "Contraseña del grabador (no se muestra): " clave || true; echo
    [[ -n $clave ]] || error "Contraseña vacía; no se cambia nada."
    # Se escribe aparte y se renombra: un corte de luz no la deja a medias.
    temporal=$etc/.rtsp_password.nuevo
    { (umask 077; printf '%s' "$clave" > "$temporal") && sync "$temporal"; } \
      || error "No se puede guardar la contraseña; no se cambia nada."
    # Parado, el servicio no puede volver a escribir el bloqueo que se borra.
    systemctl stop karuma-vision || error "No se puede parar el servicio; no se cambia nada."
    { mv -f "$temporal" "$etc/rtsp_password" && sync "$etc" && rm -f "$estado/bloqueo.json"; } \
      || grave "No se pudo guardar la contraseña. El servicio está parado."
    aplicar
    exit 0 ;;
  --aplicar)
    aplicar
    exit 0 ;;
  --probar-red)
    shift
    ips=("$@")
    if [[ ${#ips[@]} -eq 0 ]]; then  # el router e internet
      ips=("$(ip -4 route show default | awk '{print $3; exit}')" 1.1.1.1)
    fi
    [[ -n ${ips[0]} ]] || error "No hay router por defecto; hay que indicar una IP."
    reglas=()
    while IFS= read -r r; do reglas+=(-p "$r"); done \
      < <(systemctl show karuma-vision -p IPAddressAllow -p IPAddressDeny)
    [[ ${#reglas[@]} -eq 4 ]] || error "No se pueden leer las reglas del servicio."
    install -m 644 "$aqui/probar_red.py" "$app/probar_red.py"
    resultado=0
    for ip in "${ips[@]}"; do
      libre="$(systemd-run -q --pipe --wait /usr/bin/python3 "$app/probar_red.py" "$ip")"
      filtrada="$(systemd-run -q --pipe --wait "${reglas[@]}" /usr/bin/python3 "$app/probar_red.py" "$ip")"
      if [[ $libre != responde ]]; then
        echo "NO CONCLUYENTE  $ip no responde ni sin filtro; pruebe con otra"; resultado=1
      elif [[ $filtrada == "sin respuesta" ]]; then
        echo "BIEN            $ip bloqueada"
      else
        echo "MAL             el servicio podría llegar a $ip"; resultado=1
      fi
    done
    exit "$resultado" ;;
  --uninstall)
    quitar
    rm -rf "$estado"
    echo "Servicio quitado. La configuración sigue en $etc."
    exit 0 ;;
  "") ;;
  *) error "Opción desconocida: $1" ;;
esac

# --- Preparación: nada de esto toca la versión que está funcionando ---------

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

rm -rf "$nueva"
install -d -m 755 "$nueva/karuma_vision"
install -m 644 "$aqui"/../karuma_vision/*.py "$nueva/karuma_vision/"
install -m 644 "$aqui/karuma-vision.service" "$nueva/"
install -m 755 "$aqui/karuma-vision" "$nueva/"
vision "$nueva" check \
  || error "La versión nueva no acepta la configuración actual. No se ha cambiado nada."
ip="$(ip_grabador "$nueva")" \
  || error "No se obtiene la IP del grabador. No se ha cambiado nada."
guardar_respaldo || error "No se puede guardar la versión actual. No se ha cambiado nada."

# --- Cambio -----------------------------------------------------------------

if poner_nueva "$ip"; then
  echo "Red permitida: este equipo${ip:+ y el grabador $ip}"
  echo "Instalado. Estado: karuma-vision status"
  exit 0
fi

aviso "La instalación ha fallado."
journalctl -u karuma-vision -n 10 --no-pager -o cat >&2 || true
if [[ ! -e $respaldo/unidad ]]; then
  quitar
  error "No había versión anterior. Se ha retirado lo instalado."
fi
restaurar || grave "Tampoco funciona la versión anterior. Copia en $respaldo."
error "Se ha vuelto a la versión anterior y funciona."
