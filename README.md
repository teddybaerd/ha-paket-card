<p align="center"><img src="images/icon.svg" alt="Paket Card" width="120"></p>

# Paket Card

🇩🇪 Deutsch · [🇬🇧 English](README.en.md)

Home-Assistant-Dashboardkarte für die Paketverfolgung (DHL, Hermes, Amazon und weitere Dienste mit Sensoren „Eingehende Pakete“ / „Zugestellte Pakete“). Pro Paketdienst eine Karte, im Stil der [BfS Strahlung Card](https://github.com/teddybaerd/ha-bfs-strahlung-card) und der [DWD Brandgefahr Card](https://github.com/teddybaerd/ha-dwd-brandgefahr-card).

Entstanden mit Unterstützung von Claude (Anthropic).

<p align="center"><img src="images/screenshot.png" alt="Paket Card: DHL und Amazon" width="360"></p>

## Funktionen

- Dunkler Banner mit Symbol, Titel, Untertitel (Anzahl, nächste Zustellung), Statuspille und Aktualisieren-Button
- Gestreifter Balken in der Farbe des wichtigsten Paketstatus
- Paketkacheln mit Statusmarke und Fortschrittsband (Angekündigt → Unterwegs → Zustellung → Zugestellt)
- Zeitfenster, Stopps bis zur Zustellung (DHL, Amazon), Abholstelle, Tracking-Link
- Einklappbare Liste „Zuletzt zugestellt“, bei Amazon mit Zustellfoto
- Angekündigte Briefe mit Umschlagfoto (DHL Deutschland ab Integration 2.2.0, Briefankündigung muss aktiv sein), eingeklappt und nur sichtbar, wenn Briefe angekündigt sind
- Auf schmalen Karten (Handy) rutscht die Pille unter den Untertitel
- Visueller Editor: Paketdienst wählen, Bestandteile ein- und ausblenden

## Voraussetzungen

Eine Integration, die je Paketdienst diese Sensoren liefert (Attribut `parcels` mit den Paketen):

- `sensor.<dienst>_eingehende_pakete` (erforderlich)
- `sensor.<dienst>_zugestellte_pakete` (optional)
- `sensor.<dienst>_letzte_erfolgreiche_aktualisierung` (optional)
- `button.<dienst>_aktualisieren` (optional)

Die optionalen Entitäten werden automatisch erkannt, unabhängig von der Sprache: Die Karte sucht sie am selben Gerät über den technischen Schlüssel der Entität (`incoming_parcels`, `delivered_parcels`, `last_update`, `refresh`) und greift sonst auf die Namensendung (deutsch oder englisch) zurück.

Die Karte arbeitet mit allen Integrationen aus [ha-parcel-integrations](https://ha-parcel-integrations.github.io/carriers/), da diese denselben Parcel-Vertrag nutzen (gleiche Statuswerte und Paketfelder). Auch der Sensor „Eingehende Pakete“ des Parcel Aggregators lässt sich verwenden, dann ohne die Zusatzangaben aus `raw` (z. B. Stopps).

## Installation

[![Open your Home Assistant instance and show the repository in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=teddybaerd&repository=ha-paket-card&category=plugin)

Über den Marketplace bzw. HACS als benutzerdefiniertes Repository (Kategorie „Dashboard“) hinzufügen: `teddybaerd/ha-paket-card`.

## Konfiguration

Im Dashboard-Editor die Karte „Paket Card“ hinzufügen, oder per YAML:

```yaml
type: custom:ha-paket-card
title: Amazon
entity: sensor.amazon_amazon_de_eingehende_pakete
```

| Option | Standard | Beschreibung |
|---|---|---|
| `entity` | – | Sensor „Eingehende Pakete“ (erforderlich) |
| `title` | `Pakete` | Titel im Banner |
| `delivered_entity` | automatisch | Sensor „Zugestellte Pakete“ |
| `updated_entity` | automatisch | Sensor „Letzte Aktualisierung“ |
| `refresh_entity` | automatisch | Button „Aktualisieren“ |
| `letters_entity` | automatisch | Sensor „Angekündigte Briefe“ (DHL Deutschland) |
| `show_pill` | `true` | Statuspille (nur sichtbar, wenn etwas unterwegs ist) |
| `show_refresh` | `true` | Aktualisieren-Button |
| `show_progress` | `true` | Fortschrittsband |
| `show_times` | `true` | Zeitfenster und Stopps |
| `show_pickup` | `true` | Abholstelle |
| `show_link` | `true` | Tracking-Link und -Nummer |
| `show_carrier` | `true` | Versanddienst-Marke (z. B. DPD bei Amazon) |
| `show_sender` | `true` | Absender bzw. Verkäufer als Titel der Kachel, der Inhalt steht darunter; aus = Inhalt als Titel |
| `show_raw_status` | `true` | Original-Statustext des Dienstes |
| `show_updated` | `true` | Zeile „Aktualisiert“ |
| `show_photo` | `true` | Zustellfoto in „Zuletzt zugestellt“ |
| `show_letters` | `true` | Angekündigte Briefe |
| `delivered_history` | `collapsed` | `show`, `collapsed` oder `hidden` |
| `delivered_count` | `0` | Anzahl angezeigter zugestellter Pakete (0 = alle) |

## Lizenz

MIT
