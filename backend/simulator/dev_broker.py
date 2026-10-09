"""Tiny in-process MQTT broker for local development WITHOUT Docker/Mosquitto.

    python -m simulator.dev_broker            # listens on 127.0.0.1:1883, anonymous

Production and docker-compose use Eclipse Mosquitto (see docker/mosquitto). This is only a
convenience so the full pipeline can be run on a laptop with nothing but Python installed.
"""
from __future__ import annotations

import asyncio
import logging
import os

from amqtt.broker import Broker


def config(host: str, port: int) -> dict:
    return {
        "listeners": {"default": {"type": "tcp", "bind": f"{host}:{port}"}},
        "sys_interval": 0,
        "auth": {"allow-anonymous": True},
        "topic-check": {"enabled": False},
    }


async def main() -> None:
    host = os.environ.get("DEV_BROKER_HOST", "127.0.0.1")
    port = int(os.environ.get("DEV_BROKER_PORT", "1883"))
    broker = Broker(config(host, port))
    await broker.start()
    logging.getLogger("dev_broker").info("Dev MQTT broker listening on %s:%s", host, port)
    try:
        await asyncio.Event().wait()
    finally:
        await broker.shutdown()


if __name__ == "__main__":
    logging.basicConfig(level=logging.WARNING)
    logging.getLogger("dev_broker").setLevel(logging.INFO)
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
