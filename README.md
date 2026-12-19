# Offline Atlas

A complete, zoomable map of your country that runs on your own computer or NAS and needs no internet, dressed up
like the multimedia atlases that used to come on a CD-ROM. Start one small container, open it in any browser on
your wifi, and keep finding your way when the connection is down.

<img src="https://raw.githubusercontent.com/ClermontDigital/OfflineAtlas/main/images/opening.png" alt="The opening screen: a spinning globe in space under a gold Offline Atlas title, with a Click to explore button" width="720">

<img src="https://raw.githubusercontent.com/ClermontDigital/OfflineAtlas/main/images/map.png" alt="The atlas showing Australia with each state in its own pastel colour, lettered and numbered grid squares around the edge, and bevelled buttons along the top" width="720">

## What it does

- **Every road, creek and building** in OpenStreetMap for the region you choose, down to street level.
- **Four maps.** The school atlas, an old chart in brown ink, a dark one for night, and satellite pictures if you
  want them.
- **Finder.** Type the name of a town, road, creek, homestead, bore, waterhole or hospital and go straight to it. The
  Australian index has about 169,000 places and 670,000 roads.
- **Grid squares.** Letters and numbers around the edge, like a printed atlas, so "we're in S7" works over a radio.
- **Measure** the distance between points in a straight line.
- **Print** any view as a page for the glovebox, with its grid squares, scale bar, key and date.
- **Latitude, longitude and scale** for wherever the pointer is.
- **A Home Assistant card** that shows your home, people and sensors on the map.
- **Light.** The server uses about 10 MB of memory. All of Australia is a 2.8 GB download, and the satellite pictures
  are optional.
- **Private.** The page never contacts anything but your own server. No accounts, no tracking, no keys.

It is a map to look at and search. It doesn't work out driving directions.

## The maps

<img src="https://raw.githubusercontent.com/ClermontDigital/OfflineAtlas/main/images/looks.png" alt="Sydney Harbour drawn four ways: the atlas in school-map colours, the old chart in brown ink on parchment, the dark night map, and the satellite picture with roads and names over it" width="720">

Choose one with the **Maps** button. The atlas, the old chart and the night map are the same data drawn in different
inks, so they take no extra room. The satellite map is a separate download that you switch on (see below).

## Print a page

<img src="https://raw.githubusercontent.com/ClermontDigital/OfflineAtlas/main/images/print.png" alt="A printed landscape page: a street map of Dubbo in a ruled frame with grid letters, a scale bar, the centre's latitude and longitude, the date and a key" width="720">

Move the map to what you want on paper and choose **Print**, or press Ctrl+P (Cmd+P on a Mac). You get one landscape
page, A4 or Letter, drawn again at about 300 dpi rather than copied from the screen. Pins and measured lines are
included. The night map prints in the atlas's colours to save ink. To keep a page as a file, choose "Save as PDF" as
the printer.

## Set it up

You need Docker with Compose, and enough disk space for your region. `update.sh` also uses Python 3, if it's there, to
read the road names out of the map for the Finder.

```sh
git clone https://github.com/ClermontDigital/OfflineAtlas.git
cd OfflineAtlas
cp .env.example .env      # change the region or port here if you want to
./update.sh               # downloads the map and the place names
docker compose up -d
```

Then open `http://<your server>:8095`.

Run `update.sh` before the first start: the server won't run without a map. If the download is interrupted, run it
again and it carries on.

### Add the satellite pictures

They're off to begin with. To add them, set `ATLAS_SATELLITE=yes` in `.env`, then:

```sh
./update.sh
docker compose restart
```

All of Australia is about 3.6 GB extra, and it's only ever downloaded once. The pictures come from the Sentinel-2
satellites and show about 17 m in each pixel: you can make out paddocks, dams, creeks and clearings, but not houses.
Roads and place names are drawn over the top. To remove them, delete `data/satellite.versatiles`, set the option back
to `no` and restart.

### Another country or region

Set both of these in `.env` before running `update.sh`:

