#pragma once
// Wirewood stand-in (see od/sim.h) for the firmware's big heap: the large, slow memory that delay lines and samples
// come from. Like the real one it hands back 0 when it can't give what was asked; here that's anything over 64 MB.
#include <stdlib.h>

namespace od
{
  class BigHeap
  {
  public:
    static char *allocate(int bytes) { return bytes > 0 && bytes <= 64 * 1024 * 1024 ? (char *)malloc(bytes) : 0; }
    static char *allocateZeroed(int bytes) { return bytes > 0 && bytes <= 64 * 1024 * 1024 ? (char *)calloc(bytes, 1) : 0; }
    static void free(char *ptr) { ::free(ptr); }
  };
}
