# SageRoad's top-level makefile - it delegates to the project's subprojects:
#
#   viewer/  The SageRoad viewer - a JavaScript web application (javascript-build)
#   plan/    The planning tools - JavaScript (javascript-build)
#
# SageRoad is the project's web site's application - the viewer and the planning tools ("make site").

.DEFAULT_GOAL := help


# Delegate a target to a subproject - other variables given on the command line (TEST, ...) are passed along by make
SUBMAKE = @$(MAKE) --no-print-directory -C $(1) $(2)


.PHONY: help
help:
	@echo "usage: make [changelog|clean|commit|gh-pages|lint|run|site|superclean|test]"
	@echo ""
	@echo "  make run          Run the SageRoad web application from the repository (the staged web site)"
	@echo "  make commit       Run the tests and lint, and stage and check the web site"
	@echo "  make test         Run the tests (TEST=<name> runs the viewer's and the planning tools' tests of a name)"
	@echo "  make lint         Lint the viewer and the planning tools"
	@echo "  make site         Stage the project's web site (build/gh-pages/)"
	@echo "  make gh-pages     Update the project's gh-pages branch checkout (../sageroad.gh-pages)"
	@echo "  make changelog    Update the changelog (CHANGELOG.md) with the commits since its last"


# The pre-commit gate, and its parts - the viewer's (tests, lint, documentation, and 100% coverage) and the planning
# tools' (tests and lint) - and the gate stages the web site, which checks it
.PHONY: commit test lint
commit test lint:
	$(call SUBMAKE,viewer,$@)
	$(call SUBMAKE,plan,$@)
	$(if $(filter commit,$@),@$(MAKE) --no-print-directory site)


# Run the SageRoad web application from the repository - the staged web site, served to this computer (the site's
# service worker caches it - a change is the page's update notice). Its port isn't the viewer's (8080), so the site's
# service worker isn't the viewer's page's.
.PHONY: run
run: site
	node viewer/tools/serve.js build/gh-pages 8090 --page viewer/ --open


# Stage the project's web site - the documentation at its root (index.html renders README.md), the example plan, the
# viewer application (and its README) in viewer/, and the planning tools' modules in plan/lib/ (but for the command
# line's, which a browser doesn't load) - so the site's application runs a plan: the site's directories are the
# repository's, so the application's import of the tools ("../../plan/lib/") and the tools' imports of the viewer's
# modules ("../../viewer/lib/") are the site's paths. The site's READMEs link to the other Markdown documents as
# rendered Markdown ("#url=viewer/README.md&<header ID>"), not to the Markdown files. The site's viewer has the example
# plan's URL (its page element's "data-example" attribute), so its home page links to it.
#
# A plan is made in a worker (plan/lib/browser/worker.js), and a worker has no import map - so the site's modules
# import the schema-markdown package by its path.
#
# The site's application works offline, and it's installable: its page links its manifest, and its page element's
# "data-offline" attribute is its service worker's URL (sw.js, at the site's root, so its scope is the viewer's and
# the planning tools'). The service worker caches the application's files - the site's staging (tools/webSite.js)
# checks the site, and writes the service worker script with the site's version (a digest of its files).
SITE_LINKS := sed -E 's/\]\(([^):\#]*\.md)\#([^)]*)\)/](\#url=\1\&\2)/g; s/\]\(([^):\#]*\.md)\)/](\#url=\1)/g'

.PHONY: site
site:
	$(call SUBMAKE,viewer,app)
	rm -rf build/gh-pages/
	mkdir -p build/gh-pages/example/
	cp index.html build/gh-pages/
	$(SITE_LINKS) README.md > build/gh-pages/README.md
	cp example/site.json example/example.json example/screenshot.png build/gh-pages/example/
	cp -R viewer/build/app build/gh-pages/viewer
	sed -e 's|<div id="sageroad">|<div id="sageroad" data-example="../example/example.json" data-offline="../sw.js">|' \
		-e 's|<link rel="icon" href="sageroad.svg">|&<link rel="manifest" href="manifest.webmanifest">|' \
		viewer/build/app/index.html > build/gh-pages/viewer/index.html
	grep -q 'data-offline="../sw.js"' build/gh-pages/viewer/index.html
	grep -q '<link rel="manifest" href="manifest.webmanifest">' build/gh-pages/viewer/index.html
	cp viewer/manifest.webmanifest build/gh-pages/viewer/
	$(SITE_LINKS) viewer/README.md > build/gh-pages/viewer/README.md
	mkdir -p build/gh-pages/plan/
	cp -R plan/lib build/gh-pages/plan/
	rm build/gh-pages/plan/lib/cli.js
	for FILE in build/gh-pages/viewer/lib/*.js; do \
		sed "s|from 'schema-markdown/|from '../schema-markdown/|" "$$FILE" > "$$FILE.tmp" && mv "$$FILE.tmp" "$$FILE"; done
	cd viewer && node tools/webSite.js ../build/gh-pages


# Update the project's gh-pages branch checkout (../sageroad.gh-pages) with the web site - commit and push it to publish.
# The site is staged after the pre-commit gate (not with it, under "make -j") - both stage the viewer application.
.PHONY: gh-pages
gh-pages: commit
	@$(MAKE) --no-print-directory site
	if [ ! -d ../$(notdir $(CURDIR)).gh-pages ]; then git clone -b gh-pages `git config --get remote.origin.url` ../$(notdir $(CURDIR)).gh-pages; fi
	cd ../$(notdir $(CURDIR)).gh-pages && git pull
	rsync -rv --delete --exclude=.git/ build/gh-pages/ ../$(notdir $(CURDIR)).gh-pages
	touch ../$(notdir $(CURDIR)).gh-pages/.nojekyll


# Update the changelog (CHANGELOG.md) - it covers the repository, and it's made by the viewer's javascript-build
# changelog command (simple-git-changelog), which updates the viewer directory's - so it's moved there while it runs
.PHONY: changelog
changelog:
	mv CHANGELOG.md viewer/CHANGELOG.md
	$(MAKE) --no-print-directory -C viewer changelog; STATUS=$$?; mv viewer/CHANGELOG.md CHANGELOG.md; exit $$STATUS


# Remove the build directories
.PHONY: clean superclean
clean superclean:
	$(call SUBMAKE,viewer,$@)
	$(call SUBMAKE,plan,$@)
	rm -rf build/
