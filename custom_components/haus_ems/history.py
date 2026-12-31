"""Vergangene Stunden aus den aufgezeichneten Werten von Home Assistant nachrechnen. Ohne Home Assistant, Leistung in W."""

from __future__ import annotations

from datetime import datetime
from typing import Any

Rows = dict[str, dict[datetime, float]]  # Entität: Beginn -> Mittelwert


def sources(cfg: dict) -> list[str]:
    """Alle Sensoren, die für die Statistik gebraucht werden."""
    s = cfg["sensors"]
    return sorted({e for e in (s["grid"], *s["pv"], s["bat"], s["batIn"], s["batOut"], s["soc"], s["house"], s["loss"], cfg["price"]["buySensor"], cfg["price"]["feedSensor"],
                               *(d.get("meter") for d in (*cfg["devices"], *cfg["loads"]))) if e})


def _raw(rows: Rows, cfg: dict) -> list[tuple[datetime, float, float, float, float | None]]:
    """Beginn, Netz, PV, Akku und Hausverbrauch, nur wo Netz und Akku bekannt sind."""
    s, sg, out = cfg["sensors"], cfg["signs"], []
    at = lambda e, t: rows.get(e, {}).get(t)  # noqa: E731
    for t, g in sorted(rows.get(s["grid"], {}).items()):
        if s["bat"]:
            b = at(s["bat"], t)
            bat = None if b is None else b * sg["bat"]
        elif s["batIn"] and s["batOut"]:
            a, b = at(s["batIn"], t), at(s["batOut"], t)
            bat = None if a is None or b is None else abs(a) - abs(b)
        else:
            bat = 0.0
        if bat is not None:
            out.append((t, g * sg["grid"], sum(max(0.0, at(e, t) or 0.0) for e in s["pv"]), bat, at(s["house"], t) if s["house"] else None))
    return out


def signs(rows: Rows, cfg: dict) -> list[int] | None:
    """Stimmen die Vorzeichen von Netz und Akku? Verglichen wird mit dem gemessenen Hausverbrauch. None, wenn es nicht eindeutig ist."""
    got = [x for x in _raw(rows, cfg) if x[4] is not None and max(abs(x[1]), abs(x[3])) > 300]
    if len(got) < 12:
        return None
    miss = {(a, b): sum(abs(a * g + pv - b * bat - use) for _, g, pv, bat, use in got) for a in (1, -1) for b in (1, -1)}  # type: ignore[operator]
    best = min(miss, key=miss.get)  # type: ignore[arg-type]
    # Jede Richtung zählt nur, wenn die andere deutlich schlechter passt; sonst bleibt sie, wie eingestellt
    sure = [miss[best] < 0.5 * miss[(-best[0], best[1])], miss[best] < 0.5 * miss[(best[0], -best[1])]]
    return [f if ok else 1 for f, ok in zip(best, sure, strict=True)] if any(sure) else None


