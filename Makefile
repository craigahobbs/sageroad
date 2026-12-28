# Licensed under the MIT License
# https://github.com/craigahobbs/sageroad/blob/main/LICENSE


# Download javascript-build
JAVASCRIPT_BUILD_DIR ?= ../javascript-build
define WGET
ifeq '$$(wildcard $(notdir $(1)))' ''
$$(info Downloading $(notdir $(1)))
$$(shell [ -f $(JAVASCRIPT_BUILD_DIR)/$(notdir $(1)) ] && cp $(JAVASCRIPT_BUILD_DIR)/$(notdir $(1)) . || $(call WGET_CMD, $(1)))
endif
endef
WGET_CMD = if command -v wget >/dev/null 2>&1; then wget -q -c $(1); else curl -f -Os $(1); fi
$(eval $(call WGET, https://craigahobbs.github.io/javascript-build/Makefile.base))
$(eval $(call WGET, https://craigahobbs.github.io/javascript-build/jsdoc.json))


# The web site is the application (make app)
GHPAGES_SRC := build/app/


# Lint the command lines and the tools, too. The "id-length" rule is off for the coordinate names "x", "y", and "z" -
# they're the model's.
LINT_ARGS := --disable id-length bin/ lib/ test/ tools/


# The icon's PNGs (make icons) - the icon is a disc, so the favicon's and the manifest's are transparent, and the home
# screen's and the maskable one are on the application's background color
ICONS_RENDERS := favicon-32:32:32:transparent apple-touch-icon:180:180:fafafa icon-192:192:192:transparent \
	icon-512:512:512:transparent icon-maskable-512:512:410:fafafa


# Include javascript-build
USE_JSDOM := 1
include Makefile.base


# The command lines and the tools are covered, too
COVER_ARGS := $(COVER_ARGS) --test-coverage-include='bin/**' --test-coverage-include='tools/**'


# The local web server's port - not the archived Python package's (8080), so the application's service worker isn't
# that page's
PORT ?= 8090


clean:
	rm -rf Makefile.base jsdoc.json


help:
	@echo '            [app|run]'
	@echo ''
	@echo '  make app                       Stage the application - the web site (build/app/)'
	@echo '  make run [FILE=<plan.json>]    Run the application in the browser - and view a road plan'


# The pre-commit gate stages the application, which checks it
commit: app


# Stage the application - the web site (build/app/): its page (static/ - and the redirect page at "viewer/", its old
# address), its modules (lib/ - but for the command lines' and the staging's, and the service worker's, which isn't a
# module of the page), the schema-markdown package's modules (but its "encode" module), and the example plan. A plan
# is made in a worker (lib/plan/browser/worker.js), and a worker has no import map, so the modules' imports of the
# schema-markdown package are rewritten to its path. The staging (tools/webSite.js) checks the site, and writes its
# service worker script (sw.js) with the site's version.
.PHONY: app
app: build/npm.build
	rm -rf build/app/
	mkdir -p build/app/example/ build/app/schema-markdown/
	cp -R static/. build/app/
	cp -R lib build/app/
	rm build/app/lib/cli.js build/app/lib/offline.js build/app/lib/webSite.js build/app/lib/plan/cli.js
	cp -R node_modules/schema-markdown/lib build/app/schema-markdown/
	rm build/app/schema-markdown/lib/encode.js
	for FILE in `find build/app/lib -name '*.js'`; do \
		PREFIX=`dirname $$FILE | sed -E -e 's#^build/app/##' -e 's#[^/]+#..#g'`; \
		sed "s#from 'schema-markdown/#from '$$PREFIX/schema-markdown/#" $$FILE > $$FILE.tmp && mv $$FILE.tmp $$FILE; \
	done
	cp example/site.json example/example.json example/screenshot.png build/app/example/
	$(NODE_SHELL) node tools/webSite.js build/app


# Run the application in the browser, with a road plan (FILE) to view
.PHONY: run
run: app
ifeq '$(FILE)' ''
	node tools/serve.js build/app $(PORT) --open
else
	@test -f "$(FILE)" || (echo 'error: "$(FILE)" does not exist' && exit 1)
	node tools/serve.js build/app $(PORT) --open --plan "$(abspath $(FILE))"
endif