| Setting | What to put |
| --- | --- |
| `ATLAS_REGION` | A folder on [download.geofabrik.de](https://download.geofabrik.de) whose page lists a "vector tile package", such as `europe/ireland-and-northern-ireland` |
| `ATLAS_COUNTRY` | The two-letter [GeoNames](https://download.geonames.org/export/dump/) country code, such as `IE` |

Then edit `web/atlas.config.json`: the region's name as it appears in `web/world.json`, its edges as
`[west, south, east, north]`, and how many degrees wide each grid square is. Delete everything inside `features` in
`web/states.json`, or replace it with your own states or counties, because the coloured shapes that come with the
atlas are Australia's.

Names are drawn in Latin, Greek and Cyrillic letters. Other scripts need more fonts in `web/glyphs`.

### Keep it up to date

`update.sh` only downloads again when its files are more than 90 days old, so it's safe to run on a schedule:

```
15 2 * * 0  cd /path/to/OfflineAtlas && ./update.sh && docker compose restart
```

To update the atlas itself, run `git pull`, then `./update.sh` and `docker compose up -d --force-recreate`. `update.sh`
asks GitHub for the newest version number and tells you if yours is older. The page itself never asks.

The container's version is pinned, so the atlas you tested is the one you'll have when you need it.

### Update a copy that has no internet

Each copy shows its version and the date of its map on the opening screen, in the **Key** and on every printed page,
so you can tell which of two copies is newer. To bring an old one up to date:

1. On the newer one, copy the whole `OfflineAtlas` folder to a USB drive. Format the drive as exFAT or ext4:
   FAT32 can't hold a file over 4 GB, and some maps are bigger than that.
2. On the older one, run `docker compose down`, copy the folder over the top, and run `docker compose up -d`.

If the container image isn't on that computer yet, save it to the drive too with
`docker save versatiles/versatiles:v5.18.1-alpine -o versatiles.tar`, and load it with `docker load -i versatiles.tar`.

## On a Home Assistant dashboard

<img src="https://raw.githubusercontent.com/ClermontDigital/OfflineAtlas/main/images/card.png" alt="The card on a dashboard: a street map in the atlas frame with a green Home pin and a blue pin for a person" width="520">

1. In HACS, open the menu (top right), choose **Custom repositories**, and add
   `https://github.com/ClermontDigital/OfflineAtlas` with the type **Dashboard**.
2. Find **Offline Atlas** in HACS and download it.
3. Edit a dashboard, choose **Add card**, search for **Offline Atlas**, and enter your atlas's address.

Without HACS, copy `dist/offline-atlas-card.js` into `config/www` and add `/local/offline-atlas-card.js` as a
JavaScript module under **Settings > Dashboards > Resources**.

```yaml
type: custom:offline-atlas-card
url: http://192.168.1.10:8095
title: Where everyone is
zoom: 11
entities:
  - zone.home
  - person.alex
  - entity: device_tracker.ute
    name: Ute
    color: gold
```

| Option | What it does |
| --- | --- |
| `url` | Where the atlas runs. Required. |
| `entities` | Anything with a latitude and longitude. The map opens on the first one. Each can have its own `name` and `color` (`red`, `blue`, `green` or `gold`). |
| `zoom` | How close to start, from 2 (the whole country) to 18 (one house). Default 11. |
| `look` | Which map: `atlas`, `chart`, `night` or `satellite`. Default `atlas`. |
| `follow` | Keep the first one in the middle as it moves. Default off. |
| `height` | Height in pixels. Default 480. |
| `title` | A heading above the map. |
| `start_action` | If you keep the container off until it's needed, the action that starts it. The card shows a **Start the atlas** button when nothing answers. |

The card works when you open Home Assistant at its home address (`http://`). Over `https`, such as through Nabu
Casa, browsers won't show an `http` page inside it, so the card offers a link instead. Putting the atlas behind your
own https proxy fixes that.

## Safety

There is no login, so keep the atlas on your home network rather than putting it on the internet. The map is made by
volunteers and can be wrong or out of date. Don't rely on it alone where a mistake could hurt someone.

## Credits

The map is © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the ODbL, and
packaged by [Geofabrik](https://download.geofabrik.de). Place names come from [GeoNames](https://www.geonames.org)
(CC BY 4.0). The world and state outlines are from [Natural Earth](https://www.naturalearthdata.com). The atlas is
served by [VersaTiles](https://versatiles.org), which also prepares the satellite pictures (CC BY 4.0, from
Sentinel-2, containing modified Copernicus Sentinel data, and NASA Blue Marble), and drawn by [MapLibre GL JS](https://maplibre.org). See
[NOTICE](NOTICE) for the licences.

## Licence

[Apache 2.0](LICENSE). The map data and bundled fonts and libraries keep their own licences.
