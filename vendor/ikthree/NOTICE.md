# Vendored IK-threejs

Source: [upf-gti/IK-threejs](https://github.com/upf-gti/IK-threejs), pinned upstream commit `7898f4a82c86adf5968d62b807b55e8884c6a29d`.

The upstream MIT licence is reproduced in [LICENSE](./LICENSE). The source is retained as JavaScript and imports the project's installed Three.js dependency.

## Local patches

1. **Hinge-axis singularity:** upstream tested `dot < -0.9999 && dot > 0.9999`, an impossible conjunction. It now tests `Math.abs(dot) > 0.9999`, correctly handling both parallel and anti-parallel swing vectors before projection onto the hinge plane.
2. **Wrapped hinge-boundary continuity:** upstream selected the nearest wrapped hinge limit independently on every solve. Near the bisector of a forbidden angular arc, tiny target changes could alternate between opposite endpoints. The vendored hinge now retains its previous endpoint choice inside a 0.12-radian hysteresis band; it still switches when the requested angle clearly favours the other endpoint. This is branch selection, not pose smoothing.
3. **Optional iteration configuration:** upstream applied `Math.max(1, options.iterations) ?? this.iterations`; when `iterations` was omitted, this evaluated to `NaN` rather than preserving the default. The vendored version changes the iteration count only when the option is supplied.

No FABRIK or CCD algorithm has been reimplemented. These are surgical corrections to the pinned upstream solver. Keep the upstream commit and both patches documented when updating the vendored source.
