"""MQTT consumer: predictivex/machines/{machine_id}/sensors/{sensor_type}  ->  IngestionService.

paho-mqtt runs its own network thread; messages are validated here and handed to the
ingestion queue, so a slow database never blocks the broker connection.
"""
from __future__ import annotations

import json
import logging
import threading
from datetime import datetime, timezone
from typing import Callable

import paho.mqtt.client as mqtt
from pydantic import ValidationError

from ..config import Settings, get_settings
from ..schemas.reading import ReadingIn
from ..services.ingestion import IngestionService

logger = logging.getLogger(__name__)


class MQTTConsumer:
    def __init__(self, ingestion: IngestionService, settings: Settings | None = None,
                 publish_event: Callable[[dict], None] | None = None):
        self.s = settings or get_settings()
        self.ingestion = ingestion
        self.publish_event = publish_event or (lambda _m: None)
        self.prefix = self.s.mqtt_topic_prefix.strip("/")
        self.connected = False
        self.stats = {"messages": 0, "invalid": 0}
        self.simulator_status: dict = {}
        self._lock = threading.Lock()
        self.client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="predictivex-backend", clean_session=True)
        if self.s.mqtt_username:
            self.client.username_pw_set(self.s.mqtt_username, self.s.mqtt_password or None)
        self.client.reconnect_delay_set(min_delay=1, max_delay=30)
        self.client.on_connect = self._on_connect
        self.client.on_disconnect = self._on_disconnect
        self.client.on_message = self._on_message

    # topics ----------------------------------------------------------------
    @property
    def sensor_topic_filter(self) -> str:
        return f"{self.prefix}/machines/+/sensors/+"

    @property
    def control_topic(self) -> str:
        return f"{self.prefix}/simulator/control"

    @property
    def status_topic(self) -> str:
        return f"{self.prefix}/simulator/status"

    # lifecycle ---------------------------------------------------------------
    def start(self) -> None:
        logger.info("MQTT: connecting to %s:%s", self.s.mqtt_host, self.s.mqtt_port)
        try:
            self.client.connect_async(self.s.mqtt_host, self.s.mqtt_port, keepalive=30)
            self.client.loop_start()
        except Exception:  # noqa: BLE001
            logger.exception("MQTT start failed (will keep API running without MQTT)")

    def stop(self) -> None:
        try:
            self.client.loop_stop()
            self.client.disconnect()
        except Exception:  # noqa: BLE001
            pass

    def publish_control(self, payload: dict) -> bool:
        info = self.client.publish(self.control_topic, json.dumps(payload), qos=1)
        return info.rc == mqtt.MQTT_ERR_SUCCESS

    # callbacks ---------------------------------------------------------------
    def _on_connect(self, client, userdata, flags, reason_code, properties=None):
        if reason_code == 0 or getattr(reason_code, "is_failure", False) is False:
            self.connected = True
            client.subscribe([(self.sensor_topic_filter, 1), (self.status_topic, 0)])
            logger.info("MQTT connected; subscribed to %s", self.sensor_topic_filter)
        else:
            logger.error("MQTT connection refused: %s", reason_code)

    def _on_disconnect(self, client, userdata, flags, reason_code, properties=None):
        self.connected = False
        logger.warning("MQTT disconnected (%s)", reason_code)

    def _on_message(self, client, userdata, msg: mqtt.MQTTMessage):
        self.stats["messages"] += 1
        if msg.topic == self.status_topic:
            self._on_status(msg)
            return
        parts = msg.topic.split("/")
        try:
            data = json.loads(msg.payload)
            if not isinstance(data, dict):
                raise ValueError("payload must be a JSON object")
            # topic is authoritative for identity; payload fields must agree when present
            t_machine, t_sensor = int(parts[-3]), parts[-1]
            if data.setdefault("machine_id", t_machine) != t_machine or data.setdefault("sensor_type", t_sensor) != t_sensor:
                raise ValueError("payload does not match topic")
            data.setdefault("timestamp", datetime.now(timezone.utc).isoformat())
            reading = ReadingIn.model_validate(data)
        except (ValueError, ValidationError, IndexError, json.JSONDecodeError) as exc:
            self.stats["invalid"] += 1
            logger.warning("Rejected MQTT message on %s: %s", msg.topic, str(exc)[:200])
            return
        self.ingestion.submit(reading)

    def _on_status(self, msg: mqtt.MQTTMessage) -> None:
        try:
            data = json.loads(msg.payload)
            with self._lock:
                self.simulator_status = data
            self.publish_event({"type": "simulator", "status": data})
        except (ValueError, TypeError):
            pass
