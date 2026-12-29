# Changelog

## 1.8.0 (29 December 2026)

- **Maps on a phone, away from the server.** In **Maps**, **Save the map on screen** keeps that area on the phone or
  tablet, down to street level, with the whole region at a distance around it. Away from the server the atlas opens
  from what's saved, with no signal needed. Save as many areas as you like; each can be shown, updated or removed
- Boat directions work on saved maps. The Finder's place names come along if you tick them. Road directions,
  satellite pictures, road names and street numbers stay on the server
- **A secure address for the atlas**, which phones need before they'll keep anything: `ATLAS_HTTPS=yes` and
  `https` in `COMPOSE_PROFILES`. It needs no internet. `https.sh` makes the atlas its own certificate, which can only
  vouch for home and office network addresses, never a public website, and a small Caddy container answers on
  port 8443. Each device is told once to
  trust it: `trust.html` on the atlas walks through it for iPhone, Android, Mac and Windows
- The atlas can go on a phone's Home Screen as an app
- **The Home Assistant card works when Home Assistant is open over `https`.** Give the card the secure address as
  `secure_url` and it uses that one there, and `url` the rest of the time. Without it, the card's message now says
  what to add
- When the secure atlas doesn't answer, the card no longer says it isn't running: it says the atlas is off or this
  device hasn't been told to trust its certificate, with a button to the steps
- Nothing changes for a copy that doesn't switch this on, or for the Mac and Windows app, which already has all its
  maps
- 30 December: the Mac and Windows downloads moved to their own [app downloads page](https://github.com/ClermontDigital/OfflineAtlas/releases/tag/app).
  Attached to the version's release, they stopped Home Assistant updating the card (it downloads every file on the
  release and stops at 100 MB)

## 1.7.0 (28 December 2026)

Suggested by Ricky, who was told by a Christmas lights cruise operator that "Google Maps for the water" doesn't
exist for places with heaps of canals. Thanks, Ricky.

- **Directions by boat**, anywhere the map has water: canals, rivers, harbours, lakes and the open coast. Choose
  **Boat** in Directions and the way is drawn along the water, with each change of heading listed by compass point,
  the distance in kilometres and nautical miles, and the time at the speed you pick (4 to 30 knots)
- It needs nothing extra. The page works the way out itself from the map you already have, so it's there on every
  copy, with or without the road directions, in the app and on a Home Assistant dashboard, and it covers the whole
  region the map does
- It's a guide to which way the water goes, not for navigation. It knows where the map shows water and nothing else:
  not depth, tides, bridge heights, locks, weirs, speed limits or closed waters
- A stop on land, such as a suburb's name, starts from the nearest water within about a kilometre that a boat can
  leave, so ponds and pools nearby don't get in the way
- Without the road network, Directions now opens with Boat and says how to add the rest, instead of being switched off

## 1.6.0 (22 December 2026)

- An app for a Mac (Apple silicon, macOS 15 or later) or a Windows PC (64-bit Windows 10 or 11), for Australia. It
  runs the map and directions on that computer alone, with no server or Docker, and downloads its maps the first time
  it opens: the map, and as many of the extras (directions, street numbers, satellite pictures) as you tick.
  **Download and Update Maps** in the menu keeps them up to date. The installers are on each release, built by a new
  workflow, and the README says how to install them
- In the app, the page's messages about directions and new versions say what to do in the app
## 1.5.0 (21 December 2026)

- Directions: car, walking and bike routes between two places or more, worked out on your own server by Valhalla. Type
  a town, road, place or address, or click the map. A car trip usually offers one or two other ways to go, every turn
  is listed with its distance, and you can keep off dirt roads. It's an optional extra: set `ATLAS_ROUTES=yes` and
  `COMPOSE_PROFILES=routes` in `.env`, run `update.sh`, then `docker compose up -d`. The road network for Australia is
  published as its own download, and `routes.py` makes one for anywhere else
- Print has its own panel, with A4 or Letter and three ways out: **Print**, **Save as PDF** and **Save as image**
- A printed route fits the whole trip on the map page, and its directions follow on the pages after it, turn by turn
- The **Key** shows the date of the road network, and so do printed pages with a route

## 1.4.2 (20 December 2026)

- A printed page for an address has the town in its title
- New pictures in the README

## 1.4.1 (20 December 2026)

- Street numbers and satellite pictures show up as soon as you add them. A browser that had opened the atlas before
  could go on leaving them out for up to four weeks

## 1.4.0 (20 December 2026)

- Street numbers on the map, and full addresses in the Finder: "120 Talbragar St Dubbo", with units, lots and ranges. When
  a number isn't listed, it offers the closest one on that street. It's an optional extra for Australia, with 10.5
  million numbers from G-NAF, the national address file: set `ATLAS_NUMBERS=yes` in `.env` and run `update.sh`
- Every copy says which release of the address file it has, in the Key and on printed pages. `update.sh` fetches a newer
  set when one is published, and the Key says when a newer address file is out
- Anywhere else, or with that switched off, the map draws the street numbers that are in OpenStreetMap
- On a phone, a long message under the map no longer makes the page wider than the screen

## 1.3.2 (20 December 2026)

- `update.sh` carries on from where it stopped when the connection drops or stalls partway through a big download,
  instead of starting that run again or giving up

## 1.3.1 (20 December 2026)

- The Finder opens quickly on a small NAS. The server was squeezing the place list as small as it could for every
  browser, which could leave the Finder stuck on "Opening the index." To get this on a copy you already have, update
  the files and restart the container

## 1.3.0 (19 December 2026)

- A compass rose on the map and on printed pages, in the colours of whichever map you're using

## 1.2.0 (19 December 2026)

- The Finder knows road, street and lane names, and says which town each one is near. Short forms such as "george st"
  work, and so does adding the town: "pitt st dubbo"

## 1.1.0 (19 December 2026)

- Every copy shows its version and the date of its map, place names and satellite pictures: on the opening screen, in
  the Key and on printed pages
- `update.sh` says when a newer Offline Atlas is out
- How to update a copy that has no internet, from a USB drive

## 1.0.0 (19 December 2026)

First release.

- The atlas: a spinning globe opening, states in their own colours, street-level detail from OpenStreetMap, lettered
  grid squares, a Finder for place names, distance measuring and a key
- Four maps to choose from: the atlas, an old chart, a dark one for night, and satellite pictures as an optional
  download
- Print any view as a landscape page with its grid squares, scale bar, key and date
- `update.sh` downloads the map and the place names, carries on after an interruption and checks what it got
- A Home Assistant dashboard card with pins for your home, people and sensors
