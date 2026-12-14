# Simple6502

Simple6502 is a a Commodore 64 and 6502 emulator I wrote from scratch in JavaScript. It consists of a custom 6502 emulator, most of the C64's VIC-2 graphics support and reading from a virtual disk drive along with D64 loading. It currently lacks support for audio and for writing to the disk because of how long it has taken me to get here and the limited amount of time I have had to work on this project. The emulator supports both PAL and NTSC, custom emulation speed as well as various other debugging utilities.

## Why?

I created Simple6502 because I wanted to learn about emulating the 6502 and how the Commodore 64 works.

## Testing
It comes preloaded with 2 example games that I think it has full support for. Select them in the disk drive box and click load example to see them in action. You can also upload a .D64 file and load it yourself (with `LOAD "*", 8` and `RUN`).

## Support

This supports running any C64 assembly program and basic program. However, I have not fully finished the VIC-2 and the disk drive. They were incredibly challenging to build and to debug, and they are still missing features. A lot of simple games will run on this emulator, but some more complicated ones and demoscenes do not fully work.<