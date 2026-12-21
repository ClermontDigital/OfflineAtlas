# Changelog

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
