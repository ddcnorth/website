"""Optional full-density USGS EPT extraction for the wildfire close-up."""
import argparse
import base64
import gzip
import json
from pathlib import Path

import numpy as np
from plumas import PROJECTS, SITES, crop, terrain


# This 20 m window includes an opening on the eastern side of the 200 m survey.
# Bounds are metres from the survey centre, positive east and north.
WEST, SOUTH, SIZE = 52, -35, 20


def extract(index, scan, cache, datum):
    project = PROJECTS[index]
    assert scan["project"] == project
    points = crop(project, SITES["forest"], cache)
    ground = terrain(points)
    x, y = points[:, 0] - WEST, points[:, 1] - SOUTH
    inside = (x >= 0) & (x < SIZE) & (y >= 0) & (y < SIZE)
    p = points[inside & np.isin(points[:, 3], [1, 2])]
    h = p[:, 2] - ground(p[:, :2])
    valid = np.isfinite(h) & (h >= -1) & (h < 75)
    p, h = p[valid], np.maximum(0, h[valid])
    x, y = p[:, 0] - WEST, p[:, 1] - SOUTH
    # Match every maximum to the independent published 200 m survey grid.
    cells = np.full((SIZE, SIZE), -1)
    np.maximum.at(cells, (y.astype(int), x.astype(int)), np.rint(h * 100).astype(int))
    full = np.frombuffer(base64.b64decode(scan["canopy"]), "<i2").reshape(200, 200)
    row, col = 100 + SOUTH, 100 + WEST
    assert np.array_equal(cells, full[row:row+SIZE, col:col+SIZE])
    posts = np.frombuffer(base64.b64decode(scan["ground"]), "<i2").reshape(201, 201)
    surface = posts[row:row+SIZE+1, col:col+SIZE+1]
    assert (surface != -32768).all()
    # Retain original metre-cell membership when rounding XY to millimetres.
    xy = np.floor(np.column_stack([x, y]) * 1000)
    zh = np.rint(np.column_stack([p[:, 2] - datum, h]) * 100)
    assert np.max(np.abs(zh)) < 32768
    returns = np.column_stack([xy, zh]).astype("<i2")
    year = scan["days"][0][:4]
    path = Path("../../assets/stories/forest-inventory") / f"fire-scan-{year}.bin"
    path.write_bytes(surface.tobytes() + returns.tobytes())
    print(year, len(returns), "returns,", (cells >= 1000).sum(), "tall cells")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("cache", type=Path)
    args = parser.parse_args()
    args.cache.mkdir(exist_ok=True, parents=True)
    data = Path("../../../PGMaps/public/data/lidar/plumas/forest.json.gz")
    survey = json.loads(gzip.decompress(data.read_bytes()))
    for i, flight in enumerate(survey["scans"]):
        extract(i, flight, args.cache, survey["z"])
