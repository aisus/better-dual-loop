# Better Dual Loop: the mods blob, development images, the tests and the analysis of NUX's
# firmware. Needs GNU make. `make` alone lists the targets. Local paths come from env.local (copy
# env.example) or the environment, else the defaults below. The page: npm run dev, and
# npm run build after make blob.

-include env.local

SHELL := /bin/bash

# The Arm GNU Toolchain 14.2.rel1 (the folder with bin/arm-none-eabi-gcc), else from the PATH.
MODS_TOOLCHAIN ?= $(wildcard $(HOME)/tools/arm-gnu-toolchain-14.2.rel1-x86_64-arm-none-eabi)
GHIDRA_HOME ?= $(HOME)/tools/ghidra_12.1.4_PUBLIC
export MODS_TOOLCHAIN GHIDRA_HOME

CROSS := $(if $(MODS_TOOLCHAIN),$(MODS_TOOLCHAIN)/bin/)arm-none-eabi-
MODS ?= build/mods
NAMES := firmware/v2.2.0/symbols.ld
OFFICIAL := firmware/official/V2.2.0/NML-3DLSFirmwareV2.2.0.bin
UNPACKED := build/v2.2.0
PROJECT ?= build/ghidra
export GHIDRA_PROJECT := $(CURDIR)/$(PROJECT)

# The blob is linked at 0x4E200, right after NUX's code (mod/src/mods.ld), with no C library: only
# the code in mod/src/ and the firmware's own functions and data ($(NAMES)).
CFLAGS := -mcpu=cortex-m7 -mthumb -mfpu=fpv5-d16 -mfloat-abi=hard \
	-Os -ffreestanding -fno-builtin -nostdlib -fno-common \
	-Wall -Wextra -Werror -std=c11
