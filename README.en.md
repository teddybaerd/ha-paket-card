<p align="center"><img src="images/icon.svg" alt="Paket Card" width="120"></p>

# Paket Card

[🇩🇪 Deutsch](README.md) · 🇬🇧 English

Home Assistant dashboard card for parcel tracking (DHL, Hermes, Amazon and other carriers that provide "Incoming parcels" / "Delivered parcels" sensors). One card per carrier, styled like the [BfS Strahlung Card](https://github.com/teddybaerd/ha-bfs-strahlung-card) and the [DWD Brandgefahr Card](https://github.com/teddybaerd/ha-dwd-brandgefahr-card).

Created with the help of Claude (Anthropic).

<p align="center"><img src="images/screenshot.png" alt="Paket Card: DHL und Amazon" width="360"></p>

## Features

- Dark banner with icon, title, subtitle (count, next delivery), status pill and refresh button
- Striped bar in the colour of the most important parcel status
- Parcel tiles with status badge and progress band (Registered → In transit → Out for delivery → Delivered)
- Time window, stops until delivery (DHL, Amazon), pickup point, tracking link
- Collapsible "Recently delivered" list, with delivery photo for Amazon
- Announced letters with envelope photo (DHL Germany, integration 2.2.0+, letter announcement must be active), collapsed and only shown when letters are announced
- On narrow cards (phone) the pill moves below the subtitle
- Visual editor: choose the carrier, show or hide individual parts

## Requirements

An integration that provides these sensors per carrier (attribute `parcels` containing the parcels):

- `sensor.<carrier>_incoming_parcels` (required)
- `sensor.<carrier>_delivered_parcels` (optional)
- `sensor.<carrier>_last_update` (optional)
- `button.<carrier>_refresh` (optional)

The optional entities are detected automatically, independent of the language: the card looks them up on the same device via the entity's technical key (`incoming_parcels`, `delivered_parcels`, `last_update`, `refresh`) and falls back to the name suffix (German or English).

### Compatibility

The card should work with all integrations listed at [ha-parcel-integrations](https://ha-parcel-integrations.github.io/carriers/), because they share the same parcel contract (same status values and parcel fields). The "Incoming parcels" sensor of the Parcel Aggregator can be used as well, without the extra details from `raw` (e.g. stops). Those extras are currently only available for DHL and Amazon.

Note: the card's interface texts are currently in German.

## Installation

[![Open your Home Assistant instance and show the repository in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=teddybaerd&repository=ha-paket-card&category=plugin)

Add via the Marketplace or HACS as a custom repository (category "Dashboard"): `teddybaerd/ha-paket-card`.

## Configuration

Add the "Paket Card" in the dashboard editor, or via YAML:

```yaml
type: custom:ha-paket-card
title: Amazon
entity: sensor.amazon_amazon_de_incoming_parcels
```

| Option | Default | Description |
|---|---|---|
| `entity` | – | "Incoming parcels" sensor (required) |
| `title` | `Pakete` | Title in the banner |
| `delivered_entity` | automatic | "Delivered parcels" sensor |
| `updated_entity` | automatic | "Last update" sensor |
| `refresh_entity` | automatic | "Refresh" button |
| `letters_entity` | automatic | "Announced letters" sensor (DHL Germany) |
| `show_pill` | `true` | Status pill (only visible when something is in transit) |
| `show_refresh` | `true` | Refresh button |
| `show_progress` | `true` | Progress band |
| `show_times` | `true` | Time window and stops |
| `show_pickup` | `true` | Pickup point |
| `show_link` | `true` | Tracking link and number |
| `show_carrier` | `true` | Shipping carrier badge (e.g. DPD for Amazon) |
| `show_sender` | `true` | Sender/seller as the tile title with the contents below; off = contents as the title |
| `show_raw_status` | `true` | Original status text from the carrier |
| `show_updated` | `true` | "Updated" line |
| `show_photo` | `true` | Delivery photo in "Recently delivered" |
| `show_letters` | `true` | Announced letters |
| `delivered_history` | `collapsed` | `show`, `collapsed` or `hidden` |
| `delivered_count` | `0` | Number of delivered parcels shown (0 = all) |

## License

MIT
