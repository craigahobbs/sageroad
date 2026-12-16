# SageRoad's top-level makefile - it delegates to the project's subprojects:
#
#   viewer/  The SageRoad viewer - a JavaScript web application (javascript-build)
#   plan/    The planning tools - JavaScript (javascript-build)
#   app/     The SageRoad Python package - it served the viewer and the planning tools (python-build) - no longer
#            maintained: SageRoad is the web site's application

.DEFAULT_GOAL := help


# Delegate a target to a subproject - other variables given on the command line (TEST, ...) are passed along by make
SUBMAKE = @$(MAKE) --no-print-directory -C $(1) $(2)


.PHONY: help
help:
	@echo "usage: make [changelog|clean|commit|gh-pages|lint|publish|run|site|superclean|test]"
	@echo ""
	@echo "  make run          Run the SageRoad web application from the repository (the staged web site)"
	@echo "  make commit       Run the tests and lint, and stage and check the web site"
	@echo "  make test         Run the tests (TEST=<name> runs the viewer's and the planning tools' tests of a name)"
	@echo "  make lint         Lint the viewer, the planning tools, and the application"
	@echo "  make site         Stage the project's web site (build/gh-pages/)"
	@echo "  make gh-pages     Update the project's gh-pages branch checkout (../sageroad.gh-pages)"
	@echo "  make changelog    Update the changelog (CHANGELOG.md) with the commits since its last"
	@echo "  make publish      Publish the application's package to PyPI (the version is app/pyproject.toml's)"


# The pre-commit gate, and its parts - the viewer's (tests, lint, documentation, and 100% coverage), the planning
# tools' (tests and lint), and the Python package's (tests, lint, and 100% coverage) - and the gate stages the web
# site, which checks it
.PHONY: commit test lint
commit test lint:
	$(call SUBMAKE,viewer,$@)
	$(call SUBMAKE,plan,$@)
	$(if $(TEST),,$(call SUBMAKE,app,$@))
	$(if $(filter commit,$@),@$(MAKE) --no-print-directory site)
	@if [ -n "$$(git status --porcelain app/src/sageroad/static 2>/dev/null)" ]; then \
		echo 'note: the application front end (app/src/sageroad/static/) changed - commit it with its sources'; fi


# Run the SageRoad web application from the repository - the staged web site, served to this computer (the site's
# service worker caches it - a change is the page's update notice). Its port isn't the Python package's (8080), so
# the site's service worker isn't the package page's.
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
# import the schema-markdown package and the planning tools' Node module by their paths.
#
# The site's application works offline, and it's installable: its page links its manifest, and its page element's
# "data-offline" attribute is its service worker's URL (sw.js, at the site's root, so its scope is the viewer's and
# the planning tools'). The service worker caches the application's files - the site's staging (tools/webSite.js)
# checks the site, and writes the service worker script with the site's version (a digest of its files).
SITE_LINKS := sed -E 's/\]\(([^):\#]*\.md)\#([^)]*)\)/](\#url=\1\&\2)/g; s/\]\(([^):\#]*\.md)\)/](\#url=\1)/g'

# Rewrite an import of the site's modules - the modules' files, and the sed expression
define SITE_IMPORT
	for FILE in $(1); do sed "$(2)" "$$FILE" > "$$FILE.tmp" && mv "$$FILE.tmp" "$$FILE"; done
endef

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
	$(call SITE_IMPORT,build/gh-pages/viewer/lib/*.js,s|from 'schema-markdown/|from '../schema-markdown/|)
	$(call SITE_IMPORT,build/gh-pages/plan/lib/browser/*.js,s|from 'node:buffer'|from './buffer.js'|)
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


# Update the changelog (CHANGELOG.md) - it covers the repository, and it's made by the application's python-build
# changelog command (simple-git-changelog)
.PHONY: changelog
changelog:
	$(call SUBMAKE,app,changelog)


# Publish the application's package to PyPI (python-build's publish command - it builds the package, checks it, and
# uploads it with twine). It's published after the pre-commit gate, and only from a working tree without changes - the
# package's front end is the committed one, which the gate stages again.
.PHONY: publish
publish: commit
	@if [ -n "$$(git status --porcelain)" ]; then \
		echo 'error: the working tree has changes - commit them before publishing'; git status --short; exit 1; fi
	$(call SUBMAKE,app,publish)


# Remove the build directories
.PHONY: clean superclean
clean superclean:
	$(call SUBMAKE,viewer,$@)
	$(call SUBMAKE,plan,$@)
	$(call SUBMAKE,app,$@)
	rm -rf build/
