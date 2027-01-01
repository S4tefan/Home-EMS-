"""Dialoge unter „Geräte und Dienste“."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import ConfigEntry, ConfigFlow, ConfigFlowResult, OptionsFlow
from homeassistant.core import callback
from homeassistant.helpers import selector as sel

from .const import DOMAIN, TITLE
from .control import DOMAINS, Planner, charger
from .settings import DEFAULTS, new_device, normalize

_NUMERIC = ["sensor", "input_number", "number"]

def _entity(domains: list[str] | None = None, multiple: bool = False) -> sel.EntitySelector:
    return sel.EntitySelector(sel.EntitySelectorConfig(domain=domains or _NUMERIC, multiple=multiple))


def _number(lo: float, hi: float, unit: str = "", step: float = 1) -> sel.NumberSelector:
    cfg = sel.NumberSelectorConfig(min=lo, max=hi, step=step, mode=sel.NumberSelectorMode.BOX)
    if unit:
        cfg["unit_of_measurement"] = unit
    return sel.NumberSelector(cfg)


def _choice(key: str, options: list[str]) -> sel.SelectSelector:
    return sel.SelectSelector(sel.SelectSelectorConfig(options=options, translation_key=key, mode=sel.SelectSelectorMode.DROPDOWN))


def _opt(key: str, value: Any) -> vol.Optional:
    """Freiwilliges Feld, das sich auch wieder leeren lässt."""
    return vol.Optional(key, description={"suggested_value": value}) if value not in (None, "", []) else vol.Optional(key)


def _req(key: str, value: Any) -> vol.Required:
    return vol.Required(key, default=value)


def _measure_schema(c: dict) -> vol.Schema:
    s, g = c["sensors"], c["signs"]
    grid = vol.Required("grid", default=s["grid"]) if s["grid"] else vol.Required("grid")
    return vol.Schema({
        grid: _entity(), _req("sign_grid", "plus" if g["grid"] > 0 else "minus"): _choice("sign_grid", ["plus", "minus"]),
        _opt("pv", s["pv"]): _entity(multiple=True), _opt("house", s["house"]): _entity(),
        _opt("bat", s["bat"]): _entity(), _req("sign_bat", "plus" if g["bat"] > 0 else "minus"): _choice("sign_bat", ["plus", "minus"]),
        _opt("batIn", s["batIn"]): _entity(), _opt("batOut", s["batOut"]): _entity(),
        _opt("soc", s["soc"]): _entity(), _opt("loss", s["loss"]): _entity(),
        _opt("forecast", s["forecast"]): _entity(["sensor"]), _opt("akku", c["akku"] or None): _number(0, 500, "kWh", 0.1),
    })


def _measure_apply(c: dict, u: dict) -> None:
    s = c["sensors"]
    for k in ("grid", "house", "bat", "batIn", "batOut", "soc", "loss", "forecast"):
        s[k] = u.get(k) or ""
    s["pv"] = u.get("pv") or []
    c["akku"] = float(u.get("akku") or 0)
    for k in ("grid", "bat"):
        c["signs"][k] = 1 if u["sign_" + k] == "plus" else -1


def _unit_errors(hass: Any, u: dict, keys: tuple[str, ...], bad: tuple[str, ...], error: str) -> dict[str, str]:
    """Leistung und Energie nicht verwechseln."""
    out = {}
    for k in keys:
        for e in u[k] if isinstance(u.get(k), list) else [u.get(k)]:
            state = hass.states.get(e) if e else None
            if state is not None and state.attributes.get("unit_of_measurement") in bad:
                out[k] = error
    return out


def _measure_errors(hass: Any, u: dict) -> dict[str, str]:
    out = _unit_errors(hass, u, ("grid", "pv", "house", "bat", "batIn", "batOut", "loss"), ("Wh", "kWh", "MWh"), "need_power")
    one, two = u.get("batIn"), u.get("batOut")
    if u.get("bat") and (one or two):
        out["bat"] = "bat_double"
    elif bool(one) != bool(two):
        out["batOut" if one else "batIn"] = "bat_pair"
    if (u.get("bat") or one or two) and not u.get("soc"):
        out["soc"] = "soc_missing"
    if u.get("forecast"):
        out.update(_unit_errors(hass, u, ("forecast",), ("W", "kW", "MW"), "need_energy"))
        if not u.get("akku"):
            out["akku"] = "akku_missing"
        if not (u.get("bat") or one):
            out["forecast"] = "forecast_bat"
    return out


class EmsConfigFlow(ConfigFlow, domain=DOMAIN):
    """Erste Einrichtung: nur die Messwerte."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        cfg = normalize(DEFAULTS)
        errors: dict[str, str] = {}
        if user_input is not None:
            _measure_apply(cfg, user_input)
            if not (errors := _measure_errors(self.hass, user_input)):
                return self.async_create_entry(title=TITLE, data={}, options=normalize(cfg))
        return self.async_show_form(step_id="user", data_schema=_measure_schema(cfg), errors=errors)

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        return EmsOptionsFlow()


