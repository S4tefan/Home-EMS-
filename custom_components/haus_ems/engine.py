"""Laufender Betrieb: Messwerte sammeln, rechnen, Statistik führen.

Geschaltet wird hier nichts. `jobs` enthält, was freigegebene Geräte bekommen sollen, gesetzt wird es in control.py.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from . import core, history
from .const import CHARGE_PART, FORECAST_PART, KEEP_DAYS, KEEP_FINE, RESERVE, STALE_SECONDS
from .control import Planner
from .sources import Getter, is_on, kwh, number, price, watts

_SUM = ("pv", "use", "sun", "bat", "imp", "feed")


def empty_day(date: str) -> dict[str, Any]:
    return {"date": date, "chg": 0.0, "dis": 0.0, "loss": 0.0, "lo": None, "hi": None, "peak": 0.0, "pq": 0, "q": [0.0] * 96,
            "h": [{**dict.fromkeys((*_SUM, "b", "s", "w"), 0.0), "dev": {}} for _ in range(24)]}


def _round(v: Any, n: int = 4) -> Any:
    if isinstance(v, float):
        return round(v, n)
    if isinstance(v, dict):
        return {k: _round(x, n) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [_round(x, n) for x in v]
    return v


def long_term(days: list[dict]) -> list[dict]:
    """Langzeitspeicher: Ältere Tage werden zu einer Tagessumme zusammengefasst, gelöscht wird nichts."""
    for d in days[:-KEEP_DAYS]:
        if len(d["h"]) > 1:
            x: dict[str, Any] = {k: sum(h.get(k, 0) for h in d["h"]) for k in (*_SUM, "b", "s", "w")}
            x["dev"] = {i: sum(h["dev"].get(i, 0) for h in d["h"]) for i in {i for h in d["h"] for i in h["dev"]}}
            d["h"] = [_round(x)]
    return days


class Engine:
    """Hält alles, was zwischen zwei Schritten gemerkt wird."""

    def __init__(self, cfg: dict, get: Getter, saved: dict | None = None) -> None:
        saved = saved or {}
        self.cfg, self.get = cfg, get
        self.days: list[dict] = saved.get("days") or []
        self.fine: dict[str, dict] = saved.get("fine") or {}
        run = saved.get("run") or {}
        self.today: dict | None = run.get("today")
        self.s: list = run.get("s") or [None] * 288
        self.keep: dict[str, dict] = run.get("keep") or {}  # je Gerät: Laufzeit heute
        self.count: dict[str, list] = run.get("count") or {}  # Zählerstände [Wert, Datum]
        self.quarter: dict = run.get("quarter") or {}
        self.mem: dict = {}
        self.last: datetime | None = None
        self.problems: list[str] = []
        self.view: dict[str, Any] | None = None
        self.day_done = False
        self._price: dict[str, float] = {}  # zuletzt gelesene Preise
        self.planner = Planner(get)
        self.live: set[str] = set()  # Geräte, die das EMS gerade wirklich steuert
        self.trouble: set[str] = set()  # Geräte, bei denen das Schalten gerade nicht klappt
        self.jobs: dict[str, tuple] = {}  # gesteuerte Geräte: Werte und Ruhezustand
        self.off: dict[str, dict] = {}  # Geräte auf „Aus“ und ihre Werte dafür
        self.steady = False  # genug gültige Messwerte zum Schalten
        self._bad: datetime | None = None
        self._soc = 50.0
        self._early = False  # Geräte dürfen vor dem Akku laufen
        self._yield = False  # und müssen ihm jetzt wieder weichen
        self.proof: dict[str, Any] = run.get("proof") or {}  # Vorhersage und wirkliche Erzeugung heute
        self.filled: list[str] = run.get("filled") or []  # Sensoren, deren ganzer Verlauf schon übernommen ist
        sign = run.get("sign") or {}
        self._fix = sign["fix"] if sign.get("for") == self._sign_key() else [1, 1]  # erkannte Vorzeichen von Netz und Akku, falls sie verkehrt eingestellt sind
        self._sign = 0  # so oft passten die eingestellten Vorzeichen nicht
        self._good = 0
        self.info: dict[str, dict] = {}
        self.pause: dict[str, float] = {}  # Gerät nimmt nichts ab, bis Minute

    # --- Messwerte ---------------------------------------------------------------

    def _need(self, value: float | None, entity: str) -> float:
        if value is None:
            self.problems.append(entity)
        return value or 0.0

    def _night(self) -> bool:
        s = self.get("sun.sun")
        return s is not None and s.state == "below_horizon"

    def read(self, now: datetime) -> dict[str, Any]:
        """Alle Messwerte in W. `valid` ist False, wenn etwas Nötiges fehlt."""
        c, s, sg = self.cfg, self.cfg["sensors"], self.cfg["signs"]
        self.problems = []
        gs = self.get(s["grid"]) if s["grid"] else None
        grid = watts(gs)
        # Manche Sensoren melden sich nur, wenn sich etwas ändert: Es zählt der jüngste Wert der ganzen Anlage
        times = [getattr(x, "last_reported", None) or getattr(x, "last_updated", None) for x in map(self.get, filter(None, [s["grid"], s["house"], s["bat"], s["batIn"], s["batOut"], *s["pv"]])) if watts(x) is not None]
        seen = max((t for t in times if t is not None), default=None)
        test = (s["grid"] or "").startswith("input_number.")  # Probe mit Schieberegler: der meldet sich nur, wenn man ihn bewegt
        if grid is not None and seen is not None and not test and (now - seen).total_seconds() > STALE_SECONDS:
            grid = None
        grid = self._need(grid, s["grid"] or "Netzleistung") * sg["grid"]
        pv = 0.0
        for e in s["pv"]:
            v = watts(self.get(e))
            if v is None and (test or self._night()):
                v = 0.0  # nachts melden sich manche Wechselrichter ab
            pv += max(0.0, self._need(v, e))
        bat_dev = next((d for d in c["devices"] if d["type"] == "battery"), None)
        bat = soc = 0.0
        if bat_dev:
            if s["bat"] or not (s["batIn"] and s["batOut"]):
                bat = watts(self.get(s["bat"])) if s["bat"] else None
                bat = 0.0 if bat is None and test else self._need(bat, s["bat"] or "Akkuleistung") * sg["bat"]
            else:  # getrennte Sensoren, egal mit welchem Vorzeichen sie zählen
                bat = abs(self._need(watts(self.get(s["batIn"])), s["batIn"])) - abs(self._need(watts(self.get(s["batOut"])), s["batOut"]))
            soc = number(self.get(s["soc"])) if s["soc"] else None
            soc = self._soc = self._soc if soc is None else soc  # fehlt er kurz, gilt der letzte
        grid, bat = self._signs(grid, pv, bat, watts(self.get(s["house"])) if s["house"] and not test and not self.problems else None)
        dev: dict[str, float | None] = {}
        for d in [*c["devices"], *c["loads"]]:
            if d is bat_dev:
                dev[d["id"]] = bat
            else:
                w = watts(self.get(d["meter"])) if d.get("meter") else None
                run = self.planner.run.get(d["id"]) if d["id"] in self.live else None
                if run and (w is None or (d["type"] == "switch" and now.timestamp() / 60 - run["chg"] < 1.5)):
                    w = run["p"]  # ohne Leistungssensor, und bis er nachkommt, gilt was geschaltet ist
                dev[d["id"]] = None if w is None else max(0.0, w)
        balance = max(0.0, grid + pv - bat)  # was hinter Netz, PV und Akku ankommt, samt Verlusten
        house = watts(self.get(s["house"])) if s["house"] else None
        use = balance if house is None else max(0.0, house)
        loss = watts(self.get(s["loss"])) if s["loss"] else None
        if loss is None and house is not None:
            loss = max(0.0, balance - use)
        return {"valid": not self.problems, "test": test, "grid": grid, "pv": pv, "bat": bat, "soc": soc, "dev": dev,
                "use": use, "loss": loss, "hasBat": bat_dev is not None}

    def _sign_key(self) -> list:
        """Wofür die erkannten Vorzeichen gelten."""
        s = self.cfg["sensors"]
        return [s["grid"], s["bat"], self.cfg["signs"]["grid"], self.cfg["signs"]["bat"]]

    def fill(self, fine: history.Rows, coarse: history.Rows, now: datetime) -> int:
        """Lücken aus dem Verlauf füllen: `fine` in 5 Minuten für die letzten Tage, `coarse` in Stunden davor. Liefert die Zahl der geänderten Tage."""
        if (got := history.signs(fine, self.cfg)) is not None:
            self._fix = got
        first = min((t.strftime("%Y-%m-%d") for t in fine.get(self.cfg["sensors"]["grid"], {})), default="9999")
        cost = []
        for kind in ("buy", "feed"):
            now_, e = self._tariff(kind), self.cfg["price"][kind + "Sensor"]
            state = self.get(e) if e else None
            unit = (price(state) or 0) / number(state) if state is not None and number(state) else 0
            cost.append(lambda t, old=fine.get(e, {}) | coarse.get(e, {}), unit=unit, now_=now_: old[t] * unit if unit and t in old else now_)
        both = {**{d: x for d, x in history.rebuild(coarse, 60, self.cfg, (cost[0], cost[1]), self._fix, empty_day).items() if d <= first},
                **{d: x for d, x in history.rebuild(fine, 5, self.cfg, (cost[0], cost[1]), self._fix, empty_day).items() if d > first or not coarse}}
        have, count, today = {d["date"]: d for d in self.days}, 0, now.strftime("%Y-%m-%d")
        for date, new in sorted(both.items()):
            if date == today:
                if self.today is not None and self.today["date"] == today:
                    count += history.merge(self.today, self.s, new, False)
                continue
            if date > today or sum(new["n"]) < 60:
                continue
            day = have.get(date) or {k: v for k, v in empty_day(date).items() if k != "q"}
            if len(day["h"]) < 24:
                continue  # schon im Langzeitspeicher
            old = self.fine.get(date) or {"s": [None] * 288, "q": [0.0] * 96}
            s = list(old["s"])
            if history.merge(day, s, new, True):
                count += 1
                have[date] = _round(day)
                if any(s):
                    self.fine[date] = _round({"s": s, "q": [max(a, b) for a, b in zip(old["q"], new["day"]["q"], strict=True)]}, 3)
        self.days = long_term([have[d] for d in sorted(have)])
        for old_ in sorted(self.fine)[:-KEEP_FINE]:
            del self.fine[old_]
        return count

    def reset_signs(self) -> None:
        """Nach geänderten Messwerten neu prüfen."""
        self._fix, self._sign = [1, 1], 0

    def _signs(self, grid: float, pv: float, bat: float, house: float | None) -> tuple[float, float]:
        """Prüft die Vorzeichen am gemessenen Hausverbrauch. Passen sie fünf Minuten lang eindeutig nicht, wird umgerechnet."""
        if house is not None and max(abs(grid), abs(bat)) > 300:
            miss = {(a, b): abs(a * grid + pv - b * bat - house) for a in (1, -1) for b in (1, -1) if (a == 1 or abs(grid) > 300) and (b == 1 or abs(bat) > 300)}
            size = max(abs(grid), abs(bat))
            now_, best = miss.get((self._fix[0], self._fix[1]), miss[1, 1]), min(miss, key=miss.get)  # type: ignore[arg-type]
            if now_ > 0.6 * size and miss[best] < 0.2 * size and sum(v < 0.4 * size for v in miss.values()) == 1:
                self._sign += 1
                if self._sign >= 30:
                    self._fix = [best[0] if abs(grid) > 300 else self._fix[0], best[1] if abs(bat) > 300 else self._fix[1]]
                    self._sign = 0
            else:
                self._sign = 0
        return grid * self._fix[0], bat * self._fix[1]

    def _tariff(self, kind: str) -> float:
        """Preis in ct/kWh: vom Sensor, fällt er aus der zuletzt gelesene, sonst der feste."""
        p = self.cfg["price"]
        entity = p[kind + "Sensor"]
        if entity and (v := price(self.get(entity))) is not None:
            self._price[entity] = v
        return self._price.get(entity, p[kind])

    def _runtime(self, m: dict) -> dict[str, dict]:
        rt: dict[str, dict] = {}
        for d in self.cfg["devices"]:
            r: dict[str, Any] = {"run": self.keep.setdefault(d["id"], {}).get("run", 0.0)}
            if d["type"] == "battery":
                r["soc"] = m["soc"]
            elif d["type"] == "wallbox":
                r["connected"] = not d["carEntity"] or bool(is_on(self.get(d["carEntity"]))) or (m["dev"][d["id"]] or 0) > 100
            rt[d["id"]] = r
        return rt

    # --- Statistik ---------------------------------------------------------------

    def _delta(self, key: str, entity: str, date: str, dt: float) -> float | None:
        """Zuwachs eines kWh-Zählers. None, wenn kein Zähler eingetragen ist."""
        if not entity:
            return None
        v = kwh(self.get(entity))
        if v is None:
            return 0.0
        old = self.count.get(key)
        self.count[key] = [v, date, entity]
        if not old or old[2] != entity:
            return 0.0
        if v >= old[0]:
            # Lücke über Mitternacht: nicht dem neuen Tag anrechnen
            return v - old[0] if old[1] == date or dt > 0 else 0.0
        return v if v < old[0] / 2 else 0.0  # auf 0 gesprungen, sonst nur ein Zittern

    def _collect(self, now: datetime, dt: float, m: dict, buy: float, feed: float) -> None:
        """Rechnet die letzten `dt` Minuten in den heutigen Tag ein."""
        c, s, day = self.cfg, self.cfg["sensors"], self.today
        assert day is not None
        h, k = now.hour, dt / 60000
        x, date = day["h"][h], day["date"]
        imp, exp, chg, dis = max(0, m["grid"]), max(0, -m["grid"]), max(0, m["bat"]), max(0, -m["bat"])
        amount = {"pv": m["pv"] * k, "use": m["use"] * k, "imp": imp * k, "feed": exp * k, "chg": chg * k, "dis": dis * k}
        meters = s["day"] if s["stat"] == "sensor" else {}
        for key in amount:
            if (v := self._delta("day." + key, meters.get(key, ""), date, dt)) is not None:
                amount[key] = v
        sun = min(m["pv"], m["use"]) * k
        x["pv"] += amount["pv"]
        x["use"] += amount["use"]
        x["imp"] += amount["imp"]
        x["feed"] += amount["feed"]
        x["sun"] += sun
        x["bat"] += min(dis * k, max(0, m["use"] * k - sun))
        x["b"] += amount["imp"] * buy / 100
        x["s"] += amount["feed"] * feed / 100
        x["w"] += amount["use"] * buy / 100
        day["chg"] += amount["chg"]
        day["dis"] += amount["dis"]
        lost = self._delta("day.loss", meters.get("loss", ""), date, dt)
        if lost is None:
            lost = (m["loss"] or 0) * k if m["loss"] is not None else max(0, amount["pv"] + amount["imp"] + amount["dis"] - amount["use"] - amount["feed"] - amount["chg"]) if meters.get("use") else 0
        day["loss"] += lost
        if m["hasBat"]:
            day["lo"] = m["soc"] if day["lo"] is None else min(day["lo"], m["soc"])
            day["hi"] = m["soc"] if day["hi"] is None else max(day["hi"], m["soc"])
        for d in [*c["devices"], *c["loads"]]:
            if d["type"] == "battery":
                continue
            i, w = d["id"], m["dev"][d["id"]] or 0
            e = self._delta("dev." + i, d.get("energy") or "", date, dt)
            e = w * k if e is None else e
            if e:
                x["dev"][i] = x["dev"].get(i, 0) + e
            keep = self.keep.setdefault(i, {})
            if w > 20:
                keep["run"] = keep.get("run", 0) + dt
        # 5-Minuten-Mittel
        i = (now.hour * 60 + now.minute) // 5
        a = self.s[i] or {"n": 0.0, "pv": 0, "use": 0, "imp": 0, "feed": 0, "chg": 0, "dis": 0, "loss": None, "soc": None, "dev": {}}
        n = a["n"] + dt
        if dt > 0:
            def avg(old: float | None, w: float) -> float:
                return ((old or 0) * a["n"] + w / 1000 * dt) / n

            for key, w in (("pv", m["pv"]), ("use", m["use"]), ("imp", imp), ("feed", exp), ("chg", chg), ("dis", dis)):
                a[key] = avg(a[key], w)
            if m["loss"] is not None:
                a["loss"] = avg(a["loss"], m["loss"])
            for d in [*c["devices"], *c["loads"]]:
                if d["type"] != "battery" and m["dev"][d["id"]] is not None:
                    a["dev"][d["id"]] = avg(a["dev"].get(d["id"]), m["dev"][d["id"]] or 0)
            a["n"] = n
            if m["hasBat"]:
                a["soc"] = m["soc"]
            self.s[i] = a

    def _close_day(self) -> None:
        """Mitternacht: Tag ablegen."""
        day = self.today
        assert day is not None
        if any(day["h"][i]["use"] or day["h"][i]["pv"] or day["h"][i]["imp"] for i in range(24)):
            self.fine[day["date"]] = _round({"s": self.s, "q": day["q"]}, 3)
            for old in sorted(self.fine)[:-KEEP_FINE]:
                del self.fine[old]
            self.days = long_term([*(d for d in self.days if d["date"] != day["date"]), _round({k: v for k, v in day.items() if k != "q"})])
        self.day_done = True

    def _ahead(self, m: dict, now: datetime, gear: list[dict]) -> dict[str, Any] | None:
        """Bekommt die Sonne den Akku heute ohnehin voll? Dann dürfen die Geräte schon vor ihm laufen.

        Gerechnet wird laufend neu: Was von der Vorhersage übrig bleibt, wenn Haus und Akku versorgt sind.
        """
        size, entity = self.cfg["akku"], self.cfg["sensors"]["forecast"]
        rest = kwh(self.get(entity)) if size and entity and m["hasBat"] and not m["test"] else None
        if rest is None or m["soc"] is None:
            self._early = self._yield = False
            return None
        # Üblicher Verbrauch in den Sonnenstunden, die heute noch kommen, ohne unsere Geräte
        ids, past, t = {d["id"] for d in gear}, [d for d in self.days if len(d["h"]) == 24][-7:], now.hour + now.minute / 60
        if past:
            use = 0.0
            for h in range(now.hour, 24):
                if sum(d["h"][h]["pv"] for d in past) > 0.1 * len(past):
                    use += (min(1.0, h + 1 - t)) * sum(max(0.0, d["h"][h]["use"] - sum(w for i, w in d["h"][h]["dev"].items() if i in ids)) for d in past) / len(past)
        else:
            use = max(0.0, m["use"] - sum(m["dev"][i] or 0 for i in ids)) / 1000 * max(0.0, 17 - t)
        # Hält die Sonne heute, was versprochen war? Verglichen wird, seit wann beides mitläuft
        k, date = self.proof, now.strftime("%Y-%m-%d")
        if k.get("date") != date:
            k = self.proof = {"date": date, "rest": rest, "said": 0.0, "got": 0.0, "at": now.timestamp()}
        dt = now.timestamp() - k["at"]
        if dt >= 60:
            gone = k["rest"] - rest
            if dt <= 600 and 0 <= gone <= 0.5 * dt / 60:  # größere Sprünge sind eine neue Vorhersage
                k["said"] += gone
                k["got"] += m["pv"] / 1000 * dt / 3600
            k.update(rest=rest, at=now.timestamp())
        sure = k["said"] >= 1.5
        part = FORECAST_PART * min(1.0, k["got"] / k["said"]) if sure else 0.0
        need = size * max(0.0, 100 - m["soc"]) / 100 / CHARGE_PART
        spare = rest * part - use - need - RESERVE
        early = m["valid"] and spare > (0 if self._early else 1)
        # Ist der Vorsprung aufgebraucht, müssen früh gestartete Geräte dem Akku wieder Platz machen
        self._yield = not early and (self._early or self._yield) and any((m["dev"][i] or 0) > 30 for i in ids & self.live)
        self._early = early
        return {"on": self._early, "rest": rest, "use": use, "need": need, "spare": spare, "part": part, "sure": sure}

    def _free(self, m: dict, mine: list[dict]) -> float:
        """Überschuss ist, was eingespeist wird, dazu was eigene Geräte davon gerade schon nutzen. Der Akku lädt vorher.

        Wird der Akku heute sicher voll, zählt auch dazu, was er gerade lädt.
        Kommt der Strom aus dem Netz oder aus dem Akku, ist es zu wenig. Kleine Schwankungen um null zählen nicht.
        """
        net = -m["grid"] + (m["bat"] if self._early else min(0.0, m["bat"]))
        if -150 < net < 0:
            net = 0.0
        for d in () if self._yield else mine:
            w, run = m["dev"][d["id"]] or 0, self.planner.run.get(d["id"], {})
            on = d["type"] == "switch" and w > 30
            net += max(w, run.get("p") or 0) if on else w  # ein 1000-W-Gerät, das 950 W zieht, gilt als 1000 W
        return net

    # --- Schalten vorbereiten ------------------------------------------------------

    def _blocked(self, m: dict, rt: dict, minute: float) -> set[str]:
        """Eingeschaltet, nimmt aber nichts ab (Thermostat aus, Auto voll): 30 Minuten den Überschuss den anderen lassen."""
        out = set()
        for d in self.cfg["devices"]:
            i = d["id"]
            if i not in self.live or not d["meter"] or d["mode"] != "auto" or (d["type"] == "wallbox" and not rt[i]["connected"]):
                self.pause.pop(i, None)
                continue
            run, w = self.planner.run.get(i, {}), m["dev"][i]
            if run.get("since") is not None and i not in self.trouble and minute - run["since"] >= 10 and w is not None and w < 30:
                self.pause[i] = minute + 30
            if self.pause.get(i, 0) > minute and not (d["type"] == "wallbox" and (w or 0) > 100):
                out.add(i)
        return out

    def _control(self, gear: list[dict], plan: dict[str, dict], minute: float, delay: tuple[float, float], slack: float) -> dict[str, dict]:
        """Ein oder Aus je Gerät. Liefert den Stand für die Oberfläche."""
        self.jobs, self.off, info = {}, {}, {}
        for d in gear:
            i, issue = d["id"], self.planner.issue(d, gear)
            on = d["mode"] != "off" and not issue
            if on:
                self.jobs[i] = (self.planner.target(d, plan[i], minute, plan[i]["src"] == "full"), self.planner.safe(d))
            else:
                self.planner.run.pop(i, None)
                if d["mode"] == "off":
                    self.off[i] = self.planner.values(d, "off")
            mem = self.mem.get(i) or {}
            wait = None if not on or mem.get("since") is None else round(max(0, delay[1 if mem["on"] else 0] - minute + mem["since"]), 1)
            info[i] = {"on": on, "why": issue, "wait": wait, "need": core.start(d, slack)}
        return info

    # --- Ein Schritt -------------------------------------------------------------

    def step(self, now: datetime) -> dict[str, Any]:
        """Liest, rechnet und liefert den Zustand für die Oberfläche."""
        cfg, date = self.cfg, now.strftime("%Y-%m-%d")
        gap = (now - self.last).total_seconds() / 60 if self.last else 0.0
        dt = gap if 0 < gap <= 2 else 0.0  # nach einer Pause nichts dazurechnen
        self.last = now
        if self.today is None or self.today["date"] != date:
            if self.today is not None:
                self._close_day()
            self.today, self.s = empty_day(date), [None] * 288
            for k in self.keep.values():
                k["run"] = 0.0
        day = self.today
        m = self.read(now)
        if m["test"]:
            dt = 0.0  # erfundene Werte gehören nicht in die Statistik

        # Statistik, dazu der Netzbezug je Viertelstunde
        minute = now.hour * 60 + now.minute + now.second / 60
        slot = int(minute // 15)
        if self.quarter.get("slot") != slot or self.quarter.get("date") != date:
            self.quarter = {"slot": slot, "date": date, "used": 0.0}
        if m["valid"]:
            self._collect(now, dt, m, self._tariff("buy"), self._tariff("feed"))
            self.quarter["used"] += max(0, m["grid"]) * dt
            avg = self.quarter["used"] / 15
            day["q"][slot] = avg / 1000
            if avg > day["peak"]:
                day["peak"], day["pq"] = avg, slot

        # Regelung. Kurze Aussetzer der Messwerte: bis zu einer Minute bleibt alles, wie es ist
        rt, stamp = self._runtime(m), now.timestamp() / 60
        gear = [d for d in cfg["devices"] if d["type"] != "battery"]
        self._bad = None if m["valid"] else self._bad or now
        self._good = self._good + 1 if m["valid"] else 0
        gone = self._bad is not None and (now - self._bad).total_seconds() >= 60
        self.steady = gone or self._good >= 3
        delay = (cfg["delayOn"], cfg["delayOff"]) if m["test"] else (max(1, cfg["delayOn"]), max(1, cfg["delayOff"]))
        # Mit Schieberegler steht genau das für die Geräte bereit, was er an Einspeisung zeigt
        ahead = self._ahead(m, now, gear)
        free = -m["grid"] if m["test"] else self._free(m, [d for d in gear if d["id"] in self.live])
        # Was der Akku gerade lädt, darf ein Gerät bis zur eingestellten Grenze mitnehmen
        slack = 0.0 if self._early or self._yield else min(cfg["slack"], max(0.0, m["bat"]))
        blocked = self._blocked(m, rt, stamp) if m["valid"] else set()
        plan = core.decide(gear, free, m["valid"], rt, blocked, stamp, delay, self.mem if m["valid"] or gone else {}, slack)
        if m["valid"] or gone:
            self.info = self._control(gear, plan, stamp, delay, slack)

        # Anzeige: gemessene Leistung in `power`, der Plan daneben
        out = {}
        for d in cfg["devices"]:
            o, real = plan.get(d["id"]) or {"power": 0, "src": ""}, m["dev"][d["id"]]
            out[d["id"]] = {"power": real or 0, "known": real is not None, "plan": o["power"], "src": o["src"]}
        si = int(minute // 5)
        self.view = _round({
            "min": minute, "valid": m["valid"], "test": m["test"], "pv": m["pv"], "house": m["use"], "grid": m["grid"], "surplus": max(0.0, -m["grid"]),
            "free": free, "ahead": ahead,
            "out": out, "rt": rt, "ctl": self.info, "own": {x["id"]: m["dev"][x["id"]] or 0 for x in cfg["loads"]}, "cfg": cfg,
            "today": day, "slot": [si, self.s[si]], "sign": [t for t, f in zip(("Netz", "Akku"), self._fix) if f < 0], "problems": self.problems,
        }, 3)
        return self.view

    # --- Speichern ---------------------------------------------------------------

    def save_run(self) -> dict[str, Any]:
        return _round({"today": self.today, "s": self.s, "filled": self.filled, "proof": self.proof, "sign": {"for": self._sign_key(), "fix": self._fix}, "keep": self.keep, "count": self.count, "quarter": self.quarter}, 5)

    def save_days(self) -> dict[str, Any]:
        return {"days": self.days}


__all__ = ["Engine", "empty_day"]
