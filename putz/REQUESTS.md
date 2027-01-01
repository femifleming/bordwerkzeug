# Requests

The user's own words, newest last.

## 2026-12-03

> redesing buth putz and umeiltung to also be in the aesthetic of luftlinie ... make sure these changes dont change the funtionality of the apps and plugins. make sure they all still work.

Done the same day for the Windows / Linux putz (`cross/`): the same look as the Mac putz, and a build of its own (no longer a target of the faltung build).

## 2027-01-01

> can you also fix bugs in putz and add featurs that let me scan for clutter and delte stuff from external drives as well, apple backups have a lot of unnessacary stuff that i wont need, so this needs to scan though those on my external drive and delete them. also add security features. also, for all apps in the utilites bundle https://github.com/femifleming/bordwerkzeug i want there to be no mac top bar with the three dots on the left, i just want the apps to be floating.

New pages on the Mac: drives (dr8: .DS_Store, ._ files, the drive's bin, spotlight index per external drive; large/old and duplicates on that drive), backups (bk9: time machine backups through tmutil only, the newest always kept; local snapshots; iphone backups to the bin), security (sc10: not an antivirus; gatekeeper, SIP, firewall, filevault, startup items with signer and flags, put aside and restore, downloads with origin). No title bar or traffic lights on Mac, Windows and Linux. Bugs fixed: trashed global agents no longer overwrite each other, a race in Shell.run, the guard now refuses a whole drive and time machine folders. Self-test: `putz --guardtest [/Volumes/scratch]`.
