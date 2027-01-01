"""Einstellungen: Vorgaben, Ergänzen fehlender Werte und geprüfte Änderungen aus der Oberfläche."""

from __future__ import annotations

from copy import deepcopy
import math
import re
from typing import Any

DEFAULTS: dict[str, Any] = {
    "delayOn": 5, "delayOff": 10,
    "slack": 300,  # so viel Watt darf ein Gerät dem ladenden Akku wegnehmen, wenn ihm nur mehr das fehlt
    "sensors": {"grid": "", "pv": [], "bat": "", "batIn": "", "batOut": "", "soc": "", "house": "", "loss": "", "forecast": "", "stat": "calc",
                "day": {"pv": "", "use": "", "imp": "", "feed": "", "chg": "", "dis": "", "loss": ""}},
    "signs": {"grid": 1, "bat": 1}, "akku": 0,  # Akkugröße in kWh, nur zusammen mit der Vorhersage
    "price": {"buy": 25, "feed": 7, "buySensor": "", "feedSensor": ""},  # ct/kWh, nur für die Kosten in der Statistik
    "bills": [], "loads": [], "devices": [],
}
_COMMON = {"id": "", "type": "", "meter": "", "energy": ""}
_DEVICE: dict[str, dict[str, Any]] = {
    "battery": {"name": "Hausakku"},
    "wallbox": {"name": "Wallbox", "mode": "off", "entity": "", "carEntity": ""},
    "switch": {"name": "Gerät", "mode": "off", "ents": [], "max": 0, "hours": 24},
    "load": {"name": "Gerät"},
}


def _only(value: Any, default: Any) -> Any:
    """Nur bekannte Felder, fehlende ergänzt."""
    if isinstance(default, dict):
        value = value if isinstance(value, dict) else {}
        return {k: _only(value[k], v) if k in value else deepcopy(v) for k, v in default.items()}
    return deepcopy(value)


def _old_price(t: dict) -> dict[str, Any]:
    """Preise aus Version 3 übernehmen, feste Gebühren eingerechnet."""
    def total(p: float, fees: list[dict], sign: int) -> float:
        for x in fees:
            p = p + (p if sign > 0 else -abs(p)) * x["v"] / 100 if x["u"] == "%" else p + sign * x["v"]
        return round(p, 2)

    kind, feed = t.get("kind", "fix"), t.get("feedKind", "fix")
    return {"buy": total(t.get("base", 25) if kind == "win" else t.get("fix", 25), t.get("fees") or [], 1),
            "feed": 0 if feed == "none" else total(t.get("feedBase", 7) if feed == "win" else t.get("feed", 7), t.get("feedFees") or [], -1),
            "buySensor": t.get("sensor", "") if kind == "hour" else "", "feedSensor": t.get("feedSensor", "") if feed == "hour" else ""}


def normalize(raw: Any) -> dict[str, Any]:
    """Kopie der gespeicherten Einstellungen: fehlende Werte ergänzt, Unbekanntes weggelassen."""
    raw = dict(raw or {})
    if "tarif" in raw and "price" not in raw:
        raw["price"] = _old_price(raw["tarif"])
    cfg = _only(raw, DEFAULTS)
    cfg["devices"] = [_only(d, {**_COMMON, **_DEVICE[d["type"]]}) for d in cfg["devices"] if d["type"] in ("switch", "wallbox", "battery")]
    cfg["loads"] = [_only(d, {**_COMMON, **_DEVICE["load"]}) for d in cfg["loads"]]
    # Der Akku ist da, sobald seine Leistung bekannt ist. Er wird nur angezeigt und steht am Ende.
    akku = [d for d in cfg["devices"] if d["type"] == "battery"][:1]
    cfg["devices"] = [d for d in cfg["devices"] if d["type"] != "battery"]
    if has_battery(cfg["sensors"]):
        cfg["devices"] += akku or [{**_COMMON, "id": "akku", "type": "battery", **_DEVICE["battery"]}]
    return cfg


def has_battery(sensors: dict) -> bool:
    """Akkuleistung bekannt: ein Sensor mit Vorzeichen oder je einer für Laden und Entladen."""
    return bool(sensors["bat"] or (sensors["batIn"] and sensors["batOut"]))


def new_device(cfg: dict, kind: str) -> dict[str, Any]:
    """Legt ein Gerät mit neuer Kennung an (noch nicht gespeichert). Es steht auf „Aus“."""
    items, prefix = (cfg["loads"], "v") if kind == "load" else (cfg["devices"], "d")
    used = [int(x["id"][1:]) for x in items if x["id"][1:].isdigit()]
    dev = {**_COMMON, **deepcopy(_DEVICE[kind]), "id": f"{prefix}{max(used, default=0) + 1}", "type": kind}
    items.insert(next((i for i, x in enumerate(items) if x["type"] == "battery"), len(items)), dev)
    return dev


# --- Änderungen aus der Oberfläche -------------------------------------------------

_NUM = {r"delay(On|Off)": (0, 30), "slack": (0, 2000), r"devices\.d\d+\.hours": (1, 24), r"price\.(buy|feed)": (0, 200)}
_MODE = r"devices\.d\d+\.mode"
_DATE = r"\d{4}-\d\d-\d\d"


def _num(v: Any, lo: float, hi: float) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and lo <= v <= hi


def _text(v: Any, pattern: str) -> bool:
    return isinstance(v, str) and re.fullmatch(pattern, v) is not None


def _bills_ok(value: list) -> bool:
    return len(value) <= 500 and all(
        isinstance(b, dict) and _text(b.get("id"), r"\w{1,40}") and b.get("kind") in ("buy", "sell") and _text(b.get("from"), _DATE) and _text(b.get("to"), _DATE) and b["from"] <= b["to"]
        and _num(b.get("eur"), -1e6, 1e6) and ("kwh" not in b or b["kwh"] is None or _num(b["kwh"], 0, 1e7)) and _text(b.get("note", ""), r"(?s).{0,200}") for b in value)


def allowed(path: str, value: Any) -> bool:
    """Nur bekannte Felder mit passenden Werten."""
    if isinstance(value, list):
        return path == "bills" and _bills_ok(value)
    if isinstance(value, str):
        return re.fullmatch(_MODE, path) is not None and value in ("auto", "on", "off")
    return any(re.fullmatch(p, path) and _num(value, *lim) for p, lim in _NUM.items())


def apply(cfg: dict, path: str, value: Any) -> dict[str, Any]:
    """Setzt einen Wert und liefert neue Einstellungen; ValueError, wenn er nicht passt."""
    if not allowed(path, value):
        raise ValueError(f"Nicht erlaubt: {path}")
    new = deepcopy(cfg)
    *way, key = path.split(".")
    node: Any = new
    if way and way[0] == "devices":
        node = next((d for d in new["devices"] if d["id"] == way[1]), {})
    elif way:
        node = new[way[0]]
    if key not in node:
        raise ValueError(f"Unbekannt: {path}")
    node[key] = value
    return new


def move(cfg: dict, dev_id: str, step: int) -> dict[str, Any]:
    """Verschiebt ein Gerät in der Reihenfolge."""
    new = deepcopy(cfg)
    devs = new["devices"]
    i = next((n for n, d in enumerate(devs) if d["id"] == dev_id), None)
    if i is None or not 0 <= i + step < len(devs) or "battery" in (devs[i]["type"], devs[i + step]["type"]):
        raise ValueError("Verschieben nicht möglich")
    devs.insert(i + step, devs.pop(i))
    return new