def rebuild(rows: Rows, minutes: int, cfg: dict, prices: tuple[Any, Any], fix: list[int], empty: Any) -> dict[str, dict[str, Any]]:
    """Tage aus Mittelwerten über 5 oder 60 Minuten: {Datum: {"day", "s", "n"}}, `n` sind die belegten Minuten je Stunde."""
    out: dict[str, dict[str, Any]] = {}
    k = minutes / 60000
    s = cfg["sensors"]
    for t, grid, pv, bat, house in _raw(rows, cfg):
        grid, bat = grid * fix[0], bat * fix[1]
        date, h = t.strftime("%Y-%m-%d"), t.hour
        r = out.setdefault(date, {"day": empty(date), "s": [None] * 288, "n": [0] * 24})
        day, x = r["day"], r["day"]["h"][h]
        if r["n"][h] >= 60:
            continue  # doppelte Stunde bei der Zeitumstellung
        r["n"][h] += minutes
        balance = max(0.0, grid + pv - bat)
        use = balance if house is None else max(0.0, house)
        loss = rows.get(s["loss"], {}).get(t) if s["loss"] else None
        loss = max(0.0, loss if loss is not None else balance - use if house is not None else 0.0)
        imp, exp, chg, dis, sun = max(0.0, grid), max(0.0, -grid), max(0.0, bat), max(0.0, -bat), min(pv, use)
        buy, feed = (p(t) for p in prices)
        for key, w in (("pv", pv), ("use", use), ("sun", sun), ("bat", min(dis, max(0.0, use - sun))), ("imp", imp), ("feed", exp), ("b", imp * buy / 100), ("s", exp * feed / 100), ("w", use * buy / 100)):
            x[key] += w * k
        for key, w in (("chg", chg), ("dis", dis), ("loss", loss)):
            day[key] += w * k
        dev = {d["id"]: max(0.0, w) for d in (*cfg["devices"], *cfg["loads"]) if d.get("meter") and (w := rows.get(d["meter"], {}).get(t)) is not None}
        for i, w in dev.items():
            if w > 0:
                x["dev"][i] = x["dev"].get(i, 0) + w * k
        soc = rows.get(s["soc"], {}).get(t) if s["soc"] else None
        if soc is not None:
            day["lo"] = soc if day["lo"] is None else min(day["lo"], soc)
            day["hi"] = soc if day["hi"] is None else max(day["hi"], soc)
        q = (h * 60 + t.minute) // 15
        for j in range(max(1, minutes // 15)):
            day["q"][q + j] += imp / 1000 * min(1.0, minutes / 15)
        if minutes == 5:
            r["s"][(h * 60 + t.minute) // 5] = {"n": 5.0, "pv": pv / 1000, "use": use / 1000, "imp": imp / 1000, "feed": exp / 1000, "chg": chg / 1000, "dis": dis / 1000, "loss": loss / 1000,
                                                "soc": soc, "dev": {i: w / 1000 for i, w in dev.items()}}
    for r in out.values():
        _peak(r["day"])
    return out


def _peak(day: dict) -> None:
    top = max(range(96), key=lambda i: day["q"][i])
    day["peak"], day["pq"] = day["q"][top] * 1000, top


def merge(day: dict, s: list, new: dict[str, Any], past: bool) -> bool:
    """Fehlende Stunden in einen Tag übernehmen. Was schon vollständig gezählt ist, bleibt. True, wenn sich etwas geändert hat."""
    other, changed = new["day"], False
    take: list[int] = []
    whole: list[int] = []
    size = lambda x: x["pv"] + x["use"] + x["imp"] + x["feed"]  # noqa: E731
    for h in range(24):
        a, b = day["h"][h], other["h"][h]
        if size(b) > size(a) * 1.05 + 0.01:
            changed = True
            take.append(h)
        elif new["n"][h] >= 60:
            whole.append(h)
    # Fehlt etwas, kommen auch die übrigen ganz aufgezeichneten Stunden neu, sonst blieben etwa Werte vom Schieberegler stehen
    for h in (*take, *(whole if changed else ())):
        a, b = day["h"][h], other["h"][h]
        day["h"][h] = {**b, "dev": {i: max(a["dev"].get(i, 0), b["dev"].get(i, 0)) for i in {*a["dev"], *b["dev"]}}}
    # Akku und Verluste gibt es nur je Tag: neu, wenn Stunden gefehlt haben oder die Richtung falsch war
    full = not past or sum(new["n"]) >= 23 * 60
    if full and (changed or any(abs(day[k] - other[k]) > 0.3 + 0.25 * other[k] for k in ("chg", "dis"))):
        day.update({k: other[k] for k in ("chg", "dis", "loss")})
        changed = True
    for k, pick in (("lo", min), ("hi", max)):
        got = [v for v in (day[k], other[k]) if v is not None]
        day[k] = pick(got) if got else None
    if changed:
        if "q" in day:
            day["q"] = [max(a, b) for a, b in zip(day["q"], other["q"], strict=True)]
            _peak(day)
        else:
            day["peak"], day["pq"] = max((day["peak"], day["pq"]), (other["peak"], other["pq"]))
        for i, x in enumerate(new["s"]):
            if x and (s[i] is None or s[i]["n"] < 4.5 or changed and abs(s[i]["chg"] - x["chg"]) > 0.3):
                s[i] = x
    return changed
