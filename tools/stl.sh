#!/bin/sh
# Run from any directory. Requires OpenSCAD. Writes eight separate parts.
set -eu
root="$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)"
dest="${1:-$root/build}"
mkdir -p "$dest"
for id in 0 1 13 14; do
    for part in base cap; do
        openscad -o "$dest/${id}_${part}.stl" -D "id=$id" -D "part=\"$part\"" "$root/hardware/coupon.scad"
    done
done
