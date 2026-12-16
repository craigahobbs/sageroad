# Download javascript-build
JAVASCRIPT_BUILD_DIR ?= ../../javascript-build
define WGET
ifeq '$$(wildcard $(notdir $(1)))' ''
$$(info Downloading $(notdir $(1)))
$$(shell [ -f $(JAVASCRIPT_BUILD_DIR)/$(notdir $(1)) ] && cp $(JAVASCRIPT_BUILD_DIR)/$(notdir $(1)) . || $(call WGET_CMD, $(1)))
endif
endef
WGET_CMD = if command -v wget >/dev/null 2>&1; then wget -q -c $(1); else curl -f -Os $(1); fi
$(eval $(call WGET, https://craigahobbs.github.io/javascript-build/Makefile.base))
$(eval $(call WGET, https://craigahobbs.github.io/javascript-build/jsdoc.json))


# The application is published by the project's top-level makefile
GHPAGES_SRC :=


# Lint the command line and the tools, too. The "id-length" rule is off for the coordinate names "x", "y", and "z" -
# they're the model's.
LINT_ARGS := --disable id-length bin/ lib/ test/ tools/


# The viewer's modules are covered - the planning tools' modules that the application imports (to plan a road in the
# browser) are covered by the planning tools' tests
C8_ARGS := --100 --all --src lib/ --src test/


# Include javascript-build
USE_JSDOM := 1
include Makefile.base


# The maintainer's own packages are exempt from the minimum release age
RELEASE_AGE_EXCLUDE := schema-markdown


# The local web server port
PORT ?= 8080


clean:
	rm -rf Makefile.base jsdoc.json


help:
	@echo '            [app|run]'
	@echo ''
	@echo '  make run [FILE=<plan.json>]    View a road plan in the browser'
	@echo '  make app                       Stage the application (build/app/)'


# Stage the application - the page, its stylesheet, its source modules, and the schema-markdown package's (the page's
# import map resolves "schema-markdown/" there - its "encode" module isn't the application's). The command line's
# module, and the web site's staging's and service worker's (the top-level makefile's "site"), aren't part of the
# application. The project's web site stages it, with the planning tools (the top-level makefile's "site").
.PHONY: app
app: build/npm.build
	rm -rf build/app/
	mkdir -p build/app/schema-markdown/
	cp -R index.html app.css sageroad.svg lib build/app/
	rm build/app/lib/cli.js build/app/lib/offline.js build/app/lib/webSite.js
	cp -R node_modules/schema-markdown/lib build/app/schema-markdown/
	rm build/app/schema-markdown/lib/encode.js


# View a road plan in the browser - the application is served with the plan's directory, so the plan (and its map
# image) can be fetched, and opened in the browser (macOS, Linux, and Windows)
.PHONY: run
run: app
ifeq ($(FILE),)
	node tools/serve.js build/app $(PORT) --open
else
	@test -f "$(FILE)" || (echo 'error: "$(FILE)" does not exist' && exit 1)
	node tools/serve.js build/app $(PORT) --open --plan "$(abspath $(FILE))"
endif
