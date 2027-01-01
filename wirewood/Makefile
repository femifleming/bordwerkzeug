# Wirewood: make (builds build/Wirewood.app)   make install (copies it to /Applications)
#           make test (the engines' checks, in node)   make selftest (every track's checks, in the app)
#           make shot PAGE='#/track/orca' (a screenshot to build/shot.png)
#           make dev (the app reading web/ straight from this folder: edit a page, cmd-R)
APP = build/Wirewood.app
all: $(APP)
$(APP): app/main.swift app/Info.plist app/icon/AppIcon.icns $(shell find web -type f ! -name "Icon*")
	@mkdir -p $(APP)/Contents/MacOS $(APP)/Contents/Resources
	for a in arm64 x86_64; do swiftc -O -target $$a-apple-macos11.0 -o build/wirewood-$$a app/main.swift -framework Cocoa -framework WebKit || exit 1; done
	lipo -create build/wirewood-arm64 build/wirewood-x86_64 -output $(APP)/Contents/MacOS/Wirewood
	cp app/Info.plist $(APP)/Contents/
	cp app/icon/AppIcon.icns $(APP)/Contents/Resources/
	rm -rf $(APP)/Contents/Resources/web && cp -R web $(APP)/Contents/Resources/web
	find $(APP) -exec xattr -c {} \; 2>/dev/null || true   # Finder leftovers in web/ make codesign refuse the app
	codesign --force --deep -s - $(APP)
install: $(APP)
	rm -rf /Applications/Wirewood.app && ditto $(APP) /Applications/Wirewood.app
test:
	@ls tests/*.test.mjs | xargs -P 4 -n 1 node
selftest: $(APP)
	@d=$$(mktemp -d); find web/tracks -mindepth 1 -maxdepth 1 -type d | xargs -n 1 basename | xargs -P 6 -I% sh -c '$(APP)/Contents/MacOS/Wirewood --selftest % > '$$d'/%; echo "exit $$?" >> '$$d'/%'; \
	cat $$d/* | grep -v '^exit'; [ $$(cat $$d/* | grep -c '^exit 0') -eq $$(ls $$d | wc -l) ]   # six modules at a time
shot: $(APP)
	$(APP)/Contents/MacOS/Wirewood --shot build/shot.png '$(PAGE)'
dev: $(APP)
	WIREWOOD_WEB=$(CURDIR)/web $(APP)/Contents/MacOS/Wirewood
.PHONY: all install test selftest shot dev

e2e: $(APP)
	@d=$$(mktemp -d); for k in 1 2 3 4; do $(APP)/Contents/MacOS/Wirewood --e2e steps=$$k/4 > $$d/$$k & done; wait; cat $$d/*; ! grep -h "^FAIL" $$d/* && [ $$(grep -l "^(took" $$d/* | wc -l) -eq 4 ]
	$(APP)/Contents/MacOS/Wirewood --e2e verify
.PHONY: e2e
