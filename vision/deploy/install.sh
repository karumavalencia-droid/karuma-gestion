#!/usr/bin/env bash
# Instala o actualiza KARUMA Vision en Ubuntu Server 24.04.
#   sudo ./install.sh                     instala o actualiza; si falla, vuelve atrás
#   sudo ./install.sh --password          guarda la contraseña del grabador y aplica
#   sudo ./install.sh --aplicar           aplica los cambios de config.toml
#   sudo ./install.sh --probar-red [IP…]  comprueba que el filtro de red funciona
#   sudo ./install.sh --uninstall         quita el servicio (conserva la configuración)
#
# config.toml es el borrador que se edita. El servicio usa config.aplicada.toml, que
# solo cambia aquí, junto con el filtro de red. Si algo falla vuelven atrás a la vez
# el código, la unidad, el filtro, la configuración aplicada y la contraseña; el
# borrador se deja como está.
#
# Códigos de salida: 0 hecho; 1 no se ha podido, pero lo que había sigue igual o se
# ha recuperado; 2 hay que intervenir: algo que funcionaba ya no funciona.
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
borrador=$etc/config.toml
aplicada=$etc/config.aplicada.toml
validada=$etc/.config.validada
clave_fija=$etc/rtsp_password
clave_nueva=$etc/.clave
estado=$raiz/var/lib/karuma-vision
bloqueo=$estado/bloqueo.json
sistema=$raiz/etc/systemd/system
unidad=$sistema/karuma-vision.service
red=$unidad.d/red.conf
orden=$raiz/usr/local/bin/karuma-vision

credenciales=$etc  # carpeta de la que se lee la contraseña al validar
ip=                # IP del grabador, o vacío en modo simulado
codigo=            # último resultado de consultar.py
con_imagen=        # cámaras con imagen en ese momento, una por línea
imagen_antes=      # las que tenían imagen antes de cambiar nada

aviso() { echo "$*" >&2; }
error() { aviso "$*"; exit 1; }
grave() { aviso "$*"; exit 2; }

# shellcheck disable=SC2317  # la llama el trap
limpiar() { rm -rf "$clave_nueva" "$validada" "$respaldo/rtsp_password" "$respaldo/bloqueo.json"; }
trap limpiar EXIT

vision() {  # vision <carpeta del código> <orden> <configuración>
  PYTHONPATH="$1" PYTHONDONTWRITEBYTECODE=1 CREDENTIALS_DIRECTORY="$credenciales" \
    /usr/bin/python3 -P -m karuma_vision "$2" --config "$3"
}

