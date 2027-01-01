"""Die Regelung: Überschuss der Reihe nach auf die Geräte verteilen. Leistungen in W, Zeiten in Minuten."""

from __future__ import annotations


WB_MIN, WB_MAX = 1380, 11040  # Wallbox: 6 A einphasig bis 16 A dreiphasig, dazwischen regelt sie selbst


def need(d: dict) -> float:
    """So viel Einspeisung braucht ein Gerät zum Einschalten."""
    return WB_MIN if d["type"] == "wallbox" else d.get("max") or 0


def start(d: dict, slack: float) -> float:
    """Ab so viel Überschuss geht es ein. Lädt der Akku, darf bis zu `slack` fehlen, aber nie mehr als die Hälfte."""
    return need(d) - min(slack, need(d) / 2)


def charge(free: float) -> float:
    """So viel davon nimmt die Wallbox: ganze Ampere, dreiphasig ab 6 A je Phase. Der Rest bleibt für die Geräte darunter."""
    return min(free // 690 * 690, WB_MAX) if free >= 4140 else min(free // 230 * 230, 3680)


def ready(d: dict, r: dict) -> bool:
    """Darf das Gerät bei Automatik laufen? Auto angesteckt, Laufzeit für heute noch nicht erreicht."""
    if d["type"] == "wallbox":
        return bool(r["connected"])
    return d["hours"] >= 24 or r["run"] < d["hours"] * 60


def decide(devices: list[dict], free: float, valid: bool, rt: dict[str, dict], blocked: set[str], now: float, delay: tuple[float, float], mem: dict, slack: float = 0) -> dict[str, dict]:
    """Ein Regelschritt. `devices` in der Reihenfolge, `free` ist der Überschuss samt eigenen Geräten, `mem` wird fortgeschrieben.

    `slack`: so viel darf fehlen, weil der Akku gerade lädt und dann eben langsamer lädt.
    """
    if not valid:
        mem.clear()
        return {d["id"]: {"power": need(d) if d["mode"] == "on" else 0, "src": "safe"} for d in devices}
    out: dict[str, dict] = {}
    # Von Hand Eingeschaltetes zuerst abziehen
    for d in devices:
        if d["mode"] != "auto" or d["id"] in blocked:
            mem.pop(d["id"], None)
            p = (WB_MAX if d["type"] == "wallbox" else need(d)) if d["mode"] == "on" else 0
            out[d["id"]] = {"power": p, "src": "full" if d["id"] in blocked else "manual"}
            free -= p
    for d in devices:
        i = d["id"]
        if i in out:
            continue
        if not ready(d, rt[i]):
            mem.pop(i, None)
            out[i] = {"power": 0, "src": "idle"}
            continue
        low = need(d)
        want = 0 if not low or free < start(d, slack) else max(low, charge(free)) if d["type"] == "wallbox" else low
        m = mem.setdefault(i, {"on": False, "since": None})
        if (want > 0) == m["on"]:
            m["since"] = None
        elif m["since"] is None:
            m["since"] = now
        if m["since"] is not None and now - m["since"] >= delay[1 if m["on"] else 0]:
            m.update(on=not m["on"], since=None)
        p = (want or low) if m["on"] else 0
        free -= p
        out[i] = {"power": p, "src": ("sun" if want else "hold") if p else "idle"}
    return out
