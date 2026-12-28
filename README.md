# Offline Atlas

<a href="https://github.com/ClermontDigital/OfflineAtlas/releases/latest/download/Offline-Atlas-mac-arm64.dmg"><img src="https://raw.githubusercontent.com/ClermontDigital/OfflineAtlas/main/images/download-mac.png" alt="Download for Mac: Apple silicon, macOS 15 or later" width="380"></a>
<a href="https://github.com/ClermontDigital/OfflineAtlas/releases/latest/download/Offline-Atlas-Setup-win-x64.exe"><img src="https://raw.githubusercontent.com/ClermontDigital/OfflineAtlas/main/images/download-windows.png" alt="Download for Windows: 64-bit Windows 10 or 11" width="380"></a>

The newest app for a Mac or a Windows PC, for Australia. It downloads its own maps the first time it opens. See
[how to install it](#on-a-mac-or-a-windows-pc), including what to click when Windows warns about it, or
[every version](https://github.com/ClermontDigital/OfflineAtlas/releases).

A complete, zoomable map of your country that runs on your own computer or NAS and needs no internet, dressed up
like the multimedia atlases that used to come on a CD-ROM. Install the app on a Mac or a Windows PC, or start one
small container and open it in any browser on your wifi, and keep finding your way when the connection is down.

<img src="https://raw.githubusercontent.com/ClermontDigital/OfflineAtlas/main/images/opening.png" alt="The opening screen: a spinning globe in space under a gold Offline Atlas title, with a Click to explore button" width="720">

<img src="https://raw.githubusercontent.com/ClermontDigital/OfflineAtlas/main/images/map.png" alt="The atlas showing Australia with each state in its own pastel colour, lettered and numbered grid squares around the edge, and bevelled buttons along the top" width="720">

## What it does

- **Every road, creek and building** in OpenStreetMap for the region you choose, down to street level.
- **Four maps.** The school atlas, an old chart in brown ink, a dark one for night, and satellite pictures if you
  want them.
- **Finder.** Type the name of a town, road, creek, homestead, bore, waterhole or hospital and go straight to it. The
  Australian index has about 169,000 places and 670,000 roads.
- **Street numbers.** For Australia, an optional extra puts 10.5 million street numbers on the map and lets the Finder
  take a full address, such as "120 Talbragar St Dubbo".
- **Grid squares.** Letters and numbers around the edge, like a printed atlas, so "we're in S7" works over a radio.
- **Directions.** Car, walking and bike routes between two places or more, with every turn spelt out. An optional
  extra that works things out on your own server, with nothing sent anywhere.
- **Directions by boat.** The way along the water between two places or more: canals, rivers, harbours and the
  coast. Built in, with nothing extra to download.
- **On a phone, away from the server.** Save the part of the map you're heading into on a phone or tablet, and
  it opens with no server and no signal.
- **Measure** the distance between points in a straight line.
- **Print** any view as a page for the glovebox, with its grid squares, scale bar, key and date, and a route's
  directions on the pages after it. Or save it as a PDF or an image.
- **Latitude, longitude and scale** for wherever the pointer is.
- **An app for a Mac or a Windows PC**, for Australia, that downloads its own maps. No server or Docker needed.
- **A Home Assistant card** that shows your home, people and sensors on the map.
- **Light.** The server uses about 10 MB of memory. All of Australia is a 2.8 GB download, and the satellite pictures
  and street numbers are optional.
- **Private.** The page never contacts anything but your own server. No accounts, no tracking, no keys.

## The maps

<img src="https://raw.githubusercontent.com/ClermontDigital/OfflineAtlas/main/images/looks.png" alt="Sydney Harbour drawn four ways: the atlas in school-map colours, the old chart in brown ink on parchment, the dark night map, and the satellite picture with roads and names over it" width="720">

Choose one with the **Maps** button. The atlas, the old chart and the night map are the same data drawn in different
inks, so they take no extra room. The satellite map is a separate download that you switch on (see below).

## Directions

<img src="https://raw.githubusercontent.com/ClermontDigital/OfflineAtlas/main/images/directions.png" alt="The Directions panel beside the map: a car route from Dubbo to Orange drawn in magenta, a second way in grey, and the turns listed with their distances" width="720">

Choose **Directions**, then type where you're starting from and where you're going: a town, a road, a place or, with
street numbers switched on, an address. You can also click in a box and then click the map. Pick **Car**, **Walk** or
**Bike**, and the route is drawn straight away with every turn listed underneath. Click a turn to see it on the map.

- A car trip usually comes with one or two other ways to go. Click one in the list, or its grey line on the map, to
  take it instead.
- **Add a stop** puts a place in between, and **Swap** turns the trip around.
- **Keep off dirt roads** leaves out unsealed roads where there's another way. Bike routes keep off rough tracks too.

It's an optional extra (see below). The routes come from OpenStreetMap's roads, so they don't know about traffic,
roadworks, floods or locked gates, and the page can't follow where you are as you go. Check the signs on the way.

### By boat

<img src="https://raw.githubusercontent.com/ClermontDigital/OfflineAtlas/main/images/boat.png" alt="The Directions panel with Boat chosen: a route across Sydney Harbour from Circular Quay to Manly drawn in magenta along the water, with the headings listed by compass point" width="720">

Pick **Boat** and the route follows the water instead of the roads: along canals and rivers, across harbours and
lakes, and around the coast. Put each end on the water or near it, by typing a place or clicking the map. The list
gives each change of heading by compass point ("Turn to the south-east") with the distance from the start, and the
total in kilometres and nautical miles. Choose a **Speed** from 4 to 30 knots for the time it would take.

Boat directions are built in. They need no download and no second container, because the page works them out itself
from the water on the map you already have, so they cover everywhere the map does. A short trip through canals takes
about a second; right around the coast, a few seconds.

**It is a guide to which way the water goes, not for navigation.** The atlas knows where the map shows water and
nothing else. It doesn't know how deep the water is, what fits under a bridge, the tides, bars, locks, weirs, speed
limits, or waters that are closed or private. Use a chart and the local rules for anything that matters.

- Where the map shows a dam, the route stops at it. It doesn't know about weirs and locks, so on a river it can draw a
  line straight through one.
- A winding river can be followed between places up to about 100 km apart in a straight line. Further than that,
  **Add a stop** along the way.
- A stop on land, such as a suburb or a wharf's street address, starts from the nearest water within about a
  kilometre that a boat can leave. Ponds, pools and small basins shut off from the rest are passed over.
- If it says no water joins the two ends, one of them may be on a lake, or in a big marina behind a lock.

Thanks to Ricky for the idea: "Google Maps for the water", for places with heaps of canals.


<img src="https://raw.githubusercontent.com/ClermontDigital/OfflineAtlas/main/images/print.png" alt="A printed landscape page headed 120 Talbragar Street, Dubbo: a pin on the building, street numbers around it, a ruled frame with grid letters, a scale bar, a compass, the date and a key" width="720">

Move the map to what you want on paper and choose **Print**. Pick A4 or Letter, then:

- **Print** sends it to a printer. Ctrl+P (Cmd+P on a Mac) does the same straight away.
- **Save as PDF** keeps it as a file you can print later or send to someone.
- **Save as image** keeps it as a picture, one for each page.

You get a landscape page drawn again at about 300 dpi rather than copied from the screen, with pins and measured
lines. With a route, the whole route is fitted on the page (untick **Fit the whole route on the page** to print just
what you're looking at), and the directions follow on the next pages, turn by turn, with the distance at each one.
The night map prints in the atlas's colours to save ink.

## On a phone, away from the server

<img src="images/phone.png" alt="A phone with a saved area in the Maps panel, and the same map open with the server out of reach" width="560">

A phone or tablet can keep parts of the map in its browser, for when it's out of reach of the server: out bush, in
the car, or anywhere the house wifi isn't.

1. Open the atlas at its secure address on the phone (see [Add the secure address](#add-the-secure-address) for the
   one-off set-up).
2. Choose **Maps**, move the map to where you're going, and choose **Save the map on screen**. It says how big that
   is before it starts. A town and its district is usually 2 to 60 MB.
3. Tick **With place names for the Finder** to take the Finder's 169,000 places along too, about 9 MB.

Save as many areas as you like. Each is listed under **On this device** with **Show**, **Update** and **Remove**, and
drawn on the map as a dashed outline. Away from the server the atlas opens from what's saved: the saved areas down to
street level, and the whole region when you zoom out, so you can still see where the highways and towns are. Close in
on a place that isn't saved, the map is blank and says so.

- **On an iPhone or iPad**, put the secure atlas on your Home Screen (the Share button, then **Add to Home Screen**),
  open it from there and save your maps there. Safari clears what a website has saved after a week without a visit;
  a Home Screen app keeps it.
- **What comes along:** the map with its grid and Key, Measure, Print, boat directions, and the place names if
  you ticked them.
- **What stays on the server:** road directions, satellite pictures, and road names and street numbers in the Finder.
- An area can be up to about 150 km across. For more, save several.
- After the server gets a newer map, **Update** on a saved area fetches it again.
- A browser can clear saved maps when the device runs short of room, and always does in a private window.

## On a Mac or a Windows PC

The atlas also comes as an app for one computer, with no server or Docker. It does everything the server does,
directions included, and downloads its maps the first time it opens. The app is made for Australia: for anywhere else,
[set up the server](#set-it-up).

You need:

- a Mac with Apple silicon (M1 or later) and macOS 15 Sequoia or later, or a PC with 64-bit Windows 10 or 11
- about 5 GB free for the map, directions and street numbers, or 9 GB with the satellite pictures

Download the [Mac app](https://github.com/ClermontDigital/OfflineAtlas/releases/latest/download/Offline-Atlas-mac-arm64.dmg) or the
[Windows installer](https://github.com/ClermontDigital/OfflineAtlas/releases/latest/download/Offline-Atlas-Setup-win-x64.exe). They're also on the
[newest release](https://github.com/ClermontDigital/OfflineAtlas/releases/latest), under **Assets**, with a `.zip` of the
Mac app.

### Install it on a Mac

1. Download `Offline-Atlas-mac-arm64.dmg`.
2. Open it and drag **Offline Atlas** into **Applications**.
3. Open it from Applications or Launchpad.

The Mac app on the releases is signed with a Developer ID and notarised by Apple, so it opens like any other app. If
macOS says Apple "could not verify" it, it wasn't notarised (a copy you built yourself, or one from a fork):

1. Click **Done**, not Move to Bin.
2. Open **System Settings**, then **Privacy & Security**. Scroll down to "Offline Atlas was blocked" and click
   **Open Anyway**, then type your password.

Or do it in Terminal: `xattr -dr com.apple.quarantine "/Applications/Offline Atlas.app"`. Right-click and Open no
longer gets past the warning on macOS 15.

### Install it on Windows

1. Download `Offline-Atlas-Setup-win-x64.exe`. If Edge says it isn't commonly downloaded, click **...**, then
   **Keep**, **Show more** and **Keep anyway**.
2. Open it. The Windows app isn't signed (a code-signing certificate costs hundreds of dollars a year), so Windows
   shows "Windows protected your PC". Click **More info**, then **Run anyway**.
3. Choose where to install it and click **Install**. It installs for you alone and doesn't need an administrator.

To check the download first, compare the SHA-256 shown beside it on the release page with the one from
`certutil -hashfile Offline-Atlas-Setup-win-x64.exe SHA256` in a Command Prompt. With **Smart App Control**
switched on (some Windows 11 PCs), Windows won't run an unsigned app at all; it's under Windows Security, App and
browser control.

### The first time it opens

It asks where to keep the maps and which extras you want, then downloads them: 2.8 GB for the map, 530 MB for
directions, 110 MB for street numbers and 3.6 GB for satellite pictures. If the download stops, open the app again and
it carries on. Then the atlas opens, and from then on it needs no internet at all.

The maps go in `~/Library/Application Support/Offline Atlas/data` on a Mac and in
`%LOCALAPPDATA%\Offline Atlas\data` on Windows, unless you choose another folder, such as one on an external drive.
**Show the Map Files** in the menu opens it.

### Keep the app up to date

**Download and Update Maps** in the menu (Cmd+U on a Mac, Ctrl+U on Windows) gets a newer map when yours is more than
90 days old, and a newer road network or set of street numbers whenever there is one. Tick or untick the extras there
too: unticking one deletes it.

When a newer version of the app is out, the **Key** says so, and **Help**, **Get the Newest Version** opens the
download. Install it over the top: your maps stay where they are.

### Uninstall it

- **Mac:** drag Offline Atlas from Applications to the Bin. To free the maps' space too, delete
  `~/Library/Application Support/Offline Atlas` (in Finder, **Go**, **Go to Folder**).
- **Windows:** **Settings**, **Apps**, **Installed apps**, then **Offline Atlas**, **Uninstall**. To free the maps'
  space too, delete `%LOCALAPPDATA%\Offline Atlas` and `%APPDATA%\Offline Atlas`.

### Build the app yourself

You need Node.js 22.12 or later, on the kind of computer the app is for: an Apple silicon Mac for the Mac app, 64-bit
Windows for the Windows app. Valhalla's Python package has no build for Intel Macs, so there's no Intel Mac app.

```sh
cd desktop
npm ci
npm run vendor     # Python with Valhalla, and VersaTiles, for this computer
npm start          # runs it from here
npm run dist       # makes the installer in desktop/dist
```

On a Mac, `npm run dist` signs the app with the Developer ID Application certificate in your keychain if there is one,
and notarises it too when `APPLE_API_KEY` (the path of an App Store Connect API key's .p8 file), `APPLE_API_KEY_ID` and
`APPLE_API_ISSUER` are set. Without a certificate, add `-- -c.mac.identity=-` to sign it ad hoc.

The **Desktop apps** workflow (`.github/workflows/desktop.yml`) builds both apps whenever a version is released, checks
them, and attaches the installers to the release. To have it sign and notarise the Mac app, run
`desktop/scripts/mac-signing-secrets.sh` once on a Mac with your Developer ID Application certificate: it puts the
certificate and an App Store Connect API key into the repository's secrets (`--help` says what it needs). Without
them, the Mac app is signed ad hoc and the steps above get it open.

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

### Add street numbers

<img src="https://raw.githubusercontent.com/ClermontDigital/OfflineAtlas/main/images/numbers.png" alt="A street map of Dubbo with street numbers on the buildings, and the Finder listing the address that was typed in" width="720">

These are for Australia only so far. Set `ATLAS_NUMBERS=yes` in `.env`, then:

```sh
./update.sh
docker compose up -d --force-recreate
```

It's a 110 MB download that takes up about 150 MB. Street numbers appear when you zoom in close, and the Finder takes
addresses, with units ("3/12 George St") and lots ("Lot 10 Peach Tree Road") too. On a big rural block the number is
usually somewhere near the middle, not at the gate.

The numbers come from G-NAF, the national address file, which has a new release every three months. Not every number is
in it. When one isn't, the Finder offers the closest one on that street and says so.

Without this extra, or in another country, the map draws whatever street numbers are in OpenStreetMap. Those are patchy:
good in some cities, and almost none in small towns.

### Add directions

They're off to begin with. To add them, set these two in `.env`:

```sh
ATLAS_ROUTES=yes
COMPOSE_PROFILES=routes
```

Then:

```sh
./update.sh
docker compose up -d
```

`update.sh` downloads the road network for Australia, about 530 MB that takes up 1.4 GB once it's unpacked.
`docker compose` then starts a second container beside the map: [Valhalla](https://github.com/valhalla/valhalla), which
works out the routes. It answers on port 8096 and uses up to 512 MB of memory (`ATLAS_ROUTES_MEMORY`), and more is
only used while it's working out a long trip. The browser asks it for each route, so port 8096 needs to be reachable
on your network as well as 8095. If you put the atlas behind a proxy, set `ATLAS_ROUTES_URL` to where the browser can
reach the routing container.

To take them away, set `ATLAS_ROUTES=no`, remove the `COMPOSE_PROFILES` line, run `docker compose down --remove-orphans`
and `docker compose up -d`, and delete `data/routes`.

### Add the secure address

Phones and tablets only let a website keep maps for later if it has a secure address (`https://`). The atlas can
give itself one with no internet: it makes its own certificate, and each device is told once to trust it. Set these
two in `.env` (with directions as well, `COMPOSE_PROFILES=routes,https`):

```sh
ATLAS_HTTPS=yes
COMPOSE_PROFILES=https
```

Then:

```sh
./update.sh
docker compose up -d
```

`update.sh` runs `https.sh`, which needs `openssl`. It makes the certificates in `https/` and says where the secure
atlas is, usually `https://<this computer>:8443`. `docker compose` starts a small third container,
[Caddy](https://caddyserver.com), which answers there and passes everything on to the map and the routing engine.

On each phone, tablet or computer, open `http://<this computer>:8095/trust.html` and follow its three steps: download
the certificate, tell the device to trust it, open the secure address. The Maps panel links to that page too.

- **The address.** With `ATLAS_HTTPS_NAMES` empty, `https.sh` uses the address the computer has when it runs, so it
  follows a change of address the next time `update.sh` runs and the container is restarted. To choose, list the
  ways people reach it, with commas and no spaces: `ATLAS_HTTPS_NAMES=192.168.1.20,atlas.local`. A fixed address or a
  name is better than one that moves: a browser keeps saved maps under the address they were saved from, so maps
  saved at the old address stay there, and the new address starts empty.
- **What the certificate can do.** It can only vouch for web addresses on a home or office network (`192.168.x.x`,
  `10.x.x.x` and the like, and names ending `.local` or `.home.arpa`) plus any other names you list, which `https.sh`
  spells out when it makes it. A device that trusts it won't accept it for a public website.
- **Keep `https/root.key` to yourself.** Anyone who has it can pretend to be your atlas, or another address on your
  network, to the devices that trust it. It stays on the server: it isn't in the page or in `data/`, and no container
  is given it. The Caddy container only gets a second certificate, for the atlas's own addresses.
- **Once a year, run `./https.sh` or `./update.sh`.** The certificate devices trust lasts ten years. The one the
  container answers with lasts a little over two, and running either script in its second year renews it. The
  container picks the new one up within a week by itself, or straight away with
  `docker compose up -d --force-recreate https`.
- **To be sure a device got the right certificate**, compare the fingerprint `https.sh` prints with the one the
  device shows in the certificate's details. The page that hands it out is plain `http`, so on a network you don't
  trust, check.
- `./https.sh --new` makes a fresh certificate and destroys the old key. Every device then has to trust the new one.
- Trusting the certificate is only needed to save or update maps. Once an area is saved, the device opens it with no
  server at all.

To take it away, set `ATLAS_HTTPS=no`, remove `https` from `COMPOSE_PROFILES`, run
`docker compose down --remove-orphans` and `docker compose up -d`, and remove "Offline Atlas" from each device's
trusted certificates.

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

Directions are only published for Australia. For anywhere else, make the road network yourself with
`python3 routes.py --region europe/ireland-and-northern-ireland --install` (the same region as `ATLAS_REGION`). It
needs Docker and Python 3, and about ten times the size of the region's download in free disk space while it works. All
of Australia takes about 20 minutes on a laptop, with a 1 GB download.

### Keep it up to date

`update.sh` only downloads again when its files are more than 90 days old, so it's safe to run on a schedule:

```
15 2 * * 0  cd /path/to/OfflineAtlas && ./update.sh && docker compose restart
```

To update the atlas itself, run `git pull`, then `./update.sh` and `docker compose up -d --force-recreate`. `update.sh`
asks GitHub for the newest version number and tells you if yours is older. The page itself never asks.

<img src="https://raw.githubusercontent.com/ClermontDigital/OfflineAtlas/main/images/key.png" alt="The Key open beside a street map. Under This copy it lists the atlas version, the date of the map, and street numbers from G-NAF, November 2026" width="720">

The street numbers and the road network are kept up to date separately, because each has its own releases. Each run of
`update.sh` looks for a newer road network and downloads it if there is one, and the **Key** says how old yours is.

For street numbers:

- The **Key** shows the release this copy was made from, such as "G-NAF, November 2026". So does every printed page.
- Each run of `update.sh` looks for a newer set and downloads it if there is one, whatever the age of the old one.
- It also checks which release of G-NAF is newest at [data.gov.au](https://data.gov.au/data/dataset/geocoded-national-address-file-g-naf).
  If that's newer than yours and no set has been made from it yet, the log and the **Key** both say so.

The container's version is pinned, so the atlas you tested is the one you'll have when you need it.

### Update a copy that has no internet

Each copy shows its version and the date of its map on the opening screen, in the **Key** and on every printed page,
so you can tell which of two copies is newer. The **Key** also has the dates of the extras. To bring an old one up to date:

1. On the newer one, copy the whole `OfflineAtlas` folder to a USB drive. Format the drive as exFAT or ext4:
   FAT32 can't hold a file over 4 GB, and some maps are bigger than that.
2. On the older one, run `docker compose down`, copy the folder over the top, and run `docker compose up -d`.

If the container image isn't on that computer yet, save it to the drive too with
`docker save versatiles/versatiles:v5.18.1-alpine -o versatiles.tar`, and load it with `docker load -i versatiles.tar`.
With directions, do the same for `ghcr.io/valhalla/valhalla:3.9.3`.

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
| `url` | Where the atlas runs. Required, unless you give `secure_url`. |
| `secure_url` | The atlas's secure address, like `https://192.168.1.10:8443`, if it has one. The card uses it when Home Assistant is open over `https`. |
| `entities` | Anything with a latitude and longitude. The map opens on the first one. Each can have its own `name` and `color` (`red`, `blue`, `green` or `gold`). |
| `zoom` | How close to start, from 2 (the whole country) to 18 (one house). Default 11. |
| `look` | Which map: `atlas`, `chart`, `night` or `satellite`. Default `atlas`. |
| `follow` | Keep the first one in the middle as it moves. Default off. |
| `height` | Height in pixels. Default 480. |
| `title` | A heading above the map. |
| `start_action` | If you keep the container off until it's needed, the action that starts it. The card shows a **Start the atlas** button when nothing answers. |

The card works when you open Home Assistant at its home address (`http://`). Over `https`, browsers won't show an
`http` page inside it, so the card offers a link instead. To have the map there too, switch on the atlas's secure
address (see [Add the secure address](#add-the-secure-address)) and give it to the card:

```yaml
url: http://192.168.1.10:8095
secure_url: https://192.168.1.10:8443
```

The card then uses `secure_url` whenever the dashboard is open over `https`, and `url` the rest of the time. Each
phone, tablet or computer has to be told once to trust the atlas's certificate. Until it has, the card says the
atlas isn't answering and offers **Trust the atlas on this device**, which opens the atlas's `trust.html` in a new
tab. The device still has to be on the same network as the atlas: through Nabu Casa away from home, the atlas is out
of reach.

## Safety

There is no login, so keep the atlas on your home network rather than putting it on the internet. The app only
answers the computer it's running on. The map is made by
volunteers and can be wrong or out of date. A road on the map can be closed, flooded, private or only fit for four-wheel
drives, and directions can send you down it. Don't rely on it alone where a mistake could hurt someone.

## Credits

The map is © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the ODbL, and
packaged by [Geofabrik](https://download.geofabrik.de). Place names come from [GeoNames](https://www.geonames.org)
(CC BY 4.0). Australian street numbers are from [G-NAF](https://data.gov.au/data/dataset/geocoded-national-address-file-g-naf)
© Geoscape Australia, licensed by the Commonwealth of Australia under the Open G-NAF End User Licence Agreement, which
doesn't allow making mailing lists from it. The world and state outlines are from [Natural Earth](https://www.naturalearthdata.com). The atlas is
served by [VersaTiles](https://versatiles.org), which also prepares the satellite pictures (CC BY 4.0, from
Sentinel-2, containing modified Copernicus Sentinel data, and NASA Blue Marble), and drawn by [MapLibre GL JS](https://maplibre.org).
Directions are worked out by [Valhalla](https://github.com/valhalla/valhalla) (MIT licence). Directions by boat were
Ricky's suggestion and are worked out by the atlas itself from OpenStreetMap's water. The app is built with
[Electron](https://www.electronjs.org) and carries [Python](https://www.python.org) from
[python-build-standalone](https://github.com/astral-sh/python-build-standalone). See
[NOTICE](NOTICE) for the licences.

## Making a new set of street numbers

This is for whoever looks after this repository, once a quarter. `python3 addresses.py --check` says which release of
G-NAF is newest. `python3 addresses.py` downloads it (1.7 GB) and builds the set into `data/addresses` in a few minutes,
with nothing to install. Then publish it as a pre-release, so it isn't taken for a new version of the atlas:

```sh
gh release create numbers-au-2026-11 --prerelease --latest=false \
  --title "Street numbers, G-NAF November 2026" --notes-file data/addresses/pack/ABOUT-THE-NUMBERS.txt \
  data/addresses/numbers-au.tar.gz data/addresses/numbers-au.tar.gz.sha256
```

The tag's year and month must be the release of G-NAF it was made from: that's how every copy knows whether it's behind.

## Making a new road network

Also for whoever looks after this repository, every few months. `python3 routes.py` downloads the newest OpenStreetMap
data for Australia from Geofabrik and builds the road network into `data/routes-build` with Valhalla, which takes
about 20 minutes. Publish it as a pre-release too, with the year and month of the map data it was made from:

```sh
gh release create routes-australia-2026-12 --prerelease --latest=false \
  --title "Road network, Australia, December 2026" --notes-file data/routes-build/ABOUT-THE-ROUTES.txt \
  data/routes-build/routes-australia.tar.gz data/routes-build/routes-australia.tar.gz.sha256
```

Every copy with directions switched on picks it up the next time `update.sh` runs. Build it with the same version of
Valhalla that `docker-compose.yml` runs, because the road network is tied to it.

## Licence

[Apache 2.0](LICENSE). The map data and bundled fonts and libraries keep their own licences.
