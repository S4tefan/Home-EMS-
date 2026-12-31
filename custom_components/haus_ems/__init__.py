"""EMS für Home Assistant: liest, rechnet, zeigt an und steuert die Geräte, die freigegeben sind."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from datetime import datetime, timedelta
import logging
from pathlib import Path
from typing import Any

from homeassistant.components import panel_custom
from homeassistant.components.frontend import async_remove_panel
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HassJob, HomeAssistant, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.event import async_track_time_change, async_track_time_interval
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.storage import Store
from homeassistant.helpers.typing import ConfigType
from homeassistant.util import dt as dt_util

from .const import DOMAIN, KEEP_DAYS, STEP_SECONDS, TITLE, VERSION
from .control import Switcher
from .engine import Engine
from .history import sources
from .settings import normalize
from .websocket import async_register_commands

_LOGGER = logging.getLogger(__name__)
_STATIC = f"/{DOMAIN}_static"
PANEL_URL = "ems-haus"
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


class Runtime:
    """Verbindet den Rechenkern mit Home Assistant."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.hass, self.entry = hass, entry
        self.stores = {k: Store(hass, 1, f"{DOMAIN}.{k}") for k in ("run", "days", "fine")}
        self.engine: Engine | None = None
        self.listeners: set[Callable[[dict[str, Any]], None]] = set()
        self._failed = False
        self._saved = 0.0
        self.switcher = Switcher(hass.states.get, self._async_call)
        self.ready = False  # erst schalten, wenn Home Assistant fertig gestartet ist
        self._closing = False
        self._lock = asyncio.Lock()
        self._fails = 0

    async def _async_call(self, domain: str, service: str, data: dict[str, Any]) -> None:
        """Die einzige Stelle, an der etwas in Home Assistant verstellt wird."""
        await self.hass.services.async_call(domain, service, data, blocking=True)

    async def async_apply(self) -> None:
        """Freigegebene Geräte auf die geplanten Werte bringen. Läuft nie doppelt."""
        engine = self.engine
        if engine is None or not self.ready or self._closing or not engine.steady or self._lock.locked():
            return
        async with self._lock:
            jobs = {} if self._fails >= 6 else engine.jobs
            await self.switcher.run(dt_util.utcnow().timestamp(), jobs, engine.off)
            engine.live, engine.trouble = set(self.switcher.owned), set(self.switcher.notes)

    def async_turn_off(self, device: str) -> None:
        """„Aus“ gedrückt: auch dann abschalten, wenn das Gerät gerade nicht vom EMS gesteuert wird."""
        d = next((x for x in self.engine.cfg["devices"] if x["id"] == device), None) if self.engine else None
        if d is not None and not self.engine.planner.issue(d, self.engine.cfg["devices"]):
            self.switcher.leaving[device] = self.engine.planner.values(d, "off")

    async def async_close(self) -> None:
        """Alles zurückgeben, was das EMS gerade steuert."""
        self._closing = True
        async with self._lock:
            await self.switcher.stop(dt_util.utcnow().timestamp())

    async def async_load(self) -> None:
        saved = {k: await s.async_load() for k, s in self.stores.items()}
        days = saved["days"] or {}
        self.engine = Engine(normalize(self.entry.options), self.hass.states.get,
                             {"run": saved["run"], "fine": saved["fine"], "days": days.get("days")})

    @callback
    def async_step(self, now: datetime | None = None) -> None:
        """Ein Rechenschritt; ein Fehler darf Home Assistant nie stören."""
        engine = self.engine
        assert engine is not None
        try:
            view = engine.step(dt_util.now())
        except Exception:
            if not self._failed:
                _LOGGER.exception("EMS: Rechenschritt fehlgeschlagen")
            self._failed = True
            self._fails += 1  # nach einer Minute ohne Ergebnis alles zurückgeben
            self.hass.async_create_task(self.async_apply())
            return
        self._fails = 0
        self._failed = False
        if engine.day_done:
            engine.day_done = False
            self.stores["days"].async_delay_save(engine.save_days, 5)
            self.stores["fine"].async_delay_save(lambda: engine.fine, 15)
            self.async_send({"kind": "day"})
        stamp = dt_util.utcnow().timestamp()
        if stamp - self._saved > 300:
            self._saved = stamp
            self.stores["run"].async_delay_save(engine.save_run, 1)
        for i, x in view["ctl"].items():
            x["msg"] = self.switcher.notes.get(i, "")
        view["log"] = self.switcher.log[-20:]
        self.async_send({"kind": "state", "state": view})
        self.hass.async_create_task(self.async_apply())

    @callback
    def async_send(self, event: dict[str, Any]) -> None:
        for send in list(self.listeners):
            send(event)

    async def async_fill(self, _: datetime | None = None) -> None:
        """Lücken in der Statistik aus dem Verlauf von Home Assistant füllen. Beim ersten Mal alles, danach die letzten Tage."""
        engine = self.engine
        assert engine is not None
        grid, ids = engine.cfg["sensors"]["grid"], sources(engine.cfg)
        if not grid or grid.startswith("input_number.") or "recorder" not in self.hass.config.components:
            return
        try:
            from homeassistant.components.recorder.statistics import statistics_during_period  # noqa: PLC0415
            from homeassistant.helpers.recorder import get_instance  # noqa: PLC0415

            async def read(days: int, period: str) -> dict[str, dict[datetime, float]]:
                raw = await get_instance(self.hass).async_add_executor_job(
                    statistics_during_period, self.hass, dt_util.start_of_local_day() - timedelta(days=days), None, set(ids), period, {"power": "W"}, {"mean"})
                return {e: {dt_util.as_local(dt_util.utc_from_timestamp(r["start"])): r["mean"] for r in rows if r.get("mean") is not None} for e, rows in raw.items()}

            base = sources({**engine.cfg, "devices": [], "loads": []})
            fine = await read(9, "5minute")
            coarse = await read(KEEP_DAYS, "hour") if engine.filled != base else {}
            count = engine.fill(fine, coarse, dt_util.now())
        except Exception:
            _LOGGER.warning("EMS: Der Verlauf von Home Assistant ist nicht lesbar, Lücken in der Statistik bleiben", exc_info=True)
            return
        engine.filled = base
        if count:
            await self.async_save()
            self.async_send({"kind": "day"})

    async def async_save(self) -> None:
        engine = self.engine
        assert engine is not None
        await self.stores["run"].async_save(engine.save_run())
        await self.stores["days"].async_save(engine.save_days())
        await self.stores["fine"].async_save(engine.fine)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Befehle und Dateien der Oberfläche einmal anmelden."""
    async_register_commands(hass)
    await hass.http.async_register_static_paths([StaticPathConfig(_STATIC, str(Path(__file__).parent / "www"), False)])
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    runtime = Runtime(hass, entry)
    await runtime.async_load()
    entry.runtime_data = runtime
    runtime.async_step()

    async def _started(_: HomeAssistant) -> None:
        """Erst jetzt sind alle Geräte da."""
        runtime.ready = True
        runtime.async_step()
        await runtime.async_fill()

    # Vor dem Beenden von Home Assistant, solange die anderen Integrationen noch erreichbar sind
    entry.async_on_unload(hass.async_add_shutdown_job(HassJob(runtime.async_close, "EMS: Geräte zurückgeben")))
    entry.async_on_unload(async_at_started(hass, _started))
    entry.async_on_unload(async_track_time_interval(hass, runtime.async_step, timedelta(seconds=STEP_SECONDS)))
    entry.async_on_unload(async_track_time_change(hass, runtime.async_fill, hour=0, minute=12, second=0))
    entry.async_on_unload(entry.add_update_listener(_async_updated))
    await panel_custom.async_register_panel(
        hass, frontend_url_path=PANEL_URL, webcomponent_name="haus-ems-app" + VERSION.replace(".", ""), sidebar_title=TITLE, sidebar_icon="mdi:home-lightning-bolt-outline",
        module_url=f"{_STATIC}/haus-ems-app.js?v={VERSION}", embed_iframe=False, require_admin=False)
    return True


async def _async_updated(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Neue Einstellungen sofort verwenden, ohne neu zu laden."""
    runtime: Runtime = entry.runtime_data
    assert runtime.engine is not None
    before = runtime.engine.cfg
    runtime.engine.cfg = normalize(entry.options)
    if (before["sensors"], before["signs"]) != (runtime.engine.cfg["sensors"], runtime.engine.cfg["signs"]):
        runtime.engine.reset_signs()
        runtime.async_step()
        await runtime.async_fill()
    runtime.async_step()


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    async_remove_panel(hass, PANEL_URL)
    await entry.runtime_data.async_close()
    await entry.runtime_data.async_save()
    return True


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Beim Löschen auch die gesammelten Daten entfernen."""
    for key in ("run", "days", "fine"):
        await Store(hass, 1, f"{DOMAIN}.{key}").async_remove()
