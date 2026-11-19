/* oled.h: a 128 x 64 screen for C, for Wirewood's pixels lessons.
 *
 *   show(fb)    print one frame of your framebuffer; the bench draws it on its OLED
 *
 * What it prints: "F <bytes>", then 64 lines of 128 hex digits (0-f), one digit a pixel.
 * show( ) tells the shape of your framebuffer by its size:
 *   8192 bytes  one byte a pixel:      fb[y * W + x]  (or fb[y][x])
 *   4096 bytes  two pixels a byte, packed as the Teletype's screen.c does:
 *               the left pixel in the low four bits, the right one in the high four
 *   1024 bytes  one bit a pixel, in 8-row pages: fb[(y / 8) * W + x], bit (y % 8), page 0 at the top
 *               (the Octatrack's panel works in pages like this; AERIA puts page 7 at the top)
 * At most OLED_FRAMES frames are printed (20), so the answer stays small. */
#ifndef OLED_H
#define OLED_H
#include <stdio.h>
#include <stdint.h>
#include <string.h>
#ifndef W
#define W 128
#endif
#ifndef H
#define H 64
#endif
#ifndef OLED_FRAMES
#define OLED_FRAMES 20
#endif
static int oled_shown;
static void oled_show(const uint8_t *fb, unsigned long bytes)
{
    if (oled_shown++ >= OLED_FRAMES) return;
    printf("F %lu\n", bytes);
    for (int y = 0; y < 64; y++) {
        char row[129];
        for (int x = 0; x < 128; x++) {
            int v;
            if (bytes == 4096) { uint8_t b = fb[(y * 128 + x) / 2]; v = (x & 1) ? b >> 4 : b & 15; }
            else if (bytes == 1024) v = (fb[(y / 8) * 128 + x] >> (y % 8)) & 1 ? 15 : 0;
            else v = fb[y * 128 + x] > 15 ? 15 : fb[y * 128 + x];
            row[x] = "0123456789abcdef"[v];
        }
        row[128] = 0;
        puts(row);
    }
}
/* show(fb) needs the array itself (not a pointer to it) so it can measure it */
#define show(fb) oled_show((const uint8_t *)(fb), (unsigned long)sizeof(fb))
#endif
