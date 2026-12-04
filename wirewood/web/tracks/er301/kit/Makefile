# An ER-301 package, made by Wirewood (the same steps as the firmware tutorial's makefiles and
# the Chloaelis / surialeuis mod.mk files).
#   make                                  for the emulator (testing/darwin/NAME-VERSION.pkg)
#   make ARCH=am335x PROFILE=release      for the module   (release/am335x/NAME-VERSION.pkg)
# SDKPATH is the firmware's source tree: its headers, SWIG glue and compiler settings.
PKGNAME ?= mine
PKGVERSION ?= 0.0.1
SDKPATH ?= er-301
PROFILE ?= testing
ARCH ?= darwin

ifeq ($(ARCH),am335x)
  TI_INSTALL_DIR ?= $(HOME)/ti
  include $(SDKPATH)/scripts/am335x.mk
else
  include $(SDKPATH)/scripts/darwin.mk
endif

OUT_DIR = $(PROFILE)/$(ARCH)
LIB_FILE = $(OUT_DIR)/lib$(PKGNAME).so
PACKAGE_FILE = $(OUT_DIR)/$(PKGNAME)-$(PKGVERSION).pkg
INCLUDES = . $(SDKPATH) $(SDKPATH)/arch/$(ARCH) $(SDKPATH)/emu

# -fno-tree-vectorize: GCC's own vector code promises alignments the module can't keep (it traps)
CFLAGS.common = -Wall -ffunction-sections -fdata-sections -fno-tree-vectorize \
  -Wno-unused-variable -Wno-unused-parameter -Wno-sign-compare
ifeq ($(ARCH),am335x)
  CFLAGS.arch = -mcpu=cortex-a8 -mfpu=neon -mfloat-abi=hard -mabi=aapcs -Dfar= -D__DYNAMIC_REENT__
  LFLAGS = -nostdlib -nodefaultlibs -r
else
  CFLAGS.arch = -Wno-deprecated-declarations -Wno-overloaded-virtual -march=armv8.2-a -fPIC
  LFLAGS = -shared -Wl,-undefined,dynamic_lookup
endif

# your own .cpp files (plain DSP functions) at full speed; the classes in your .h files are
# compiled inside the SWIG wrapper, at -Os, like every ER-301 package
CPP_SOURCES = $(wildcard *.cpp)
OBJECTS = $(addprefix $(OUT_DIR)/,$(CPP_SOURCES:.cpp=.o))
SWIG_WRAPPER = $(OUT_DIR)/$(PKGNAME)_swig.cpp
SWIG_OBJECT = $(OUT_DIR)/$(PKGNAME)_swig.o
SWIGFLAGS = -lua -no-old-metatable-bindings -nomoduleglobal -small -fvirtual $(addprefix -I,$(INCLUDES))

all: $(PACKAGE_FILE)

$(OUT_DIR)/%.o: %.cpp $(wildcard *.h)
	@mkdir -p $(@D)
	$(CPP) $(CFLAGS.common) $(CFLAGS.arch) -O3 -ffast-math $(addprefix -I,$(INCLUDES)) -std=gnu++11 -c $< -o $@

$(SWIG_WRAPPER): $(PKGNAME).cpp.swig $(wildcard *.h)
	@mkdir -p $(@D)
	$(SWIG) -c++ $(SWIGFLAGS) -o $@ $<

$(SWIG_OBJECT): $(SWIG_WRAPPER)
	$(CPP) $(CFLAGS.common) $(CFLAGS.arch) -Os $(addprefix -I,$(INCLUDES)) -I$(SDKPATH)/libs/lua54 -include cstdint -std=gnu++11 -c $< -o $@

$(LIB_FILE): $(SWIG_OBJECT) $(OBJECTS)
	$(CC) $(CFLAGS.common) $(CFLAGS.arch) -o $@ $^ $(LFLAGS)

$(PACKAGE_FILE): $(LIB_FILE) $(wildcard assets/*)
	@rm -f $@
	cd assets && zip -rq $(abspath $@) *
	zip -jq $@ $(LIB_FILE)
	@echo "made $@"

clean:
	rm -rf $(OUT_DIR)
.PHONY: all clean
