---
title: "First-Person Organism Immersion Camera"
abstract: "This document describes an organism-attached first-person observer camera for selected fish, its gaze controls and transitions, and the boundary between presentation transforms and authoritative simulation state."
domain: interaction
tags: ["first-person camera", "observer", "rendering", "interaction"]
authors: []
authorshipStatus: unknown
implementationStatus: not-assessed
evidenceClass: not-assessed
lastReviewed: null
relatedEntries: []
references: []
---

# First-Person Organism Immersion Camera

**Status:** presentation feature  
**Scope:** organism-attached first-person viewing for selected fish (boids). This camera is an observer, not a simulation actor.

## Interaction

- Select a fish and choose **First Person** in its organism dossier.
- The camera origin follows the selected fish's interpolated render position and is placed just beyond the cranial pole of the current generic fish mesh.
- The fish's rendered quaternion supplies the reference frame. Fish local +X is forward, +Y dorsal and +Z lateral-right; Three.js cameras look along local -Z.
- Mouse position over the WebGL canvas controls bounded gaze: yaw ±60° and pitch ±30°. The pointer is not captured or locked. Moving outside the canvas does not affect gaze; leaving the canvas smoothly recentres it.
- **Recenter** returns the gaze to the fish's forward direction.
- The fish's own banking remains in the reference frame. There is no independent roll control.
- Entering first-person mode blends from the current camera pose over approximately 0.65 seconds; leaving it hands the current gaze and position back to the existing external camera damping. Switching the selected fish while immersed also blends to the new organism.
- The existing external follow camera and aquarium presets remain available. First-person mode can only be enabled for a selected boid.

## Presentation and simulation boundary

The camera consumes the exact interpolated position and banked quaternion written to the selected fish's instanced mesh during the same render frame. It does not use the slower React telemetry refresh, raw un-interpolated coordinates, or a separately reconstructed heading.

Mouse input changes only camera yaw and pitch. It does not modify boid position, velocity, heading, steering, ecological state, or temporal coordinate. The feature does not alter terrain, flora, biomechanics, or any simulation solver.

The renderer retains each boid's last valid orientation when its speed falls below the heading-update threshold. A stationary or gliding boid therefore does not snap to an identity quaternion. The cache is keyed by the boid object in a WeakMap, so it does not retain removed organisms.

## Verification contract

The unit tests in `tests/first_person_camera.test.ts` verify:

1. Fish +X forward maps to camera -Z forward under arbitrary fish rotation.
2. Mouse yaw/pitch are finite and clamped to the configured angular envelope.
3. Camera pose offsets are transformed in the rendered fish frame.
4. The camera-math module accepts only rendered transforms and does not import or mutate simulation state.

Browser-level acceptance must still verify pointer scoping, pause/resume, organism changes, tracking-camera transitions, and steep/near-zero-velocity movement.
