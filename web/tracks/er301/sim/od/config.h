#pragma once
// Wirewood stand-in (see od/sim.h). On the ER-301 a frame is 128 samples (FRAMELENGTH).
#include <od/sim.h>

#define FRAMELENGTH ((int)(4 * (globalConfig.frameLength / 4)))
