# tide-checker

T!DE WATCHER is a tide and fishing companion for the US coast, as a website and an iPhone app. Search a beach, town or zip code, use your location, or pick a station on the map to see the tide now, a chart you can drag through, the week ahead, wind and waves, sun and moon, and the better times to fish. Saved spots stay on the device.

What's built, how it was checked, and data limits: [docs/CHECKLIST.md](docs/CHECKLIST.md)

- Tide predictions: [NOAA Tides & Currents](https://tidesandcurrents.noaa.gov/) API (free, no key)
- Place search: [OpenStreetMap Nominatim](https://nominatim.org/)
- Weather and waves: [Open-Meteo](https://open-meteo.com/) (free for non-commercial use)
- Warnings: [National Weather Service](https://www.weather.gov/)
- Website map: [Leaflet](https://leafletjs.com/) with USGS tiles
- Hosting: GitHub Pages, serving the root of the `main` branch (`index.html`, `css/`, `js/`, `vendor/`). No build step.

Predictions are astronomical only; wind, storms and river flow can change real water levels. Not for navigation.