class EmsOptionsFlow(OptionsFlow):
    """Menü: Anlage und Geräte. Jeder Punkt speichert für sich."""

    _dev: str | None = None
    _new: str | None = None

    def _cfg(self) -> dict[str, Any]:
        return normalize(self.config_entry.options)

    @staticmethod
    def _items(c: dict) -> list[dict[str, Any]]:
        """Alles, was man bearbeiten oder entfernen kann. Der Akku kommt von den Messwerten."""
        return [d for d in [*c["devices"], *c["loads"]] if d["type"] != "battery"]

    def _find(self, c: dict) -> dict[str, Any]:
        """Das gerade bearbeitete Gerät, ein neues wird dabei angelegt."""
        if self._new:
            return new_device(c, self._new)
        return next(d for d in self._items(c) if d["id"] == self._dev)

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        c = self._cfg()
        menu = ["neu"]
        if self._items(c):
            menu += ["geraet", "entfernen"]
        menu += ["messwerte", "statistik", "strompreis"]
        return self.async_show_menu(step_id="init", menu_options=menu)

    async def async_step_messwerte(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        c, errors = self._cfg(), {}
        if user_input is not None:
            _measure_apply(c, user_input)
            if not (errors := _measure_errors(self.hass, user_input)):
                return self.async_create_entry(data=normalize(c))
        return self.async_show_form(step_id="messwerte", data_schema=_measure_schema(c), errors=errors)

    async def async_step_statistik(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        c = self._cfg()
        day = c["sensors"]["day"]
        errors: dict[str, str] = {}
        if user_input is not None:
            errors = _unit_errors(self.hass, user_input, tuple(day), ("W", "kW", "MW"), "need_energy")
        if user_input is not None and not errors:
            c["sensors"]["stat"] = user_input["stat"]
            for k in day:
                day[k] = user_input.get(k) or ""
            return self.async_create_entry(data=c)
        fields: dict[Any, Any] = {_req("stat", c["sensors"]["stat"]): _choice("stat", ["calc", "sensor"])}
        fields.update({_opt(k, day[k]): _entity(["sensor"]) for k in ("pv", "use", "imp", "feed", "chg", "dis", "loss")})
        return self.async_show_form(step_id="statistik", data_schema=vol.Schema(fields), errors=errors)

    async def async_step_strompreis(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        c = self._cfg()
        p = c["price"]
        if user_input is not None:
            p["buySensor"], p["feedSensor"] = user_input.get("preis") or "", user_input.get("einspeisung") or ""
            return self.async_create_entry(data=c)
        return self.async_show_form(step_id="strompreis", data_schema=vol.Schema({_opt("preis", p["buySensor"]): _entity(["sensor"]), _opt("einspeisung", p["feedSensor"]): _entity(["sensor"])}))

    # --- Geräte --------------------------------------------------------------------

    async def async_step_neu(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        return self.async_show_menu(step_id="neu", menu_options=["neu_schalten", "neu_wallbox", "neu_anzeige"])

    async def async_step_neu_schalten(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        self._new = "switch"
        return await self.async_step_schaltgeraet()

    async def async_step_neu_wallbox(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        self._new = "wallbox"
        return await self.async_step_wallbox()

    async def async_step_neu_anzeige(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        self._new = "load"
        return await self.async_step_anzeige()

    async def async_step_geraet(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        c = self._cfg()
        items = self._items(c)
        if user_input is not None:
            self._dev = user_input["geraet"]
            kind = self._find(c)["type"]
            return await {"wallbox": self.async_step_wallbox, "load": self.async_step_anzeige}.get(kind, self.async_step_schaltgeraet)()
        options = [sel.SelectOptionDict(value=d["id"], label=d["name"]) for d in items]
        return self.async_show_form(step_id="geraet", last_step=False, data_schema=vol.Schema({
            _req("geraet", items[0]["id"]): sel.SelectSelector(sel.SelectSelectorConfig(options=options, mode=sel.SelectSelectorMode.LIST))}))

    async def async_step_entfernen(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        c = self._cfg()
        if user_input is not None:
            gone = set(user_input.get("geraete") or [])
            c["devices"] = [d for d in c["devices"] if d["id"] not in gone]
            c["loads"] = [d for d in c["loads"] if d["id"] not in gone]
            return self.async_create_entry(data=c)
        options = [sel.SelectOptionDict(value=d["id"], label=d["name"]) for d in self._items(c)]
        return self.async_show_form(step_id="entfernen", data_schema=vol.Schema({
            vol.Optional("geraete"): sel.SelectSelector(sel.SelectSelectorConfig(options=options, multiple=True, mode=sel.SelectSelectorMode.LIST))}))

    def _taken(self, c: dict, d: dict) -> bool:
        """Schaltet schon ein anderes Gerät diese Entität?"""
        mine = set(Planner.entities(d))
        return any(mine & set(Planner.entities(o)) for o in c["devices"] if o["id"] != d["id"])

    async def async_step_schaltgeraet(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Gerät zum Ein- und Ausschalten: Schalter und Leistung, mehr braucht es nicht."""
        c, errors = self._cfg(), {}
        d = self._find(c)
        if user_input is not None:
            d.update(name=user_input["name"].strip()[:24] or d["name"], ents=user_input.get("ents") or [], max=int(user_input["max"]), meter=user_input.get("meter") or "")
            if not d["ents"]:
                errors["ents"] = "switch_missing"
            elif self._taken(c, d):
                errors["ents"] = "switch_double"
            elif not (errors := _unit_errors(self.hass, user_input, ("meter",), ("Wh", "kWh", "MWh"), "need_power")):
                return self.async_create_entry(data=c)
        power = vol.Required("max", default=d["max"]) if d["max"] else vol.Required("max")
        return self.async_show_form(step_id="schaltgeraet", errors=errors, data_schema=vol.Schema({
            _req("name", d["name"]): sel.TextSelector(), _opt("ents", d["ents"]): _entity(["switch", "input_boolean"], multiple=True),
            power: _number(50, 30000, "W"), _opt("meter", d["meter"]): _entity(["sensor"])}))

    async def async_step_wallbox(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Wallbox freigeben und sperren. Strom und Phasen regelt sie selbst."""
        c, errors = self._cfg(), {}
        d = self._find(c)
        if user_input is not None:
            d.update(name=user_input["name"].strip()[:24] or d["name"], entity=user_input.get("entity") or "", meter=user_input.get("meter") or "", carEntity=user_input.get("car") or "")
            if not d["entity"]:
                errors["entity"] = "switch_missing"
            elif d["entity"].startswith(("select.", "input_select.")) and charger(self.hass.states.get(d["entity"])) is None:
                errors["entity"] = "no_charger"
            elif self._taken(c, d):
                errors["entity"] = "switch_double"
            elif not (errors := _unit_errors(self.hass, user_input, ("meter",), ("Wh", "kWh", "MWh"), "need_power")):
                return self.async_create_entry(data=c)
        return self.async_show_form(step_id="wallbox", errors=errors, data_schema=vol.Schema({
            _req("name", d["name"]): sel.TextSelector(), _opt("entity", d["entity"]): _entity(list(DOMAINS)),
            _opt("meter", d["meter"]): _entity(["sensor"]), _opt("car", d["carEntity"]): _entity(["binary_sensor", "sensor", "input_boolean"])}))

    async def async_step_anzeige(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        c, errors = self._cfg(), {}
        d = self._find(c)
        if user_input is not None:
            d.update(name=user_input["name"].strip()[:24] or d["name"], meter=user_input.get("meter") or "", energy=user_input.get("energy") or "")
            if d["meter"] or d["energy"]:
                return self.async_create_entry(data=c)
            errors["base"] = "one_needed"
        return self.async_show_form(step_id="anzeige", errors=errors, data_schema=vol.Schema({
            _req("name", d["name"]): sel.TextSelector(), _opt("meter", d["meter"]): _entity(["sensor"]), _opt("energy", d["energy"]): _entity(["sensor"])}))