SOURCES := $(sort $(wildcard mod/src/*.c))
# The release's version, which STATUS.TXT names (mod/src/drum_patterns.c).
RELEASE := $(shell sed -n 's/^ *"version": "\(.*\)",$$/\1/p' release.json)

.DEFAULT_GOAL := help
.PHONY: help setup fetch-official check-official blob test test-page lint leaks image unpack \
	ghidra names patterns art clean

help:
	@echo "make setup            the Node packages, and the Chromium of the page's browser tests"
	@echo "make fetch-official   NUX's zips from NUX's server, the image and the updater unpacked"
	@echo "make check-official   NUX's files against firmware/SHA256SUMS"
	@echo "make blob             the mods blob, its symbols and disassembly ($(MODS)/)"
	@echo "make test             the tests (those that need NUX's files skip without them)"
	@echo "make test-page        the page in a browser"
	@echo "make lint             ESLint and Prettier, then the leak check"
	@echo "make leaks            the leak check"
	@echo "make image OUT=firmware/patched/<name>.bin [DEV=V2.2.0-DEV1.5]"
	@echo "                      a development image, DEV marks it on the boot screen"
	@echo "make unpack           NUX's image into $(UNPACKED)/, with the RAM images"
	@echo "make ghidra           a new Ghidra project ($(PROJECT)/) with the names of $(NAMES)"
	@echo "make names            compare the Ghidra project's names with $(NAMES)"
	@echo "make patterns         build/patterns.tsv: every change of the patch with a pattern, for a port"
	@echo "make art              the mod's pictures (mod/images/)"
	@echo "make clean            the blob's build (build/mods/), nothing else"

setup:
	npm ci
	npx playwright-core install chromium

check-official:
	cd firmware && sha256sum -c --ignore-missing SHA256SUMS

# NUX's zips from NUX's own links, and the image and the updater from the Windows zip, at the
# paths of firmware/SHA256SUMS. Each file is written as .part and gets its name only with the
# SHA-256 listed there. A file already there is never fetched again.
OFFICIAL_URL := https://nux.cherubtechnology.com/download/Firmware/Effects/Monarch/DualLoopStereo
OFFICIAL_ZIPS := $(addprefix firmware/official/NUX_DualLoopStereo_FW_V2.2.0_,Windows.zip macOS.zip)
UNZIPPED := $(OFFICIAL) firmware/official/V2.2.0/MIDI_DFU_Updater.exe
CHECKED = echo "$$(awk '$$2 == "$(@:firmware/%=%)" { print $$1 }' firmware/SHA256SUMS)  $@.part" \
	| sha256sum -c && mv $@.part $@

fetch-official: $(OFFICIAL_ZIPS) $(UNZIPPED)

$(OFFICIAL_ZIPS):
	@mkdir -p $(@D)
	curl --fail --location --retry 3 --silent --show-error -o $@.part $(OFFICIAL_URL)/$(@F)
	@$(CHECKED)

$(UNZIPPED): | $(firstword $(OFFICIAL_ZIPS))
	@mkdir -p $(@D)
	unzip -p $| '*/$(@F)' > $@.part
	@$(CHECKED)

blob: $(MODS)/mods.bin $(MODS)/mods.sym $(MODS)/mods.lst

$(MODS)/mods.elf: $(SOURCES) $(wildcard mod/src/*.h mod/src/*.ld) $(NAMES) Makefile release.json
	@mkdir -p $(MODS)
	$(CROSS)gcc $(CFLAGS) -DRELEASE='"$(RELEASE)"' -I mod/src -T mod/src/mods.ld -L $(dir $(NAMES)) \
		-Wl,-Map,$(MODS)/mods.map -o $@ $(SOURCES)

$(MODS)/mods.bin: $(MODS)/mods.elf
	$(CROSS)objcopy -O binary -j .text $< $@

# The addresses of the functions the patch hooks in (mod/hooks.ts), and of the firmware's.
$(MODS)/mods.sym: $(MODS)/mods.elf
	$(CROSS)nm -n $< > $@

$(MODS)/mods.lst: $(MODS)/mods.elf
	$(CROSS)objdump -d --no-show-raw-insn $< > $@

test:
	npm test

test-page:
	npm run test:page

lint:
	npm run lint
	$(MAKE) leaks

leaks:
	node tools/leaks.ts $(if $(LEAKS_EXTRA),--extra $(LEAKS_EXTRA))

image:
	@test -n "$(OUT)" || { echo "usage: make image OUT=firmware/patched/<name>.bin [DEV=V2.2.0-DEV1.5]"; exit 2; }
ifdef DEV
	node tools/art.ts --version $(DEV) --out build/dev-images
	node tools/image.ts --images build/dev-images $(OFFICIAL) $(OUT)
else
	node tools/image.ts $(OFFICIAL) $(OUT)
endif

unpack:
	node tools/firmware.ts unpack $(OFFICIAL) $(UNPACKED)

ghidra: unpack
	mkdir -p $(PROJECT)
	$(GHIDRA_HOME)/support/analyzeHeadless $(PROJECT) nml3dls_v2.2.0 -overwrite \
		-import $(UNPACKED)/code.bin -processor ARM:LE:32:Cortex -cspec default \
		-loader BinaryLoader -loader-baseAddr 0x0 > build/ghidra-import.log 2>&1 \
		|| { tail -20 build/ghidra-import.log; exit 1; }
	GHIDRA_WRITE=1 node tools/ghidra.ts ImportSymbols.java $(CURDIR)/$(NAMES)

names:
	node tools/ghidra.ts ExportSymbols.java $(CURDIR)/build/names.ld
	diff build/names.ld <(grep -E '^\w+ = ' $(NAMES)) && echo "the project's names are $(NAMES)'s"

patterns:
	node tools/patterns.ts $(OFFICIAL)

art:
	node tools/art.ts

# A variable's value: tools and tests ask make for its paths through it (make -s print-CROSS).
print-%:
	@echo '$($*)'

# Only the blob's build: the Ghidra project, decompiles in build/ and firmware/patched/ stay.
clean:
	rm -rf build/mods
