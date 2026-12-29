# SageRoad

SageRoad engineers low-volume roads on USGS lidar terrain and views the resulting road plan models in a printable report
with 3D views. It's a static web application - there's no back end - published on the project's web site,
https://craigahobbs.github.io/sageroad/. See [README.md](README.md) for the user-facing overview.

SageRoad is a [javascript-build](https://github.com/craigahobbs/javascript-build#readme) project - plain ES modules,
served as they are (no bundler):

- `static/` - the application's page (`index.html`), its stylesheet, icon (`icon.svg`, and its PNGs), and manifest, and
  the redirect page of its old address (`viewer/index.html`).
- `lib/` - the application: its pages (the home page, the plan config's form, the map page, the report, and the 3D
  explorer), and the road plan model (`lib/model.js` - its Schema Markdown schema, validation, earthwork, and cost
  analysis).
- `lib/plan/` - the planning tools. A road is planned from a road site model (a plan config - the road's start and end
  points, as latitudes and longitudes, its design criteria, the existing roads it rules out, its marks, and its notes):
  the tools build the site from the USGS 3D Elevation Program's 1 meter lidar terrain, and engineer its road options
  (`auto` - `lib/plan/auto.js`). The application runs them in the browser with `lib/plan/browser/io.js` (`planRoad` -
  `autoPlan` with a browser's input and output functions), in a worker (`lib/plan/browser/worker.js`), so the page
  stays responsive. The tools import no Node module - one that's needed in the browser has a stand-in in
  `lib/plan/browser/` (`buffer.js` - `io.js`'s base64 text), imported by its path.
- `bin/` - the command lines, for development: `sageroad.js` (a plan's analysis, and the model documentation) and
  `plan.js` (the planning tools' - `site`, `options`, `route`, and `auto`).
- `tools/` - `serve.js` (`make run`), `render.js` (a page as HTML, with SVG 3D views), `bench.js` (a page's timing in
  headless Chrome), and `webSite.js` (`make app`'s checks and service worker script).
- `test/` - the unit tests (`test/plan/` - the planning tools'), and `example/` - the example: a plan config
  (`site.json`, with its marks), the plan the application made from it (`example.json` - one file, with its USGS
  topographic map image), and the README's screenshot of its report's 3D views.

The home page opens a plan (file dialog) or makes a new one (a config form made from the model's types -
`lib/form.js`), shows the loaded plan - its config, and its road options - runs it, and saves it to a file. A plan
is its config (a road site model) and, once it's run, its road options (a road plan model with the config as its
`site` member) - a plan without road options is its config's file. SageRoad was a Python package (`sageroad`, which
served the application) - its last release, 1.1.0, points to the web application, and it's archived on PyPI.

## Commands

```sh
make commit                       # the pre-commit gate: test, lint, doc, cover (100%), and the application's staging
make test [TEST=name]             # the unit tests (TEST runs the tests of a name)
make lint                         # simple-esm-lint
make cover                        # the unit tests, with 100% coverage required
make app                          # stage the application - the web site (build/app/) - and check it
make icons                        # render the icon (static/icon.svg) into its PNGs - after changing it; commit them
make run [FILE=<plan.json>]       # run the application in the browser (port 8090) - and view a road plan
make gh-pages                     # update the gh-pages branch's checkout (../sageroad.gh-pages) with the web site
make changelog                    # update the changelog (CHANGELOG.md) with the commits since its last
```

To publish the web site, run `make gh-pages`, then commit and push the gh-pages checkout - GitHub Pages serves it.

## Responsible Maintenance

This project follows [Responsible Maintenance](https://craigahobbs.github.io/responsible-maintenance/): 100% unit
test coverage, minimal total dependencies, pedantic static analysis, and no unused code. The javascript-build skill
says how each is carried out here - read it before running tests, lint, or coverage, changing the makefile, adding or
upgrading a dependency, optimizing or simplifying code, or preparing a release:
[`../javascript-build/SKILL.md`](../javascript-build/SKILL.md) if that file exists, otherwise
[https://raw.githubusercontent.com/craigahobbs/javascript-build/main/SKILL.md](https://raw.githubusercontent.com/craigahobbs/javascript-build/main/SKILL.md).
After a meaningful code change, run its profile-guided optimization loop and then its simplification loop - this
project's own procedure ("Performance work", below) takes precedence here.

## Conventions

- Run `make commit` before committing; it must pass - its tests with 100% coverage, every lint clean, the jsdoc, and
  the application's staging's checks.
- Commit directly on `main`. Commit messages: a short imperative subject, then a body of bullets
  (or a paragraph) explaining what changed and why.
- The road plan model stays defined, validated, and documented with Schema Markdown (below), and the application
  validates every plan it loads.
- The planning tools use the application's model (`lib/plan/` imports `lib/`'s `model.js`, `geo.js`, and `format.js` -
  the schema, the cost rates, the cross sections, and the analysis). A plan's cross sections are the model's, on the
  terrain (`lib/model.js`'s `crossSection` - a slope is followed out to where it meets the ground, within the maximum
  slope height), and a road's walls are where they don't daylight (`lib/plan/structures.js`). The route search and
  profile design have their own cross sections (`lib/plan/design.js` - the ground is a plane, its side slope at the
  centerline, which is what they can afford) - keep their rules the model's: a slope that doesn't daylight within the
  maximum slope height is a retaining wall.
- The planning tools' tests never use the network - the USGS services and elevation models are faked
  (`test/plan/terrainHelpers.js`). To check the tools against the real services, plan a site in the scratchpad
  (`node bin/plan.js auto <site.json> <plan.json>`, or `site`, then `options` and `route`).
- The planning tools read the USGS's elevation models themselves (`lib/plan/elevationImage.js` - a GeoTIFF file's
  header, tags, and LZW-compressed tiles, by HTTP range requests), in Node and in a browser. The reader is of the one
  form the 1 meter models have, not a general TIFF reader - a model of another form is an error that says so. Its
  tests' files are made by `test/plan/tiffHelpers.js`.
- All of SageRoad's functionality is the application's - there are no command line planning flows. Judgment that a
  procedure can do is the tools' (`auto` - the other corridor, enlarging a site that's too small, the unmapped draws a
  road crosses), and what only a person knows is the plan config's: its design criteria (a bridge's fill, too, and
  whether the existing roads a road follows are upgraded or rebuilt), the existing roads it rules out, and its marks
  (drawn on its map, or set there by their latitudes and longitudes). A run infers nothing and asks no model - a plan's
  notes aren't acted on (they open its description), and the model's `found` members are an earlier SageRoad's, kept
  so old plans load.
- An existing road that a plan config's design criteria rebuild is rebuilt in place: its route is the upgrade's
  (`routeLattice` and `routeSearch` don't depend on it), its line is the road's but for its curves under the minimum
  radius (`smoothCurves`), and its profile is the road's elevations with a new road's vertical curves (`designProfile`'s
  `existingZ`) - its grade over the maximum grade is a design warning, not a failure. A route's runs along existing
  roads are the roads' lines, their points between the route's points, too (`followRoads`).
- A road doesn't overlap itself - it doesn't cross itself, or run back along itself (`lib/plan/route.js`'s
  `roadOverlaps`). A place to pass through that's a dead end off a road's way is passed by (`lib/plan/engineer.js`'s
  `routePath`), and the plan says how near - a road that overlaps itself yet isn't an option.
- A run makes its plan in memory (`lib/plan/auto.js`'s `autoPlan`): the tools' functions take a plan and change it or
  return one, and only the command line's commands (`lib/plan/cli.js` - the tools' one module that parses arguments,
  which isn't the browser's) and the application's page read and write a plan. What the tools add to a plan is made in
  the model's order (a test checks a run's plan), so a plan's file is the same whether it's made or made again.
- A plan that's made again is made the same: `auto` doesn't change what a later run reads but the plan config's
  margin (the roads the plan config rules out stay the plan's roads - `--rule-out`), and `site` keeps a plan's site
  data when its grid is the site's, so a run doesn't ask the USGS for it again. A run's plan config is the loaded
  plan's.
- The road site model (a plan config) is defined and validated with Schema Markdown, with the road plan model
  (`lib/model.js`) - a road plan keeps the road site model it was made from (its `site` member), so it can be
  run again. A plan made by the application keeps its map image, too (a data URL), so it's one file.
- Keep the README's report section and key table in sync with the report's and the 3D explorer's controls.
- A road site model and a road plan model are each a JSON file of any name - there's no file naming convention
  (no `.site.json`).
- The application loads nothing from the internet but the USGS's services (the staging checks - `lib/webSite.js`).
  SageRoad has no version (its `package.json` is private, and has none) - a deploy (`make gh-pages`, then a push of
  the gh-pages checkout) is a release, and `make changelog` adds the commits since its last section, under the date.
- Road plan files and their work directories (`*.work/`, git-ignored) usually live outside the repo - they're user
  data, so don't add them to the repo or the web site.
- The road plan model is defined, validated, and documented with Schema Markdown: its schema text is in `model.js`
  (`sageRoadTypes`), plans are validated with the `schema-markdown` package (`validatePlan` - the application validates
  every plan it loads), and the documentation page and `bin/sageroad.js doc` are generated from the type model
  (`schemaDoc.js`). Don't hand-write schema parsing, validation, or documentation.
- `bin/sageroad.js` (`lib/cli.js`) is the model's command line - a plan's analysis and cost (`evaluate`), and the model
  documentation (`doc`). The performance work compares its output against a baseline, so keep it stable
  (`test/expected/` has its expected output for the example plan). `lib/cli.js` isn't part of the web application.
- New code needs tests (`test/*.test.js`, and `test/plan/*.test.js` for the planning tools) that assert behavior - exact
  output, not just coverage. The application's tests run in jsdom with the fakes in `test/appHelpers.js`. The command
  lines and the tools (`bin/`, `tools/`) are covered, too: their tests run them (`test/scriptHelpers.js`), with fake
  USGS services (`test/plan/usgsPreload.js`) and a fake Chrome (`test/chromeHelpers.js`). Coverage includes the tests'
  helpers - a helper's branch that no test takes is unused code. Coverage ignores and large HTML/SVG
  snapshots aren't used - assert on specific elements and counts, and keep `test/expected/` files small.
- A 3D drawing is an array of drawing operations (`view3DParts`, `canvas.js`) - the browser paints them on a canvas
  (the explorer and the report's 3D views), and the command line's SVG 3D views are the same operations converted to
  markup (`opsToSvg`), so there's one drawing code path. The canvas drawings' terrain point limit adapts to a time
  budget (`smoothing.js`) from the `smoothLimitsCanvas` limits; the SVG drawings use the fixed `smoothLimits`. Add
  `?debug` to the page URL to log each 3D drawing's operations, grid step, smoothing, and timing.
- Number formatting is `toFixed`'s (`fixed`/`fixedTrim`/`px` in `format.js`), and `round` is
  `Math.round(x * 10 ** d) / 10 ** d` - the drawings and the command line's output depend on them.
- `static/index.html` preloads every application module (a unit test checks the list) - add a `modulepreload` link with
  a new module (the planning tools' modules aren't preloaded - they're imported when a loaded plan's home page or a plan
  config's form is opened). The modules import the `schema-markdown` package bare (so Node's tests run them as they
  are), and `make app` stages it next to `lib/` and rewrites their imports to its path - a worker has no import map, so
  the page has none. The home page (`homePage.js`) opens a plan or makes a new one (`EditPage` - the plan config's
  form), and shows the loaded plan (`SageRoadApp.loaded` - its config, and its road options): it runs the plan with the
  planning tools, which it imports when it shows the plan (`importPlan`), clears its road options, and saves it to a
  file or closes it. A run is the application's (`SageRoadApp.running`) - the home page that's opened again while it
  runs shows it, and a run whose plan is replaced is stopped. The plan config's form is made from the road site model's
  types (`form.js`), so don't hand-write a member's control. The loaded plan's map (`mapPage.js`, `#var.vMap=true`)
  draws its config's marks - in latitudes and longitudes (`geo.js`'s `planPoint` and `planLatLong`): a selected mark's
  points are dragged, or set by their latitudes and longitudes (its panel's text, a line each), and a mark that isn't
  edited is written as it was. A mark's `found` member is an earlier SageRoad's (a model found the mark for the notes) -
  the model keeps it so old plans load, and nothing uses it. The report and the 3D explorer are `viewPages.js`'s. The
  home page links to an example plan if the page's `sageroad` element has a `data-example` attribute (the plan's URL).
- The application works offline (`lib/offline.js` - its service worker, which caches the application's files, each
  version in its own cache) and it's installable (`static/manifest.webmanifest`), as markdown-up and picoshelf are: its
  icon is `static/icon.svg`, in the subset of SVG that javascript-build's icon renderer draws (paths and shapes - the
  road is a gap in the ground's path, not a mask), and its PNGs (`make icons` - the favicon's, the home screen's, and
  the manifest's) are committed. The staging (`lib/webSite.js`, run by `tools/webSite.js` - `make app`) checks the
  staged site (every link, manifest icon, and import is the site's, every module is imported, its only web addresses are
  the USGS's and text, and the manifest has no `id` - an app's ID is resolved against the site's origin, so `"id": "./"`
  would be every craigahobbs.github.io app's, and installing one replaces the other: the application's ID is its start
  URL), and writes the service worker script (`sw.js`, at the site's root - `offline.js` as a classic script, so it has
  no imports and one export) with the site's version, a digest of its files. The page registers it (its element's
  `data-offline` attribute is its URL - `SageRoadApp.startOffline`), and a new version that's waiting is the page's
  update notice. `offline.js` and `webSite.js` aren't the page's modules - `make app` doesn't stage them. SageRoad's old
  address, `viewer/`, is a redirect page (`static/viewer/index.html`) - the archived Python package's 1.1.0 release (its
  PyPI page, its page's notice, and its command line) links to it, so keep it.
- Names are two characters or longer (simple-esm-lint's `id-length` rule). A plan's coordinates are its model's `x`, `y`,
  and `z` - in the code, a point's are `pointX`, `pointY`, and `pointZ`, and lists of them are `xs`, `ys`, and `zs`.

## Checking the application visually

Stage and serve the application with a plan (its directory is served as `plan/`), and screenshot it with headless
Chrome:

```sh
make app
node tools/serve.js build/app 8931 --plan example/example.json &
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars \
    --virtual-time-budget=15000 --screenshot=build/report.png --window-size=1100,3000 \
    "http://127.0.0.1:8931/#var.vFile='plan%2Fexample.json'"
```

Add `&var.vExplore=true` to the URL for the 3D explorer, or use `#var.vDoc=true` for the model documentation. To
render a page without a browser, `node tools/render.js <plan.json> [--explore | --doc]` writes its HTML (with SVG 3D
views).

## Performance work

- Optimizations must leave the output byte-identical. For the application, compare `tools/render.js` output (the report
  and `--explore`) and `bin/sageroad.js evaluate --detail` against a baseline (with the example plan and the real
  plans, which are kept outside the repository - ask where, if you don't know), then time the change against the
  baseline in the same session: in Node with `tools/render.js --time`, and in Chrome with `tools/bench.js` (serve
  `build/app` and a plan directory). Add `?debug` to the page URL for render timing in the console. For the planning
  tools, compare their written plans (`node bin/plan.js options` on copies of the example and the real plans) against
  a baseline, then time the change against the baseline in the same session.
