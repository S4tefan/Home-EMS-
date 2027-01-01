"""Konstanten."""

DOMAIN = "haus_ems"
VERSION = "4.2.0"
TITLE = "EMS"
STEP_SECONDS = 10
STALE_SECONDS = 600
FORECAST_PART = 0.8  # so viel von der Vorhersage gilt höchstens als sicher
RESERVE = 1.0  # so viele kWh bleiben immer für den Akku übrig
CHARGE_PART = 0.95  # so viel vom Ladestrom kommt im Akku an
KEEP_DAYS = 400  # so viele Tage mit jeder Stunde, ältere bleiben als Tagessumme für immer
KEEP_FINE = 31
