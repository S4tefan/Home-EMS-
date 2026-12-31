"""Schalten: Geräte ein und aus, Wallbox freigeben und sperren. Sonst nichts.

`Planner` rechnet nur. `Switcher` ist die einzige Stelle der Integration, die in Home Assistant etwas verstellt.
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
import logging
from typing import Any

_LOGGER = logging.getLogger(__name__)
_SWITCH, _SELECT = ("switch", "input_boolean"), ("select", "input_select")
DOMAINS = (*_SWITCH, *_SELECT)
_GONE = ("unavailable", "unknown")
Cmd = dict[str, str]


def _domain(entity: str) -> str:
    return entity.partition(".")[0]


def charger(state: Any) -> dict[str, str] | None:
    """Auswahlliste einer Wallbox: Texte für sperren, freigeben und sofort laden. None, wenn sie nicht passt.

    go-e: Off sperrt, bei Neutral regelt die Wallbox selbst nach Überschuss, On lädt sofort.
    """
    options = {str(o).strip().lower(): str(o) for o in (state.attributes.get("options") or [])} if state is not None else {}
    if "off" not in options or "on" not in options:
        return None
    return {"off": options["off"], "auto": options.get("neutral", options["on"]), "on": options["on"]}


class Planner:
    """Übersetzt den Plan in Ein und Aus."""

    def __init__(self, get: Callable[[str], Any]) -> None:
        self.get = get
        self.run: dict[str, dict[str, Any]] = {}

    @staticmethod
    def entities(d: dict) -> list[str]:
        if d["type"] == "switch":
            return list(d.get("ents") or [])
        return [d["entity"]] if d["type"] == "wallbox" and d.get("entity") else []

    def issue(self, d: dict, others: list[dict]) -> str:
        """Warum ein Gerät nicht geschaltet werden kann. Leer, wenn alles passt."""
        if d["type"] not in ("switch", "wallbox"):
            return ""
        ents = self.entities(d)
        if not ents:
            return "Es fehlt noch der Schalter"
        for e in ents:
            if self.get(e) is None:
                return f"{e} gibt es nicht"
            if _domain(e) not in DOMAINS or (d["type"] == "switch" and _domain(e) not in _SWITCH):
                return f"{e} ist kein Schalter"
            if _domain(e) in _SELECT and self.get(e).state != "unavailable" and charger(self.get(e)) is None:
                return f"{e} kennt kein Ein und Aus"
        if twice := next((e for o in others if o["id"] != d["id"] for e in self.entities(o) if e in ents), None):
            return f"{twice} ist bei zwei Geräten eingetragen"
        return "" if d["type"] == "wallbox" or d.get("max") else "Die Leistung fehlt"

    def values(self, d: dict, want: str) -> Cmd:
        """`want`: off, auto (freigeben) oder on."""
        out = {}
        for e in self.entities(d):
            if _domain(e) in _SELECT:
                if texts := charger(self.get(e)):
                    out[e] = texts[want]
            else:
                out[e] = "off" if want == "off" else "on"
        return out

    def safe(self, d: dict) -> Cmd:
        """So bleibt ein Gerät zurück, wenn das EMS nicht mehr steuert: Geräte aus, die Wallbox regelt selbst."""
        return self.values(d, "auto" if d["type"] == "wallbox" else "off")

    def target(self, d: dict, o: dict, now: float, full: bool) -> Cmd:
        """Werte für ein Gerät. `now` in Minuten; `full`: Auto voll, die Wallbox bleibt trotzdem freigegeben."""
        p = o["power"]
        r = self.run.setdefault(d["id"], {"p": 0, "since": None, "chg": -1e9})
        if p != r["p"]:
            r["chg"] = now
        ok = p and o["src"] != "hold"  # im Nachlauf fehlt der Überschuss, da sagt fehlende Leistung nichts
        r["since"] = None if not ok else r["since"] if r["since"] is not None else now
        r["p"] = p
        if d["type"] == "wallbox":
            return self.values(d, "on" if p and d["mode"] == "on" else "auto" if p or full else "off")
        return self.values(d, "on" if p else "off")


class Switcher:
    """Setzt Werte in Home Assistant und prüft, ob sie ankommen."""

    def __init__(self, get: Callable[[str], Any], call: Callable[[str, str, dict], Awaitable[None]]) -> None:
        self.get, self.call = get, call
        self.owned: dict[str, Cmd] = {}  # gesteuerte Geräte und ihr Ruhezustand
        self.leaving: dict[str, Cmd] = {}  # Geräte, die gerade zurückgegeben werden
        self.sent: dict[str, dict[str, Any]] = {}
        self.notes: dict[str, str] = {}
        self.log: list[list[Any]] = []

    def _same(self, entity: str, value: str) -> bool | None:
        """None: der Zustand ist nicht bekannt."""
        s = self.get(entity)
        if s is None or s.state in _GONE:
            return None
        return s.state == value

    async def _write(self, entity: str, value: str, now: float) -> str:
        kind = _domain(entity)
        if kind not in DOMAINS:
            return f"{entity} lässt sich nicht schalten"
        data: dict[str, Any] = {"entity_id": entity}
        if kind in _SWITCH:
            service = "turn_on" if value == "on" else "turn_off"
        else:
            service, data["option"] = "select_option", value
        self.log = [*self.log[-39:], [now, entity, value]]
        try:
            async with asyncio.timeout(10):
                await self.call(kind, service, data)
        except Exception as err:  # ein Gerät darf die anderen nie aufhalten
            _LOGGER.warning("EMS: %s ließ sich nicht auf %s stellen: %s", entity, value, err or type(err).__name__)
            return f"{entity} meldet einen Fehler"
        return ""

    async def _set(self, entity: str, value: str, now: float) -> str:
        """Eine Entität auf einen Wert bringen. Liefert einen Hinweis, wenn es nicht klappt."""
        k = self.sent.get(entity)
        s = self.get(entity)
        if s is None or s.state == "unavailable":
            return f"{entity} ist nicht erreichbar"
        same = self._same(entity, value)
        if k is None or k["v"] != value:
            if same:
                self.sent[entity] = {"v": value, "at": now, "tries": 0, "ok": True, "moved": k["moved"] if k else [], "err": ""}
                return ""
            k = self.sent[entity] = {"v": value, "at": now, "tries": 1, "ok": False, "moved": k["moved"] if k else [], "err": ""}
            k["err"] = await self._write(entity, value, now)
            return k["err"]
        if same:
            k.update(ok=True, tries=0, err="")
            busy = len([t for t in k["moved"] if now - t < 3600]) >= 3
            return f"{entity} wird auch von etwas anderem verstellt" if busy else ""
        if same is None and k["tries"]:
            return k["err"]  # meldet keinen Zustand: einmal setzen genügt
        if k["ok"]:  # war richtig und wurde von außen geändert
            k["moved"], k["ok"] = [*(t for t in k["moved"] if now - t < 3600), now], False
        busy = len(k["moved"]) >= 3
        if now - k["at"] >= (600 if busy or k["tries"] >= 3 else 60) or (k["tries"] == 0 and not busy):
            k["at"], k["tries"] = now, k["tries"] + 1
            k["err"] = await self._write(entity, value, now)
        if busy:
            return f"{entity} wird auch von etwas anderem verstellt"
        return k["err"] or (f"{entity} übernimmt den Wert {value} nicht" if k["tries"] >= 3 else "")

    async def run(self, now: float, jobs: dict[str, tuple[Cmd, Cmd]], off: dict[str, Cmd] | None = None) -> None:
        """`jobs`: je gesteuertem Gerät die Werte und der Ruhezustand. `off`: Geräte, die auf „Aus“ stehen. `now` in Sekunden."""
        for i in [i for i in self.owned if i not in jobs]:
            safe = self.owned.pop(i)
            self.leaving[i] = (off or {}).get(i) or safe
        used = {e for cmd, _ in jobs.values() for e in cmd}
        for i, cmd in list(self.leaving.items()):
            if i in jobs:
                del self.leaving[i]
                continue
            for e, v in cmd.items():
                if e not in used:
                    await self._set(e, v, now)
            if all(e in used or self._same(e, v) is not False or self.sent.get(e, {}).get("tries", 0) >= 3 for e, v in cmd.items()):
                del self.leaving[i]
        for i, (_, safe) in jobs.items():
            self.owned[i] = safe
        # Zuerst alles abschalten, dann einschalten
        notes: dict[str, str] = {}
        steps = [(i, e, v) for i, (cmd, _) in jobs.items() for e, v in cmd.items()]
        for i, e, v in sorted(steps, key=lambda x: x[2].lower() != "off"):
            if text := await self._set(e, v, now):
                notes.setdefault(i, text)
        self.notes = notes

    async def stop(self, now: float) -> None:
        """Alles in den Ruhezustand, etwa beim Beenden von Home Assistant."""
        cmds = {e: v for cmd in (*self.leaving.values(), *self.owned.values()) for e, v in cmd.items()}
        self.owned, self.leaving = {}, {}
        todo = [(e, v) for e, v in cmds.items() if not self._same(e, v) and (s := self.get(e)) is not None and s.state != "unavailable"]
        for e, w in todo:
            await self._write(e, w, now)
        self.sent = {}
