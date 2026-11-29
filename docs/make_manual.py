#!/usr/bin/env python3
"""Builds "umleitung Manual.pdf" from manual.html (Spreekbuis's manual look).

  python3 docs/make_manual.py [--shots]     --shots: new pictures first, from the built app (build/…/umleitung.app)

The pictures in docs/img are the app's own (umleitung --screenshots <dir> --demo); the PDF is printed by Chrome.
"""
import os, subprocess, sys, shutil, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
APP = os.path.join(ROOT, "build", "umleitung_artefacts", "Release", "umleitung.app", "Contents", "MacOS", "umleitung")
KEEP = ["umleitung-0-sessions", "umleitung-1-system-eq", "umleitung-2-virtual-devices", "umleitung-3-meters", "umleitung-5-plug-ins",
        "umleitung-6-settings", "umleitung-eq-1", "umleitung-eq-3", "umleitung-block-peq", "umleitung-block-recorder"]

if "--shots" in sys.argv:
    tmp = tempfile.mkdtemp()
    subprocess.run([APP, "--screenshots", tmp, "--demo"], check=True, timeout=300)
    os.makedirs(os.path.join(HERE, "img"), exist_ok=True)
    for k in KEEP:
        shutil.copy(os.path.join(tmp, k + ".png"), os.path.join(HERE, "img", k + ".png"))
    shutil.rmtree(tmp)

chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
pdf = os.path.join(HERE, "umleitung Manual.pdf")
subprocess.run([chrome, "--headless=new", "--disable-gpu", "--no-pdf-header-footer", "--allow-file-access-from-files",
                f"--print-to-pdf={pdf}", "file://" + os.path.join(HERE, "manual.html")], check=True, capture_output=True)
print(pdf)
