#pragma once
// as in the firmware's hal/ops.h
#define MIN(x, y) ((x) < (y) ? (x) : (y))
#define MAX(x, y) ((x) < (y) ? (y) : (x))
#define CLAMP(x0, x1, x) MAX(x0, MIN(x1, x))