# Copia y renombra: el destino nunca queda a medias.
colocar() {  # colocar <origen> <destino> [permisos]
  local temporal
  temporal="$(dirname "$2")/.$(basename "$2").nuevo"
  install -m "${3:-644}" "$1" "$temporal" || return 1
  sync "$temporal" || return 1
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

medir() {  # deja en «codigo»: 0 todo bien, 3 sano con cámaras sin imagen, otro = mal
  local config=$aplicada
  # Hasta la versión 52dd2c9 el servicio leía directamente el borrador.
  [[ -e $config ]] || config=$borrador
  codigo=0
  con_imagen="$(/usr/bin/python3 -I "$aqui/consultar.py" "$config" 2>/dev/null)" || codigo=$?
}

# Cámaras que tenían imagen antes y ahora no. Se comparan una a una: el código es
# el mismo con dos de tres que con ninguna, y también podrían ser otras dos.
perdidas() {
  local c
  for c in $imagen_antes; do
    grep -qxF -- "$c" <<< "$con_imagen" || printf '%s ' "$c"
  done
}

arrancar() {
  local pid intento
  # Se para antes de recargar: con el filtro nuevo ya puesto, la despedida no
  # llegaría al grabador, que mantendría abiertas las conexiones viejas.
  if systemctl is-active --quiet karuma-vision; then
    systemctl stop karuma-vision || return 1
  fi
  systemctl daemon-reload || return 1
  systemctl enable --quiet karuma-vision || return 1
  systemctl restart karuma-vision || return 1
  pid="$(systemctl show karuma-vision -p MainPID --value)" || return 1
  [[ $pid =~ ^[1-9][0-9]*$ ]] || return 1
  for intento in {1..18}; do
    sleep 5
    medir
    [[ $codigo -eq 0 ]] && break
    # Las cámaras entran de una en una y tardan. Se espera el doble si falta
    # alguna que antes tenía imagen; las demás puede que nunca la tengan.
    [[ $codigo -eq 3 && $intento -ge 9 && -z "$(perdidas)" ]] && break
  done
  [[ $codigo -eq 0 || $codigo -eq 3 ]] || return 1
  systemctl is-active --quiet karuma-vision || return 1
  # El mismo proceso de principio a fin: no se está reiniciando en bucle.
  [[ "$(systemctl show karuma-vision -p MainPID --value)" == "$pid" ]] || return 1
}

# Valida el borrador y obtiene la IP. No toca nada de lo que está funcionando.
preparar() {  # preparar <carpeta del código>
  install -m 644 "$borrador" "$validada" || return 1
  vision "$1" check "$validada" || return 1
  ip="$(vision "$1" red "$validada")" || return 1
  [[ -z $ip || $ip =~ ^[0-9]+(\.[0-9]+){3}$ ]] || return 1
}

guardar_respaldo() {
  local f
  medir
  imagen_antes=$con_imagen
  rm -rf "$respaldo" || return 1
  install -d -m 700 "$respaldo" || return 1
  for f in "$unidad" "$red" "$aplicada" "$clave_fija" "$bloqueo"; do
    if [[ -e $f ]]; then cp -p "$f" "$respaldo/" || return 1; fi
  done
}

activar() {
  colocar "$validada" "$aplicada" || return 1
  filtrar_red "$ip" || return 1
  arrancar || return 1
}

poner_nueva() {
  if [[ -d $app ]]; then mv "$app" "$respaldo/app" || return 1; fi
  mv "$nueva" "$app" || return 1
  colocar "$app/karuma-vision.service" "$unidad" || return 1
  ln -sfn /opt/karuma-vision/karuma-vision "$orden" || return 1
  activar || return 1
}

poner_clave() {
  # Parado, el servicio no puede volver a escribir el bloqueo que se borra.
  systemctl stop karuma-vision || return 1
  colocar "$clave_nueva/rtsp_password" "$clave_fija" 600 || return 1
  rm -f "$bloqueo" || return 1
  activar || return 1
}

# Deja todo como estaba y lo comprueba.
restaurar() {
  if [[ -d $respaldo/app ]]; then
    rm -rf "$app" || return 1
    mv "$respaldo/app" "$app" || return 1
  fi
  colocar "$respaldo/$(basename "$unidad")" "$unidad" || return 1
  if [[ -e $respaldo/$(basename "$aplicada") ]]; then
    colocar "$respaldo/$(basename "$aplicada")" "$aplicada" || return 1
  else
    rm -f "$aplicada" || return 1  # la versión anterior no la usaba
  fi
  colocar "$respaldo/$(basename "$clave_fija")" "$clave_fija" 600 || return 1
  if [[ -e $respaldo/red.conf ]]; then
    install -d -m 755 "$unidad.d" || return 1
    colocar "$respaldo/red.conf" "$red" || return 1
  else
    rm -f "$red" || return 1
  fi
  # Un bloqueo más reciente que el guardado se respeta.
  if [[ -e $respaldo/bloqueo.json && ! -e $bloqueo ]]; then
    cp -p "$respaldo/bloqueo.json" "$bloqueo" || return 1
  fi
  arrancar || return 1
}

parar() {
  local situacion
  [[ -e $unidad ]] || return 0
  systemctl stop karuma-vision || return 1
  # No basta con que la orden termine bien: se mira si queda algo en marcha.
  situacion="$(systemctl show karuma-vision -p ActiveState --value)" || return 1
  [[ $situacion == inactive || $situacion == failed ]] || return 1
  [[ "$(systemctl show karuma-vision -p MainPID --value)" == 0 ]] || return 1
}

quitar() {  # con el servicio ya parado
  if [[ -e $unidad ]]; then systemctl disable --quiet karuma-vision || return 1; fi
  rm -rf "$unidad" "$unidad.d" "$app" "$nueva" "$respaldo" "$orden" "$aplicada" || return 1
  systemctl daemon-reload || return 1
}

exito() {
  echo "Red permitida: este equipo${ip:+ y el grabador $ip}"
  if [[ $codigo -eq 0 ]]; then
    echo "$1 Todas las cámaras tienen imagen."
  else
    echo "$1 ATENCIÓN: hay cámaras sin imagen. Mirar: karuma-vision status"
  fi
  exit 0
}

fallo() {
  aviso "$1"
  journalctl -u karuma-vision -n 10 --no-pager -o cat >&2 || true
  if [[ ! -e $respaldo/$(basename "$unidad") ]]; then
    { parar && quitar; } || grave "No había versión anterior y no se ha podido retirar lo instalado."
    error "No había versión anterior. Se ha retirado lo instalado."
  fi
  if ! restaurar; then
    trap - EXIT  # se conservan las copias
    grave "Tampoco funciona lo anterior. El servicio puede estar parado. Copia en $respaldo."
  fi
  local faltan
  faltan="$(perdidas)"
  if [[ -n $faltan ]]; then
    grave "Se ha vuelto a lo anterior, pero hay cámaras que tenían imagen y ya no: $faltan"
  elif [[ $codigo -eq 0 ]]; then
    error "Se ha vuelto a lo anterior. Todas las cámaras tienen imagen."
  fi
  error "Se ha vuelto a lo anterior. El servicio funciona, pero hay cámaras sin imagen, como antes."
}

[[ $EUID -eq 0 || -n $raiz ]] || error "Hay que ejecutarlo con sudo."
[[ -z ${1:-} || $1 == --uninstall || -d $app ]] || error "Primero hay que instalar: sudo ./install.sh"

case "${1:-}" in
  --password)
    IFS= read -rsp "Contraseña del grabador (no se muestra): " clave || true; echo
    [[ -n $clave ]] || error "Contraseña vacía. No se ha cambiado nada."
    rm -rf "$clave_nueva"
    install -d -m 700 "$clave_nueva"
    (umask 077; printf '%s' "$clave" > "$clave_nueva/rtsp_password")
    # Se valida con la contraseña nueva antes de parar el servicio.
    credenciales=$clave_nueva
    preparar "$app" || error "Hay que corregir $borrador. No se ha cambiado nada."
    credenciales=$etc
    guardar_respaldo || error "No se puede guardar lo actual. No se ha cambiado nada."
    poner_clave || fallo "No se ha podido aplicar la contraseña."
    exito "Contraseña aplicada." ;;
  --aplicar)
    preparar "$app" || error "Hay que corregir $borrador. No se ha cambiado nada."
    guardar_respaldo || error "No se puede guardar lo actual. No se ha cambiado nada."
    activar || fallo "No se ha podido aplicar la configuración."
    exito "Aplicado." ;;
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
    parar || error "No se ha podido parar el servicio y puede seguir en marcha. No se ha quitado nada."
    { quitar && rm -rf "$estado"; } \
      || grave "El servicio está parado, pero no se ha podido quitar todo. Volver a ejecutar --uninstall."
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
[[ -e $borrador ]] || install -m 644 "$aqui/config.simulada.toml" "$borrador"
[[ -e $clave_fija ]] || install -m 600 /dev/null "$clave_fija"
install -m 644 "$aqui/config.rtsp.example.toml" "$etc/config.rtsp.example.toml"

rm -rf "$nueva"
install -d -m 755 "$nueva/karuma_vision"
install -m 644 "$aqui"/../karuma_vision/*.py "$nueva/karuma_vision/"
install -m 644 "$aqui/karuma-vision.service" "$nueva/"
install -m 755 "$aqui/karuma-vision" "$nueva/"
preparar "$nueva" \
  || error "La versión nueva no acepta $borrador. No se ha cambiado nada."
guardar_respaldo || error "No se puede guardar lo actual. No se ha cambiado nada."

# --- Cambio -----------------------------------------------------------------

poner_nueva || fallo "La instalación ha fallado."
exito "Instalado."
