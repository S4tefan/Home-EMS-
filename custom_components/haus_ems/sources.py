"""Liest Zahlen und Preise aus Home-Assistant-Zuständen. Nur lesend."""

from __future__ import annotations

from collections.abc import Callable
import math
from typing import Any

_BAD = ("unavailable", "unknown", "none", "")


def number(state: Any) -> float | None:
    """Zahlenwert eines Zustands, None bei fehlendem oder ungültigem Wert."""
    if state is None or str(state.state).lower() in _BAD:
        return None
    try:
        v = float(state.state)
    except (TypeError, ValueError):
        return None
    return v if math.isfinite(v) else None


def unit(state: Any) -> str:
    return str(state.attributes.get("unit_of_measurement") or "") if state is not None else ""


def watts(state: Any) -> float | None:
    """Leistung in W; Ampere zählt mit 230 V."""
    v = number(state)
    if v is None:
        return None
    u = unit(state)
    return v * {"kW": 1e3, "MW": 1e6, "mW": 1e-3, "A": 230, "mA": 0.23}.get(u, 1)


def kwh(state: Any) -> float | None:
    v = number(state)
    return None if v is None else v * {"Wh": 1e-3, "MWh": 1e3, "GWh": 1e6}.get(unit(state), 1)


def is_on(state: Any) -> bool | None:
    """Auto angesteckt? Versteht Ein/Aus, gängige Texte und den go-e-Status 1 bis 4."""
    if state is None or str(state.state).lower() in ("unavailable", "unknown"):
        return None
    s = str(state.state).strip().lower()
    if s in ("off", "false", "no", "0", "1", "none", "", "idle", "disconnected", "not_connected", "unplugged", "ready", "available", "nicht verbunden", "getrennt", "kein auto"):
        return False
    return True


def price(state: Any) -> float | None:
    """Aktueller Preis in ct/kWh, aus €/kWh, ct/kWh oder €/MWh."""
    v, u = number(state), unit(state).lower().replace(" ", "")
    if v is None:
        return None
    return v * (1 if u.startswith(("ct", "cent", "c/", "¢")) else 100) / (1000 if "/mwh" in u else 1)


Getter = Callable[[str], Any]
