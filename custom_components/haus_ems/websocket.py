"""Verbindung zur Oberfläche. Geändert werden nur Einstellungen des EMS selbst, geschaltet wird in control.py."""

from __future__ import annotations

import re
from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback

from .const import DOMAIN, VERSION
from .settings import apply, move, normalize


def _entry(hass: HomeAssistant) -> Any:
    return next((e for e in hass.config_entries.async_loaded_entries(DOMAIN)), None)


@callback
def async_register_commands(hass: HomeAssistant) -> None:
    for command in (ws_subscribe, ws_days, ws_fine, ws_set):
        websocket_api.async_register_command(hass, command)


@websocket_api.websocket_command({vol.Required("type"): "haus_ems/subscribe"})
@callback
def ws_subscribe(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    """Laufender Zustand, alle paar Sekunden."""
    if (entry := _entry(hass)) is None:
        connection.send_error(msg["id"], "not_loaded", "EMS ist nicht eingerichtet")
        return
    runtime = entry.runtime_data

    @callback
    def send(event: dict[str, Any]) -> None:
        connection.send_message(websocket_api.event_message(msg["id"], event))

    runtime.listeners.add(send)
    connection.subscriptions[msg["id"]] = lambda: runtime.listeners.discard(send)
    connection.send_result(msg["id"])
    if runtime.engine.view:
        send({"kind": "state", "state": runtime.engine.view})


@websocket_api.websocket_command({vol.Required("type"): "haus_ems/days"})
@callback
def ws_days(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    """Abgeschlossene Tage und der bisherige Verlauf von heute."""
    if (entry := _entry(hass)) is None:
        connection.send_error(msg["id"], "not_loaded", "EMS ist nicht eingerichtet")
        return
    e = entry.runtime_data.engine
    connection.send_result(msg["id"], {"days": e.days, "today": e.today and e.today["date"], "s": e.s, "admin": connection.user.is_admin, "version": VERSION})


@websocket_api.websocket_command({vol.Required("type"): "haus_ems/fine", vol.Required("date"): str})
@callback
def ws_fine(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    """Genauer Verlauf eines vergangenen Tages, None wenn er nicht mehr gespeichert ist."""
    entry = _entry(hass)
    connection.send_result(msg["id"], entry.runtime_data.engine.fine.get(msg["date"]) if entry else None)


@websocket_api.websocket_command({
    vol.Required("type"): "haus_ems/set", vol.Optional("path"): str, vol.Optional("value"): object,
    vol.Optional("move"): str, vol.Optional("step"): vol.In((-20, *range(-19, 21))),
})
@websocket_api.require_admin
@callback
def ws_set(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    """Eine EMS-Einstellung ändern."""
    if (entry := _entry(hass)) is None:
        connection.send_error(msg["id"], "not_loaded", "EMS ist nicht eingerichtet")
        return
    cfg = normalize(entry.options)
    try:
        cfg = move(cfg, msg["move"], msg.get("step", 0)) if "move" in msg else apply(cfg, msg.get("path", ""), msg.get("value"))
    except (ValueError, TypeError, KeyError) as err:
        connection.send_error(msg["id"], "invalid", str(err))
        return
    hass.config_entries.async_update_entry(entry, options=cfg)
    if msg.get("value") == "off" and re.fullmatch(r"devices\.d\d+\.mode", msg.get("path", "")):
        entry.runtime_data.async_turn_off(msg["path"].split(".")[1])
    connection.send_result(msg["id"])
