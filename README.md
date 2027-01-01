# EMS für Home Assistant, Version 4.2.0

Zeigt Energiefluss und Statistik, schaltet Geräte bei PV-Überschuss der Reihe nach ein und aus und gibt die Wallbox frei. Mehr nicht.

## Umstieg von Version 3
Nur den Ordner tauschen und neu starten. Das EMS in Home Assistant nicht löschen, dann bleiben Geräte, Reihenfolge, Messwerte und Statistik erhalten. Weggefallen sind Hausanschluss und Lastmanagement, Tarif-Zeitfenster und Gebührenliste, Prognose und Lernen. Beim Strompreis gibt es einen festen Preis oder einen Sensor, Gebühren und Steuer sollten darin schon enthalten sein.

Benötigt Home Assistant 2026.12 oder neuer.

## Installieren über HACS
1. HACS → ⋮ → Benutzerdefinierte Repositories → `https://github.com/S4tefan/Home-EMS-` eintragen, Typ „Integration“.
2. „EMS“ herunterladen und Home Assistant neu starten.
3. Weiter wie unten ab Schritt 3.

## Installieren von Hand
1. Ordner `haus_ems` in Home Assistant nach `config/custom_components/` kopieren. Einen alten Ordner `haus_ems` vorher löschen.
2. Home Assistant neu starten.
3. Einstellungen → Geräte und Dienste → Integration hinzufügen → „EMS“.
4. Netzleistung, PV-Leistung und, falls vorhanden, Akkuleistung und Ladestand eintragen.

In der Seitenleiste erscheint „EMS“.

## Geräte
Hinter dem Zahnrad beim EMS: „Gerät hinzufügen“.

- **Gerät ein- und ausschalten:** Schalter und Leistung in Watt. Mehrere Schalter gehen gemeinsam.
- **Wallbox freigeben:** bei go-e die Auswahl „Force state“. Bei Automatik gibt das EMS frei (Neutral) oder sperrt (Off), Strom und Phasen regelt die go-e selbst. „Ein“ lädt sofort (On).
- **Gerät nur anzeigen:** wird gemessen, aber nicht geschaltet.

Ein neues Gerät steht auf „Aus“. Auf der EMS-Seite unter „Geräte“ schaltest du es auf Ein, Aus oder Automatik.

## Reihenfolge
Überschuss ist, was ins Netz eingespeist wird. Der Akku lädt also zuerst.

Wird eingespeist, geht zuerst Nummer 1 ein, dann Nummer 2 und so weiter. Reicht der Rest für ein Gerät nicht, kommt das nächste dran, für das er reicht. Muss Strom aus Netz oder Akku dazukommen, geht das unterste zuerst aus. Abweichungen bis 150 W zählen nicht.

Lädt der Akku gerade und fehlt einem Gerät nur mehr wenig zum Start, darf es trotzdem starten, und der Akku lädt mit weniger Leistung. Die Grenze stellst du unter „Einrichtung“ ein (Vorgabe 300 W, 0 schaltet es ab). Bei kleinen Geräten gilt höchstens die Hälfte ihrer Leistung.

## Probieren mit einem Schieberegler
Trag unter „Messwerte“ als Netzleistung einen Zahlen-Helfer (`input_number`) ein. Minus heißt Einspeisung. Der Wert gilt dann genau als Überschuss, PV und Akku zählen nicht mit: −3000 schaltet Geräte bis zusammen 3000 W ein, 0 schaltet sie wieder aus. Die Geräte schalten dabei wirklich. Die Statistik zählt in dieser Zeit nicht. Danach wieder den echten Sensor eintragen.

## Mit PV-Vorhersage
Freiwillig, unter „Messwerte“: der Sensor „Rest heute“ einer PV-Vorhersage in kWh und die Akkugröße. Wird der Akku heute ohnehin voll, dürfen die Geräte schon vor ihm laufen, statt dass später eingespeist wird.

- Das EMS vergleicht den Tag über, ob die Sonne hält, was vorhergesagt war, und rechnet entsprechend vorsichtig. Bis dahin geht der Akku vor.
- Die Geräte nutzen auch dann nur Strom, der gerade von der Sonne übrig ist, nie Strom aus Netz oder Akku.
- Reicht es nicht mehr für beides, weichen die Geräte dem Akku.
- Sind die Felder leer oder liefert die Vorhersage nichts, geht der Akku immer vor.

## Statistik und Langzeitspeicher
Das EMS löscht keine Tage. Die letzten 400 Tage sind mit jeder Stunde gespeichert, die letzten 31 zusätzlich alle fünf Minuten, ältere Tage bleiben als Tagessumme. So lassen sich auch Jahre vergleichen.

Fehlen Stunden, etwa nach einem Neustart oder einer Probe mit dem Schieberegler, holt sie das EMS aus den Aufzeichnungen von Home Assistant nach: beim Start, nach geänderten Messwerten und jede Nacht. Beim ersten Mal reicht das bis zu 400 Tage zurück, soweit Werte da sind. Frühere Kosten werden mit dem jetzigen Preis gerechnet, wenn es keinen aufgezeichneten Preis gibt.

Die Daten sind in jeder Sicherung von Home Assistant enthalten. Löschst du das EMS unter „Geräte und Dienste“, ist der Langzeitspeicher weg.

## Gut zu wissen
- Eigene Automatisierungen, die dasselbe Gerät schalten, vorher abschalten.
- Fehlen die Messwerte länger als zehn Minuten, gehen Geräte auf Automatik aus.
- Beendest du Home Assistant oder löschst du das EMS, gehen gesteuerte Geräte aus und die go-e auf Neutral. Steht die go-e auf „Aus“, bleibt sie gesperrt.
- Stürzt Home Assistant ab, bleibt alles, wie es zuletzt war. Thermostate und Schutzeinrichtungen müssen deshalb unabhängig vom EMS funktionieren.
