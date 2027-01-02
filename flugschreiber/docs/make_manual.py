#!/usr/bin/env python3
"""Builds "Flugschreiber Manual.pdf" from manual.html.

  python3 docs/make_manual.py [<folder>]     <folder>: take new pictures from the snapshots of a test run (OUT=<folder> tests/run.sh)

The notes in the pictures are the invented ones of the tests. Chrome prints the PDF.
"""
import os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
html = os.path.join(HERE, "manual.html")
if len(sys.argv) > 1:
    for name in sorted(set(re.findall(r'src="img/([^"]+)\.jpg"', open(html).read()))):
        # without the bottom line: in a test run it shows the path of the test folder
        subprocess.run(["sips", "--cropOffset", "1", "0", "-c", "1584", "2560", "-Z", "1600", "-s", "format", "jpeg", "-s", "formatOptions", "80", os.path.join(sys.argv[1], name + ".png"),
                        "--out", os.path.join(HERE, "img", name + ".jpg")], check=True, capture_output=True)
pdf = os.path.join(HERE, "Flugschreiber Manual.pdf")
subprocess.run(["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "--headless=new", "--disable-gpu", "--no-pdf-header-footer",
                "--allow-file-access-from-files", f"--print-to-pdf={pdf}", "file://" + html], check=True, capture_output=True)
print(pdf)
