# SageRoad

[![GitHub](https://img.shields.io/github/license/craigahobbs/sageroad)](https://github.com/craigahobbs/sageroad/blob/main/LICENSE)
[![Responsible Maintenance](https://craigahobbs.github.io/responsible-maintenance/badge.svg)](https://craigahobbs.github.io/responsible-maintenance/)

SageRoad engineers low-volume roads (driveways, rural access roads, and forest roads) on USGS lidar
terrain, and views the resulting road grading plans in 3D.

**[Open SageRoad](https://craigahobbs.github.io/sageroad/)** - it's a web application, so
there's nothing to install, and it works offline. Make a plan - the road's start and end points
(their latitudes and longitudes), and its design criteria - and run it: SageRoad builds the site
from the USGS 3D Elevation Program's 1 meter lidar terrain, engineers the road's options from the
start point to the end point, and costs them. Then view the options' report and 3D views, draw what
the road must avoid or pass through on the site's map and run the plan again, and save it to a file.

**[View the example road plan](https://craigahobbs.github.io/sageroad/#url=example/example.json)** - an access road up a hill, with its road options' report,
3D views, and 3D explorer. See The example, below.

[![The example road plan's 3D views](https://craigahobbs.github.io/sageroad/example/screenshot.png)](https://craigahobbs.github.io/sageroad/#url=example/example.json)

A site must be in the United States, where the USGS has 1 meter lidar terrain.


## Using SageRoad

SageRoad is a web application, on this project's web site:
[craigahobbs.github.io/sageroad/](https://craigahobbs.github.io/sageroad/). It runs in
a current Chrome, Edge, Firefox, or Safari, and your plans stay on your computer - the page opens
and saves their files, and it keeps the recent files in the browser's storage.

- **Offline** - once you've opened it, SageRoad works offline: its page, your plans, and a run of a
  plan whose site's data it has. A plan's first run (or a run after its site's points, units,
  margin, or spacing change) fetches the site's data from the USGS, so it needs the internet.
- **Install it** - your browser may install SageRoad as an application, with its own window and
  icon (Chrome and Edge do, from the address bar, and Safari does, with File > Add to Dock).
- **Updates** - when a new version of SageRoad is ready, the page says so - **Update** reloads it
  with the new version.

SageRoad was a Python package (`pip install sageroad`) that served the application on your
computer - it's no longer updated, and it's archived on PyPI. Its plans are files, so open them in
the web application. The plans its page kept in your browser's storage aren't the web
application's - open them in the package's page, and save them to files, first.


## Your first road

1. [Open SageRoad](https://craigahobbs.github.io/sageroad/), and choose **New Plan**.
2. Give the plan a title, and its start and end points - copy each point's latitude and longitude from
   a map (Google Maps, say), and paste them into its latitude. Write the road's notes (what it's
   for), and set its design criteria - its width, surface, and maximum grade, say (see The plan's
   config, below). **Done** makes the plan.
3. **Run Plan**. The first run fetches the site's data from the USGS - it takes a minute or two, and
   longer for a large site.
4. **View Plan** for its road options' report, and **Save** the plan to a file.
5. **Edit Map** to draw the areas the road must avoid and the places it must pass through, and run
   the plan again.


## The SageRoad application

The application's home page:

- **Open Plan** - choose or drop a plan's JSON file (and its source map image, to show it in the
  report). The files stay on your computer - they're kept in the browser's storage, and the home
  page lists the recent files (remove one with its ✕).
- **New Plan** - a form for the plan's config: its title, units, start and end points, notes, the
  existing roads it rules out, design criteria, cost rates, and its site's margin and grid spacing.
  An empty member is its default - its box shows it.
- **About SageRoad** - this project, on GitHub: its documentation (this README), source, and
  license.

A plan is its config and, once it's run, its **road options**. The opened or new plan is the
**loaded plan** - the home page shows its config (its points, the distance between them, its notes,
criteria, marks, and the roads it rules out), and what can be done with it:

- **View Plan** - its road options' report (each option's length, maximum grade, earthwork, walls,
  warnings, and cost score, its plan and profile, and its 3D views), and the 3D explorer.
- **Edit Plan** - its config: the maximum grade, say. If the plan has road options, they're from the
  config before - run the plan to engineer them again.
- **Edit Map** - draw its config's marks on its site's map (once it's run): the areas the road must
  avoid (a property line's setback, an easement), the existing roads that the USGS doesn't map (a
  track - the shaded relief shows one's worn trough), and the places the road must pass through.
  The map's backdrop is the site's contours, its topographic map, or its shaded relief, with its
  streams, roads, and road options. The page fills the window - the map fits the site, and the
  selected mark is beside it. Scroll to zoom, and drag to move. Draw an area's corners or a
  road's points with clicks (double-click or Enter finishes, Backspace removes the last point), or
  click a place. Select a mark to rename or delete it, drag its points, or set their latitudes and
  longitudes - type or paste them beside the map, a line each (a surveyed easement's corners, say).
  **Done** makes the marks the plan's. Run the plan again to engineer its road options with the
  marks - its site's data is kept, so the USGS isn't asked for it again.
- **Run Plan** - the run's steps are shown as it goes, with its time, and its result and report when
  it's done. The run is made in the background, so the page goes on while it runs - the home page
  that's opened again shows it - and a run whose plan is replaced by another is stopped. **Stop**
  stops it at once - and its work is thrown away. The road options it engineers are the plan's (see Planning
  a road, below). A plan that's run again keeps its site's data (its terrain, streams, roads, and
  map), so the USGS isn't asked for it again - unless its points, units, margin, or spacing changed,
  or "Fetch the site's data from the USGS again" is checked. **Clear Road Options** clears them - the
  plan keeps its site's data.
- **Save** the plan to its file - the file it was opened from, or saved to - or **Save As** another,
  to duplicate it (and run it with another config, say). In a browser that can't write to a file
  (Firefox and Safari), it's **Download** - the plan's file is downloaded. A plan with road options
  keeps its config and its map image, so it's one file - and a plan without road options is its
  config's file.
- **Close** it - if it has changes that aren't saved, you're asked first.


## Planning a road

A plan's config - its **road site model** - is a JSON file:

```json
{
    "title": "Hillside Driveway",
    "units": "feet",
    "start": {
        "latitude": 44.0000, "longitude": -115.0000,
        "label": "County Rd",
        "description": "At the gate on the county road"
    },
    "end": {
        "latitude": 44.0030, "longitude": -114.9960,
        "label": "House site",
        "description": "The bench above the creek"
    },
    "notes": [
        "A single-lane gravel driveway with fire apparatus access."
    ],
    "criteria": {"width": 14, "surface": "gravel", "maxGrade": 10}
}
```

The points' latitudes and longitudes are decimal degrees, as a phone or a map application gives them
(the United States' longitudes are negative). A config may also have notes (`notes`), design
criteria (`criteria` - the road's width and surface, its maximum grade and minimum radius, and
more), the existing roads it rules out (`ruleOut`), cost rates (`costRates`), the distance its site
extends beyond the start and end points (`margin`), its terrain grid's spacing (`spacing`), and its
**marks** - the areas the road must avoid (`exclusions`, polygons of latitudes and longitudes), the
existing roads the USGS doesn't map (`roads` - a track, a driveway - that a road may follow), and the
places a road must pass through (`passThrough`) - draw them with **Edit Map**. See The plan's config,
below - and the model documentation (linked from the report) describes every member.

A run of the plan:

1. **Builds the site.** Its terrain is the USGS 3D Elevation Program's 1 meter elevation models -
   lidar ground elevations - gridded in the plan's coordinates, a map projection centered on the
   site. Its streams are the USGS National Hydrography Dataset's (moved to the bottoms of their
   valleys), its roads and trails and its topographic map image are the USGS National Map's, and its
   marks are the config's.
2. **Engineers the road options:**
   - **Existing Roads** - the least-cost road, following the site's existing roads where upgrading
     them costs less than a new road (if it follows any) - but not the roads the config rules out.
     If the config's design criteria rebuild the existing roads, it follows them the same way, and
     rebuilds them in place - it's costed as a new road, at the existing roads' own grades.
   - **New Road** - the least-cost all-new road
   - **Another corridor** - the least-cost road around the middle of those two, through the middle of
     that way (named for its side - "West Corridor"), if it's a real choice: within the grade limit,
     apart from them, and at most three times the least-cost option's cost score. Otherwise the
     plan's description says why there isn't one.
   - **Via PLACE** - a road through each place the road must pass through (places of one name are
     "Via PLACE", "Via PLACE (2)", and so on). A place that's a dead end off the road's way - the
     road would go out to it and return the way it came - is passed by: the plan's description says
     how near the road passes it.

   A road is found by a least-cost lattice search (with radius-constrained turns, and grade, side
   slope, stream crossing, rock, and exclusion costs) - a road doesn't cross itself, run back along
   itself, or run in a stream's channel - its vertical profile is designed by dynamic
   programming (the least earthwork within the grade limits, flatter on switchbacks), and its
   culverts, retaining walls (where a cut or fill slope doesn't meet the ground within the maximum
   slope height), bridges, and turnouts are placed. Each road is searched with three
   weights of the penalty for ground steeper than the design grade, and it's the one with the lowest
   cost score (the other corridor's road is searched with one). A road's cut or fill is 60 feet (18
   meters) deep at most, at its center line (but for a bridge's span) - where the grade limits need
   more, the road is searched again with stricter grades, and if it still does, it isn't a road. A
   road that's over 20 feet (6 meters) deep is held off the ground by its grade limit - its line's
   ground is steeper than its grade for too long (a canyon's floor, say) - so it's searched with the
   stricter grades, too, and it's the road with the lowest cost score: a longer road around often
   costs far less than a long, deep fill. The terrain's unmapped draws that a road crosses are added
   as streams, with culverts, and the roads are engineered again. If the Existing Roads or New Road option runs to the site's edge, or
   there's no road within the grade limit, the site's margin is enlarged by half, and the plan is
   made again - at most twice. On ground too steep for a road at the maximum grade - a canyon's
   walls, say - a run ends with no road, and says where the road it found is too deep.
3. **Keeps the best options** - at most four, in cost score order (another corridor is the first
   that isn't kept) - and **describes the plan**: its notes, its facts, and what the run did with its
   config. What it couldn't act on - a road to rule out that the site doesn't have, say - is reported,
   and it's in the plan's limitations.


### The plan's config

What a road is for, and what it must do, is its plan's config - there's nothing to infer:

- its **notes** - the road's purpose, and anything else the plan's reader should know, in your words.
  They open the plan's description, a paragraph each - a run doesn't act on them.
- its **design criteria** - the road's width and surface, its maximum grade and minimum radius, its
  rock cut slope, its maximum wall and slope heights, the depth of a stream crossing's fill that a
  bridge replaces (without it, a stream crossing is a culvert), and the work on the existing roads a
  road follows (`existingRoads`): an **upgrade** (the default - the road as it's built, reshaped,
  with a gravel lift), or a **rebuild** in place - widened and surfaced to the criteria, its curves
  that are tighter than the minimum radius eased, and costed as a new road, at its own grade (a
  grade over the maximum grade is a design warning)
- the **existing roads it rules out** - a private or closed road, say - by their names (a line each,
  as the site's map names them), which the options don't follow
- its **marks** - the areas to avoid, the existing roads the USGS doesn't map, and the places to pass
  through - drawn on the site's map (**Edit Map**), or set there by their latitudes and longitudes

Typical criteria (from the USFS *Low-Volume Roads
Engineering Best Management Practices Field Guide*, AASHTO low-volume road guidance, and fire codes):

| | Driveway / fire access | Rural access road | Forest / ranch road |
| --- | --- | --- | --- |
| Width | 12-14 ft / 3.7-4.3 m | 14-20 ft / 4.3-6 m | 12-14 ft / 3.7-4.3 m |
| Surface | gravel (asphalt above about 12-15% grade) | gravel or asphalt | gravel or native |
| Maximum grade | 12% (10% where the fire code requires) | 12% | 15% (12% preferred) |
| Minimum radius | 50 ft / 15 m | 50 ft / 15 m | 50 ft / 15 m (70 ft for trucks with trailers) |

The defaults are a 14 foot (4.3 meter) gravel road, a 12% maximum grade (designed 1% under it, and 8%
on switchbacks), a 50 foot (15 meter) minimum radius, a 20 foot (6 meter) maximum wall height, and a
60 foot (18 meter) maximum cut or fill slope height. A dead-end road also needs a turnaround at its
end - it isn't modeled.


## The report

The report - meant to be read and printed - computes each option's earthwork, structures,
and cost score, then shows (its **← SageRoad** link, at its top, goes back to the home page - the
plan stays loaded):

- **Plan options** - a comparison of every option's length, maximum grade, cut, fill, net import or
  export, retaining walls, design warnings, and cost score (select an option to view it)
- **Plan view** - a contour map with the road footprint (cut and fill slopes), structures, station
  ticks, the other options' centerlines, and the outlines of the 3D views. The site's streams, roads,
  and areas are named where their names fit - clear of each other, the road, and the drawing's labels
  (the longest first). Click it to explore the 3D landscape from that point.
- **Profile** - the ground and road grade along the road, with cut and fill areas, structures, and
  grades over the maximum highlighted
- **3D views** - the terrain (with contours) graded to the road's finished surface: the road, cut and
  fill slopes, retaining walls, bridges, culverts, streams, station labels, and other features. The
  first view is always the whole site. When the road is too narrow to see in it, views of equal road
  segments follow, from the start to the end. Every view keeps the overview's general orientation, so
  the reader stays oriented across the views. Each looks across its road segment - preferably upslope,
  where the road's cuts into the hillsides and its fill slopes face the viewer - at the lowest tilt
  that shows all of its road (from straight above, if the terrain hides parts of it at every tilt).
- **Cost** - the cost breakdown by item
- **Design warnings** - grades over the maximum, curves under the minimum radius, slopes that don't
  daylight - that don't meet the ground within the maximum slope height (retaining walls needed) -
  walls over the maximum height, unprotected stream crossings,
  exclusion areas, structures beyond the end of the road, and ends that miss the start/end points or
  don't tie in to the ground
- **Structures** and the **source map** image

The 3D views are drawn from the plan's full elevation grid, as detailed as the computer can draw
quickly. Where a view is zoomed in far enough for the grid's cells to show, the terrain is smoothed -
each grid cell is divided into smaller cells interpolated between the grid points, clamped to each
grid cell's corner elevations. Smooth terrain looks smoother up close but is no more accurate.

On large sites, where the road is too narrow to see at a view's scale, the selected option's road is
also drawn as a highlighted centerline.

The report's "Explore" links open the full-window **3D explorer**, controlled with the mouse:

| Control | Action |
| --- | --- |
| Drag | Move - the ground follows the mouse |
| Right-drag or Shift+drag | Rotate (drag left and right) and tilt (drag up and down) |
| Wheel or pinch | Zoom in and out, around the mouse |
| Double-click | Center the view there and zoom in (Shift+double-click zooms out) |
| Arrows, + / - | Move, and zoom in and out |
| The + / - buttons, North, Top, and Reset | Zoom, face north, view from above, and view the whole site |
| The Exaggeration slider | The vertical exaggeration |
| The ? button | Show or hide the controls' help |
| Esc | Back to the report |

The explorer's URL keeps its view, so it can be reloaded or shared.


### Viewing a road plan

The application views a road plan that's opened, or made by a run:

- **Open a local plan** - on the home page, select or drop the plan's JSON file (and its source map
  image, to show it in the report). Local files stay on your computer - they're kept in the
  browser's storage, so the plan's URL works after a reload, and the home page lists the recent
  plans.
- **View a plan URL** - `#url=<plan.json URL>` (the URL is relative to the page). The plan's
  map image is relative to the plan's URL. Plans hosted on another site must allow cross-origin
  requests (CORS).
- **View the example** - the home page has a link to the example (it isn't kept offline).

SageRoad validates every plan it loads against the road plan model (see The road plan model, below), and
reports the first problem it finds.


## The cost score

The cost score is the estimated construction cost in thousands of nominal US dollars - for comparing
plan options, not as a bid estimate. SageRoad computes it from typical 2023-2025 unit rates (state DOT
average bid prices and low-volume road references):

- **Earthwork** by the average end area method. Cross sections every third of a grid cell model the
  road template, cut slopes (1:1 soil, 0.5:1 rock), and fill slopes (1.5:1) on the terrain - a
  slope is followed out from the road's edge to where it meets the ground. Rock excavation applies
  within rock outcrop areas.
- **Mass balance** - shrinkage and swell, borrow (import), waste (export), and overhaul from the mass
  haul diagram beyond the free haul distance
- **Clearing, surfacing, ditches and cross drains, erosion control**, by area or length
- **Culverts, retaining walls (by face area), bridges (by deck area), and turnouts**
- **Existing road upgrades** (by area) - where an option follows an existing road, reshaping, a
  gravel lift, ditch cleaning, and minor widening replace the new road's earthwork, clearing,
  surfacing, and ditches - unless the design criteria rebuild the existing roads: a rebuilt road is
  costed as a new road, at its own grade, its earthwork on the terrain (which has the existing road's
  bench)
- **Mobilization** (10%)

A plan's config can override any unit rate (`costRates`, in dollars per metric unit) for local prices.
The default rates:

| Item | Default rate |
| --- | --- |
| Clearing and grubbing | $8,000 / acre of disturbed area |
| Common excavation | $15 / CY |
| Rock excavation | $75 / CY |
| Embankment placement and compaction | $5 / CY |
| Borrow (import) | $20 / CY |
| Waste (export) | $8 / CY |
| Overhaul (beyond 500 ft free haul) | about $3 / CY-mile |
| Native surface finish grading | about $1.25 / SY |
| Aggregate surfacing | about $16 / SY |
| Asphalt paving (with base) | about $33 / SY |
| Concrete paving | about $75 / SY |
| Ditches and cross drains | about $14 / LF of road |
| Culverts | about $120 / LF (18 in) to $250 / LF (36 in), plus $3,000 per end |
| Retaining walls | about $60 / SF of face |
| Bridges | about $250 / SF of deck |
| Existing road upgrade (reshaping, gravel lift, ditch cleaning, minor widening) | about $11 / SY of road |
| Erosion control and revegetation | $3,000 / acre of disturbed area |
| Mobilization | 10% |

Shrinkage: 1 CY of common excavation makes 0.87 CY of compacted fill; rock swells to 1.1 CY.


## The road plan model

A road plan model is a JSON file containing the site topography (an elevation grid with streams,
roads, trails, rock outcrops, and exclusion areas, and its elevation data's sources), the plan's
georeference (its place on the Earth), the start and end points, design criteria, cost rate
overrides, one or more road plan options, and the plan's config (its road site model). Each option
has a road cross section, a centerline alignment (x, y, and grade elevation), and structures
(retaining walls, bridges, culverts, turnouts, and the existing roads it follows).

The model is defined with [Schema Markdown](https://craigahobbs.github.io/schema-markdown-js/language/)
(in `lib/model.js`), and SageRoad validates every plan against it. The report links to the
model documentation.


## The example

The [example](https://craigahobbs.github.io/sageroad/example/example.json) is an access road up a hill at the south edge of Kennewick,
Washington - not quite half a mile of road, to climb 200 feet. It was made by the application, from
its config, [site.json](https://craigahobbs.github.io/sageroad/example/site.json): the road's start and end points, as latitudes and
longitudes, its notes, and its marks - the house lots at the foot of the hill, which the road
must avoid, and an unmapped dirt track to the hilltop, which a road may follow.

The site's terrain is the USGS's 1 meter lidar elevations, and its features are the USGS's roads and
stream, the config's marks, and a draw of the hill that an option crosses, which the run added. The run
engineered three options: the least-cost road, which follows the track to the hilltop, an all-new road, and a
road in another corridor, around the hill's west side. The plan keeps its image - the USGS topographic
map of the site, for the report's source map - so the example is one file. Open the config in the
application and run it to make the plan again.

Run the application, and open the example's file to view it - `example/example.json` in the
repository, or [download it](https://craigahobbs.github.io/sageroad/example/example.json). On the project's web site,
[view the example](https://craigahobbs.github.io/sageroad/#url=example/example.json) - the home page links to it, too.


## Development

SageRoad's development runs from a clone of its repository, on macOS, Linux, and Windows. It needs
`make`, `git`, and `curl` (or `wget`), [Node.js](https://nodejs.org/en/download) 22.22 or later (an
up-to-date 22, 24, or 26) - and, for `make changelog`, [Python](https://www.python.org/downloads/) 3:

- **macOS** - the Xcode Command Line Tools have `make` and `git` (`xcode-select --install`), and
  Node.js has an installer (or `brew install node`, with [Homebrew](https://brew.sh)).
- **Linux** - your distribution's package manager (`sudo apt install make git curl`, say), and
  an up-to-date Node.js - a distribution's own Node.js package may be older.
- **Windows** - the `make` commands need a Unix shell: [MSYS2](https://www.msys2.org/) (run
  `pacman -S --needed make git` in its "MSYS2 UCRT64" terminal), and Node.js's Windows installer. To
  let the MSYS2 terminal find `node`, set the Windows environment variable `MSYS2_PATH_TYPE` to
  `inherit` (`setx MSYS2_PATH_TYPE inherit`, in PowerShell).

```
make run [FILE=<plan.json>]   # run the application in the browser - and view a road plan
make commit                   # the pre-commit gate: test, lint, doc, cover, and the application's staging
make test [TEST=name]         # the unit tests (node --test)
make lint                     # simple-esm-lint
make cover                    # the unit tests, with 100% coverage required
make app                      # stage the application - the web site (build/app/)
make gh-pages                 # update the gh-pages branch's checkout (../sageroad.gh-pages) with the web site
make changelog                # update the changelog (CHANGELOG.md) with the commits since its last
make clean                    # remove the build directory
```

SageRoad is built with [javascript-build](https://github.com/craigahobbs/javascript-build#readme). The first `make`
command downloads the build's files and npm packages, so it takes a minute. It's plain JavaScript modules, served as
they are - there's no bundler:

| Directory | Contents |
| --- | --- |
| `static/` | The application's page (`index.html`), its stylesheet, icon (`icon.svg`, and its PNGs - `make icons`), and manifest - and `viewer/index.html`, which sends SageRoad's old address (`viewer/`) to the page |
| `lib/` | The application's modules, and the road plan model (below) |
| `lib/plan/` | The planning tools - the site's USGS lidar terrain and features, road engineering, and a plan's run (see The planning tools, below) |
| `bin/` | The command lines - `sageroad.js` (a plan's analysis, and the model documentation) and `plan.js` (the planning tools', for their development) |
| `tools/` | The development tools - serve the application, render a page as HTML, time a page in headless Chrome, and stage the web site |
| `test/` | The unit tests (`test/plan/` - the planning tools') |
| `example/` | The example - its road site model, and its plan |

`CLAUDE.md` is the repository guide for Claude Code.


### The application's modules

The application's modules are in `lib/`, loaded by `index.html`:

| Module | Contents |
| --- | --- |
| `app.js` | The application - routing on the URL hash, plan loading (URLs and local files), the local files, the loaded plan, and the offline service worker's registration and update notice |
| `homePage.js`, `form.js` | The home page - open or make a plan, and view, edit, run, save, and close the loaded plan - the plan config editor page, and its form (made from the model's types) |
| `viewPages.js` | The report page and the 3D explorer page |
| `mapPage.js` | The map page - the loaded plan's site, to draw its config's marks on (its areas to avoid, roads, and places to pass through) |
| `model.js` | The road plan model and the road site model (a plan's config) - their schema and validation, a plan file's text, and the earthwork, structure, and cost analysis |
| `report.js`, `tables.js`, `planView.js`, `view3d.js` | The report, its cost and structures tables, the plan and profile views, and the 3D views |
| `explore.js`, `canvas.js` | The 3D explorer, and the 3D views' drawing operations - painted on a canvas, or converted to SVG markup |
| `doc.js`, `schemaDoc.js` | The model documentation page, generated from the model's schema |
| `args.js`, `format.js`, `geo.js`, `draw.js`, `markdown.js`, `planData.js`, `smoothing.js` | URL arguments, formatting, the map projection, drawing helpers, Markdown, a loaded plan's cached analyses and drawings, and the 3D drawings' time budget |
| `cli.js` | The command line (`bin/sageroad.js`) - not part of the web application |
| `offline.js`, `webSite.js` | The web site's service worker (`sw.js`, at the site's root), and the site's staging - its checks, and its service worker script (`tools/webSite.js`) - not modules of the page |
| `plan/` | The planning tools (see The planning tools, below) - `plan/browser/` runs them in the browser, in a worker |

The road plan model is defined with [Schema Markdown](https://craigahobbs.github.io/schema-markdown-js/language/) (in
`model.js`) and validated with the [schema-markdown](https://github.com/craigahobbs/schema-markdown-js#readme) package -
SageRoad validates every plan it loads. The package is SageRoad's only dependency: the application's staging puts its
modules next to its own (`schema-markdown/lib/`), and rewrites the modules' imports of it to its path (a worker has no
import map).

The unit tests (`test/`) run the application in [jsdom](https://github.com/jsdom/jsdom#readme) with a fake clock,
IndexedDB, `fetch`, and canvas context (`test/appHelpers.js`).


### The command lines

`bin/sageroad.js` prints a plan's analysis and cost, and the model's documentation, as Markdown text:

```sh
node bin/sageroad.js evaluate <plan.json> [--detail]   # each option's earthwork, cost, design warnings, and structures
node bin/sageroad.js doc                               # the road plan model documentation
```

`--detail` adds each option's station table. The command exits with status 1 if the plan can't be loaded or is invalid.

`bin/plan.js` is the planning tools' command line, for their development - it checks the tools against the USGS's
services, and compares their plans when they change. Every command has a `-h` argument.

```sh
node bin/plan.js auto <site.json> <plan.json>    # plan a road by procedure - as the application's run does
node bin/plan.js site <site.json> <plan.json>    # create a plan's site from a road site model - its lidar terrain
node bin/plan.js options <plan.json>             # engineer the plan's standard options, in cost score order
node bin/plan.js route <plan.json> -n NAME       # engineer a road option - its alignment, profile, and structures
```

`tools/render.js` renders a plan's report (with SVG 3D views), the 3D explorer, or the model documentation as HTML from
the command line, `tools/bench.js` times a page in headless Chrome, `tools/serve.js` serves the application to this
computer's browser (`make run`), and `tools/webSite.js` checks the staged application and writes its service worker
script (`make app`).


### Publishing

`make app` stages the application in `build/app/` - it's the project's web site: the page, its modules, the
schema-markdown package's, and the example plan. The application works offline, and it's installable: its service
worker (`sw.js`) caches the application's files (but the example's), and a new version of the site is the page's
update notice. The staging checks the site - its links and imports are the site's, every module is imported, and it
loads nothing from the internet but the USGS's services. `make gh-pages` runs the pre-commit gate, stages the site,
and updates a checkout of the repository's `gh-pages` branch in `../sageroad.gh-pages` - commit and push it there to
publish (GitHub Pages serves the branch).

SageRoad has no version - a deploy is a release. `make changelog` updates `CHANGELOG.md` with the commits since its
last section, under the date.

The published application is its complete source - including the earthwork and cost model - and the site is public.
Road plans and map images are user data: don't add them to the site unless they're meant to be public.


### The planning tools

#### A plan's run

`auto` plans a road by procedure (`lib/plan/auto.js`'s `autoPlan`) - the application's run (`lib/plan/browser/io.js`'s
`planRoad`). Its steps are its code's, in order: the site, the standard options and an option through each of the plan
config's places to pass through (with the unmapped draws they cross added as streams, until they cross none -
`lib/plan/draws.js`), another corridor (once the other options cross no unmapped draws - if it's an option that crosses any,
they're added and the options are engineered again), the options it keeps (the best first), and the descriptions
(`lib/plan/draft.js`'s, with what the run did). If the Existing Roads or New Road option is at the site's edge, or there's
no road within the grade limit, the plan config's margin is enlarged by half and the site is created again (at most
twice). The run's plan config changes when its margin does - the plan keeps it (its `site` member), so the
application's loaded plan's config is the run's, and the command line writes its file.

What a road must do is its plan config's - a run infers nothing, and asks no model. Its design criteria are the
road's width and surface, its maximum grade and minimum radius, the depth of a stream crossing's fill that a
bridge replaces (`bridgeFill`), and whether the existing roads a road follows are upgraded or rebuilt
(`existingRoads`). The existing roads it rules out (`ruleOut` - their names, whatever their case) aren't
followed (`options` and `route` don't follow them - `--rule-out` - and they stay the plan's roads, so a plan that's
made again is made the same) - a name that isn't one of the site's roads' is reported, and it's in the plan's
limitations, as is a place to pass through that the road can't. Its notes aren't acted on: they open the plan's
description, a paragraph each.

A run makes its plan in memory: the tools' functions take a plan and change it or return one (`createSite`,
`standardOptions`, `corridorOption`, `engineerOption`, `keepOptions`, `addDraws`, `describePlan`), and a plan is
read and written only by the command line's commands (`lib/plan/cli.js` - it's the tools' one module that parses arguments, and
it isn't the browser's) and the application's page. The plan a run returns is in the model's order - its site's plan
is validated, and what the tools add to it is made in that order. A run's files are its work directory's (the
terrain cache) and its map image. A terrain's draws,
and a topography's route lattices (one with its existing roads, and one without), are found once and kept, so a
run's options share them.

`lib/plan/browser/` is the tools in a web browser, for the SageRoad application's page: `io.js` is the tools' input and
output functions there - files in memory, and the USGS's services and its elevation models by `fetch` - and
`planRoad`, which runs a plan config with `autoPlan` and returns the road plan, its map image a data URL (a run of the
same site keeps the plan's site data and the features that were added to it - its options are the run's - and an
abort signal stops it). `buffer.js` is the Node module the tools import (a buffer's base64 text) - it's imported by its
path, since a worker has no import map. `auto` reports what it's doing - its step's key (`autoSteps`) and text - to the input and output
functions' `status` function, if they have it.


#### The site

A road site model (a plan config - a JSON file, of any name) is a road's start and end points, as latitudes and
longitudes, its design criteria, and its marks - the plan keeps it (its `site` member), and a plan's design criteria and
cost rates are its site's. An existing plan must be the site's - the same points and units - and `site` says so
before it fetches anything. Run on a plan whose grid is the site's (the same margin and spacing, too), `site` keeps
the plan's site data - its terrain, streams, roads, trails, and map - and only updates its title, labels, marks,
criteria, and cost rates (`--fetch` fetches it again). If there's no site file, `site` writes it from the plan's own
site model. Otherwise, `site` finds the USGS 3D Elevation Program's 1 meter elevation models of the site (lidar
ground elevations), reads the site's part of them (it's cached in the plan's work directory,
`<plan>.work/terrain/`), and grids them in the plan's coordinates - a transverse Mercator projection centered on
the site. The newest survey's elevations are used, and an older survey's where the newer have none.

The site's features are the USGS National Map's streams, roads, and trails, the plan config's exclusion areas and
roads (its marks - `added` features), and its topographic map image (`<plan>.png`) is the National Map's. The
streams were mapped at a coarser scale than the terrain, so each is moved to the bottom of its valley - the lowest
ground within 30 meters across it. The roads (the National Map's highways, local roads, and four-wheel-drive roads,
and the plan config's) are existing roads that a road option may follow - its trails are for reference. `site` on
an existing plan creates its site again (a larger site, a finer grid): the plan's options are kept, and its features
that aren't the site's - its rock outcrops, its other exclusion areas, and the draws that were added - in the new
grid's coordinates.

An elevation model is a GeoTIFF file - a grid of elevations, and where it is - of 100 megabytes or more, so only the
parts of it that a site needs are fetched (HTTP range requests). The tools read it themselves
(`lib/plan/elevationImage.js`), in Node and in a browser: the USGS's 1 meter models are of one form - a little-endian TIFF
file of 32-bit floating point elevations, in LZW-compressed tiles, with no predictor, the horizontal predictor, or the
floating point predictor - and the reader is that form's alone (a model of another form is an error that says so).
A file's header and tags are one request, and a window's tiles are a request for each row of tiles.

A site's draws are the valleys of its terrain that carry water in a storm, which a road crosses with a culvert
(`lib/plan/draws.js`). The terrain's hollows are filled (a road's fill across a valley is one - its culvert isn't in the
terrain), each grid point drains to its steepest neighbor below it, and a draw is the line of points that drain at
least an area - 3 acres (1.2 hectares). A draw's area is the site's ground that drains to it.


#### The road options

`options` engineers a plan's standard options - `route`'s road ("Existing Roads", if it follows any of the plan's
existing roads), `route --all-new`'s ("New Road"), and another corridor - and puts the plan's options in cost score
order. The options of those names are replaced, so it's run again after the plan's features or criteria change.

Another corridor is the least-cost road outside a band around the other standard options' middles (their middle 60%
- its half-width is a twentieth of the distance between the start and end points, at least four minimum radii, and
the points are outside it). Its road's middle point is its via point, and its option is `route`'s road through the via
point (without the band, and with one grade penalty weight, 0.5), named for its middle's side of the least-cost road's
middle ("West Corridor"). It's kept if
it's a real choice: it's within the grade limit, it doesn't pass its via point by or turn back at it, its middle is an average of
the band's half-width from the other standard options, at least, and it costs at most three times the least-cost
standard option. If it isn't kept, `options` says why, and the plan's description does, too.

`route` searches for the least-cost horizontal alignment on a lattice with heading states (so its turns have the
minimum radius), designs the vertical profile by dynamic programming (the minimum earthwork cost within the grade
limits, within the maximum cut and fill depth of the ground), and places the structures (`lib/plan/route.js`,
`lib/plan/profile.js`, `lib/plan/structures.js`). The search's penalty for ground that's steeper than the design grade stands
in for the earthwork a road needs there - it isn't a cost, so no one weight of it is right. A route is searched with
three weights (1, 0.5, and 0.25), each search's road is designed, and the route's road is the one with the lowest
cost score - it's never worse than the first weight's road, by its cost score or its design warnings
(`--grade-weight` searches with one weight). A move that crosses a stream is charged its culvert, whether it turns or
not, and a new road's move doesn't run in a stream's channel - within the road's half-width of a stream, without crossing
it - but from a leg's start point or to its end point (a road's point may be on a stream). An existing road is as it's
built. The search can't see what a road's profile will need - its sags' cross drains, or borrow - so it's the road's
cost score, not its search, that chooses between the weights' roads. Two ways of letting it see were built and measured
on a real site (a 1,024 x 329 node lattice), and neither is used: a search of the line and its profile together (the
road's elevation a search state) explored about 5 million states a minute and was under a tenth of the way to its end
after 9 minutes - its estimate of the cost to the end can't tell its elevations apart - and refining a road's line with
its profile's elevations (searched again, and kept only if its cost score was lower) lowered the options' cost scores
0-3.4%, for half again the run's time. It's a port of the project's first planning tools,
which were Python (they digitized a topographic map image) - their results are the engineering tests' expectations
(`test/plan/expected/pythonTools.json`).

The search's and the profile design's cross sections are on a plane - the ground's side slope at the centerline
(`lib/plan/design.js`'s `crossSection`), which is what a search of millions of moves and a profile of thousands of levels can
afford. A plan's cross sections are the model's, on the terrain: each side's slope is followed out from the road's
edge to where it meets the ground (`lib/model.js`'s `crossSection`), since a hillside isn't a plane - a 1:1 cut
into a canyon wall that's 98% at the centerline meets a plane of it 1,200 feet up, and the terrain 80 feet up. So
the road's cost score is the terrain's, and its retaining walls are where the terrain's cross sections need them - where
a slope doesn't meet the ground (daylight) within the maximum slope height (a design criterion - 60 feet, or 18 meters).
The plane's cross sections have the same rule, so a slope that's too high is a wall's cost in the search and the
profile's design, too.

The route search follows the plan's existing roads (its `road` features, `lib/plan/roads.js`) where that costs less than
a new road: a move along an existing road costs its length's upgrade, with no earthwork, grade limit, or culvert,
and it turns as the road does. The route's runs along existing roads are the roads' lines - the roads' points
between the route's points, too, so a road's curves are its own, not the chords between the route's points - and the
option's `existingRoad` structures - from the minimum radius after the route joins a road to the minimum radius
before it leaves it, so a junction's curve is new road. `--all-new` searches for an all-new road.

If the design criteria rebuild the existing roads (`existingRoads` - `rebuild`), the route is the same - a rebuilt
road is built in place. Its curves that are tighter than the minimum radius are eased to it (only near those curves,
so it stays on the existing road's line elsewhere), and its profile is the existing road's elevations - an eased
curve's, too, so it's steeper where the curve is shorter - with a new road's vertical curves, which the new road's
profile meets. Its structures are a new road's (its culverts, walls, and turnouts), and the model analyzes it as a new
road, but for its grade: it's its own, so it isn't the option's maximum grade, and where it's over the maximum grade,
it's one design warning for each existing road. The `existingRoad` structures mark where it follows the existing
roads.

A road is within its grade limit. Where a route's profile can't be - at the design grade, it can't reach the end
point's ground, or an existing road's, or stay within the maximum depth of the ground (`design.js`'s `maxDepth` -
60 feet, or 18 meters, at the center line, but for a bridge's span) - `route` searches again with stricter grades,
and if there's still no road, it's an error and no option is written. The profile's design falls back to deeper
limits so that it can say how deep the road would be - a deep profile isn't a road's (a fill 147 meters deep was
a canyon site's only option, before it was a failure).

A road that's within its grade limit may be held off the ground by it. The search's penalty for ground that's a little
steeper than the design grade is light - a little earthwork absorbs a little of it - but ground that's steeper than
the grade for a long way isn't absorbed: the profile falls behind the ground, and the road is on a fill (or in a cut)
for as long as it takes to catch up. A canyon site's road followed the canyon's floor, which climbs at 12-13% where the
design grade is 11%, to an end point up a 21% knoll - on a fill up to 55 feet deep for 3,700 feet, which was over half
of its cost score, and under the maximum depth. So a road whose cut or fill is deeper than the search depth
(`design.js`'s `searchDepth` - 20 feet, or 6 meters, at the center line, but for a bridge's span) is searched with
the stricter grades, too (`routeAlignment`), and the route's road is the one with the lowest cost score of them all -
that site's is 1,650 feet longer, its deepest fill is 15 feet, and its cost score is 56% lower. On ground a road
follows, a stricter search's road is mostly just longer (from 1% less to 59% more, on three other sites), so a road that isn't
deep isn't searched again - its run takes no longer - and a deep road's stricter searches' roads that cost more
aren't the road (a fill across a valley there's no way around). A stricter search's profile that isn't within the
maximum depth isn't a road, and isn't designed deeper (`designProfile`'s `isDeep`) - finding how deep it would be is
most of a deep profile's work.

A road's start and end points are apart - points that are one point of the route search's lattice have no road
between them (it's an error). A point beside an exclusion area isn't within it: its lattice node is the nearest of
its cell's nodes that isn't within an area (`routeNode`).

A road doesn't overlap itself - it doesn't cross itself, or run back along itself (`roadOverlaps` - its center line
isn't within its width of itself, but for the parts within a half circle of the minimum radius of each other, along
the road). A route's legs are searched one at a time, each from the last one's end - so a road through a via point
that's a dead end off its way goes out to it and returns the way it came, and overlaps itself. That road passes the
via point by (`routePath`): its way out and back is cut from its path, from a half circle of moves before its legs
overlap to a half circle of moves after, and the path's ends are joined by the least-cost route between them, with
their headings. If a road overlaps itself yet, it's an error and no option is written.

`route` reports the option's existing roads (and their grades as they're built, which aren't designed), structure
counts, cost score, and design warning count - and notes a road within its minimum radius of the site's edge (the
site may be too small for the best route), a via point that the road passes by (and how near it passes), a via point
that the road turns back at (the straight line between the road's points 10 minimum radii before and after the via
point is less than half their distance along the road), and
the unmapped draws that the road crosses - a draw that isn't a stream of the plan has no culvert there.

The descriptions' draft (`lib/plan/draft.js`) has the facts the tools know: the site's points and criteria, the features
that were added, and each option's length, grades, existing roads (and their grades as they're built), structures,
earthwork, largest cost items, and largest cost differences from the least-cost option. It opens with the plan
config's notes, and a run adds what it did with the plan config.


### Performance

SageRoad's report and 3D explorer replaced the project's original viewer, a MarkdownUp application written in
BareScript, for performance: the report was verified identical to that viewer's on real plans before the original was
removed, and its URLs are compatible (`#var.vFile='plan.json'&var.vOption=1`). They were measured against it (served
by `markdown-up`), in headless Chrome on an Apple Silicon Mac (`tools/bench.js`), from navigation until every drawing
is painted:

| Plan | MarkdownUp viewer | SageRoad |
| --- | --- | --- |
| The first example (a synthetic 1,200 ft site, 3 options) | 377 ms | 74 ms |
| A small site (2 options) | 910 ms | 201 ms |
| A 4 mile road (13 MB of SVG) | 2,468 ms (first content: 2,396 ms) | 418 ms (first content: 126 ms) |
| 3D explorer key press, the first example | 110 ms | 27 ms |
| 3D explorer key press, the 4 mile road | 375 ms | 40 ms |

Those measurements were of the application bundled into a single file. Serving its modules as they are loads within about
5% of the bundle (the page preloads every module).

Where the time goes:

- **The model and drawings** are plain JavaScript - for the 4 mile road, the analysis and every report drawing take
  about 110 ms in Node, versus about 3.3 seconds for the BareScript runtime.
- **The report** renders its text, tables, plan view, and profile first, then draws the 3D views one per task (the
  visible ones first), so the page is readable at once and stays responsive. With canvas 3D views, the 4 mile road's
  whole report is drawn in about 150 ms in headless Chrome.
- **Each plan's analyses, finished grade, report views, and plan and profile drawings are cached**, so switching
  options and returning from the explorer don't recompute them. (A canvas 3D drawing is drawn each time - its detail
  follows the computer's measured speed.)
- **The 3D drawings are canvases.** An SVG drawing of a large plan is tens of thousands of elements - most of its time
  was the browser building, styling, laying out, and painting them, not computing them. A 3D drawing is an array of
  drawing operations, painted directly (the command line's SVG drawings are the same operations, as markup). The
  explorer's key presses are coalesced into one frame per animation frame, and the road's hover tooltips are found
  by hit-testing. Before printing, the report's 3D views are redrawn at twice their resolution (Chrome prints them as
  vector drawings).
- **The terrain's detail adapts to the computer.** The pages measure how long the 3D drawings take (through the next
  animation frame, so the canvas's rasterization counts) and keep an estimate of the cost of a terrain cell (in local
  storage, so the next visit starts where this one left off). Each drawing is as detailed as fits its time budget:
  the explorer's frames while the view moves, 100 ms (10 frames a second), and a quarter second after the last key,
  500 ms; each report 3D view, 250 ms. The explorer's detail changes only when a frame is well over or under its
  budget, so it doesn't flicker as the view moves. The elevation grid is drawn whole whenever its visible cells fit
  the budget, and grid cells drawn 8 pixels or larger - where their facets show - are smoothed (interpolated) into
  cells as small as 3 pixels, up to 8 x 8 per grid cell. (The command line's SVG report has fixed terrain limits: at
  most 240 cells per side, and no smoothing.)
