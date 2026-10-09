#!/bin/sh
# If MQTT_USERNAME/MQTT_PASSWORD are set the broker requires them; otherwise it is open (demo / trusted network only).
set -e
CONF=/mosquitto/config/mosquitto.conf
if [ -n "$MQTT_USERNAME" ] && [ -n "$MQTT_PASSWORD" ]; then
  touch /mosquitto/config/passwd
  mosquitto_passwd -b -c /mosquitto/config/passwd "$MQTT_USERNAME" "$MQTT_PASSWORD"
  printf 'allow_anonymous false\npassword_file /mosquitto/config/passwd\n' >> "$CONF"
  echo "[mosquitto] authentication enabled for user $MQTT_USERNAME"
else
  printf 'allow_anonymous true\n' >> "$CONF"
  echo "[mosquitto] WARNING: anonymous access enabled - set MQTT_USERNAME/MQTT_PASSWORD for anything but a local demo"
fi
exec "$@"
