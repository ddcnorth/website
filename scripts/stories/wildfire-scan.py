"""Extract a sampled hillside and full-density plot from USGS EPT flights."""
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


def landscape(points, ground, posts, full, datum, year):
    # Match the crown-fit demo's terrain palette and lighting. Only the
    # ground is a surface. The vegetation retains actual USGS return XYZ.
    canopy = np.pad(full, ((0, 1), (0, 1)), mode="edge")
    colors = np.where((canopy > 500)[..., None], [97, 110, 83],
                      np.where((canopy >= 50)[..., None], [167, 153, 104], [170, 151, 121]))
    dy, dx = np.gradient(posts.astype(float))
    light = np.clip(0.85 + (dx-dy)*0.0035, 0.4, 1.2)
    # Cast shade from the measured heights across the underlying slope.
    shade = np.zeros_like(posts, dtype=bool)
    for d in range(1, 36):
        shade[:-d,d:] |= (posts[d:,:-d]+canopy[d:,:-d] > posts[:-d,d:]+d*120)
    light[shade] *= 0.57
    rgb = np.rint(colors * light[..., None]).astype('u1')
    valid = (np.abs(points[:,:2]) < 100).all(axis=1) & np.isin(points[:,3],[1,2])
    p = points[valid,:3]
    h = p[:,2]-ground(p[:,:2])
    keep = (h >= 0.5) & (h < 75)
    p, h = p[keep], h[keep]
    # One measured return per occupied 60 cm cube at overview scale.
    key = np.floor((p-[0,0,datum])/0.6).astype(np.int32) @ [1000000,1000,1]
    ids = np.unique(key, return_index=True)[1]
    cloud = np.column_stack([p[ids,:2], p[ids,2]-datum, h[ids]])
    path = Path("../../assets/stories/forest-inventory") / f"fire-landscape-{year}.bin"
    path.write_bytes(posts.tobytes()+rgb.tobytes()+np.rint(cloud*100).astype("<i2").tobytes())
    print(year, len(ids), "landscape points")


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
    landscape(points, ground, posts, full, datum, year)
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
