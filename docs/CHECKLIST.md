# T!DE WATCHER development checklist

Version 1.1 (build 5). Checked means built and tested; how it was tested is noted below.

## Tides
- [x] Chart you can press, hold and drag for the height at any time, with haptic ticks
- [x] Live height, rising or falling, and a countdown to the next high or low
- [x] "Today" and every time shown in the spot's own time zone, including daylight saving changes
- [x] Measured water level next to the prediction, where the station has a gauge
- [x] Swipe or tap between days; swipe from the left edge to go back

## Places
- [x] Favorite stations and your own named fishing spots (kept on the device)
- [x] Nearest stations by GPS, worked out on the device
- [x] Map of all NOAA tide stations (Apple Maps in the app, USGS maps on the website)

## Conditions
- [x] Wind, gusts, air temperature, pressure, offshore waves, water temperature
- [x] National Weather Service warnings for the spot
- [x] Sunrise, sunset, first and last light, moonrise, moonset
- [x] Moon drawn at its real phase
- [x] Background follows the sun's height at the spot

## Fishing
- [x] Score out of 100: moving water 35, low light 25, moon position 20, wind 12, pressure 8
- [x] Up to three suggested times a day; tap one to see every part of its score

The score follows common fishing wisdom. It has not been tested against real catches, and the app says so.

## iPhone
- [x] Haptics
- [x] Tide and fishing alerts for each spot
- [x] Home Screen widgets, small and medium (iOS 17 or later)
- [x] Lock Screen widgets: code complete. [ ] Still to be looked at on a real Lock Screen
- [x] Tapping a widget or an alert opens its spot
- [x] Offline: stations, opened spots, and about a week ahead for saved spots

## Accuracy
`npm test` checks the calculations offline. `npm run test:live` compares 10 stations with NOAA and the US Naval Observatory.
On 18 Dec 2026: highs and lows identical to NOAA, curve within 0.003 ft, sunrise and sunset within 0.5 minutes, moonrise and moonset within 1.2 minutes.

Some stations publish only highs and lows. The curve between them is an estimate, and the chart says so. Against full curves elsewhere, the same estimate was usually within 0.2 ft, but up to 0.6 ft off in Seattle and 3.4 ft in Anchorage.

## Data sources (all free, no keys)
| Data | Source | Limit |
| --- | --- | --- |
| Tides, stations, water level | NOAA CO-OPS | none published |
| Weather and waves | Open-Meteo | **non-commercial use only**, under 10,000 requests a day |
| Warnings | National Weather Service | US only |
| Place search | OpenStreetMap Nominatim | light use, about 1 request a second |
| Website map | US Geological Survey | public domain |

If the app ever charges money or shows ads, Open-Meteo needs a paid plan or a replacement first.

## Known limits
- Alerts are set for the next 7 days, at most 60 in all (iOS allows 64). Opening the app renews them.
- Reddit currently refuses the app's searches, so that section shows links instead of posts.
- Wave forecasts are for open water; sheltered bays will be calmer.
