
GPU Lava Simulation Technical Specification (WebGL2 / Three.js)

Objective: Offload the Virtual Pipe Shallow Water solver, Bingham Plastic rheology, thermal advection, and Stefan-Boltzmann cooling entirely to the GPU using Ping-Pong Framebuffer Object (FBO) rendering (GPUComputationRenderer in Three.js).
Moving the simulation to the GPU eliminates CPU-to-GPU DataTexture uploads every frame and scales comfortably to 512x512 or 1024x1024 grids at 60 FPS.

1. GPU Memory Layout (Floating-Point Render Targets)

WebGL2 requires THREE.HalfFloatType or THREE.FloatType textures (with EXT_color_buffer_float enabled). Because a single simulation step cannot read from and write to the same texture simultaneously, State and Flux use double-buffered (Ping-Pong) WebGLRenderTarget pairs.

Texture Buffer	Type	Channel R	Channel G	Channel B	Channel A
uTerrainTex	Static (Float32)	Base Terrain Elevation (z)	Solidified Lava Crust Thickness (\(h_{\text{crust}}\))	Surface Roughness / Friction	Vent / Emitter Rate
uStateTex (Ping-Pong)	Dynamic (Float32)	Active Molten Depth (\(h_{\text{lava}}\))	Temperature in Kelvin (T)	Flow Speed Magnitude (\(\Vert{}\vec{v}\Vert{}\))	Crust Age / Cooled Ratio
uFluxTex (Ping-Pong)	Dynamic (Float32)	Outflow Flux Left (\(f_{L}\))	Outflow Flux Right (\(f_{R}\))	Outflow Flux Top (\(f_{T}\))	Outflow Flux Bottom (\(f_{B}\))


2. Multi-Pass Shader Pipeline (Per Simulation Substep)

Run 4 to 8 substeps per rendered frame by binding full-screen quad passes sequentially.

Pass 1: Eruption & Terrain Accretion Pass

• Inputs: uTerrainTex (Read), uStateTex (Read)
• Outputs: uTerrainTex (Write), uStateTex (Write)
• Operations:
	1. Source Injection: Reads uTerrainTex.a (vent mask). Where > 0, adds molten volume to uStateTex.r and mixes eruption temperature (1423 K) by volume-weighted average.
	2. Crust Solidification: If uStateTex.g (T) ≤ 973 K (700°C) and uStateTex.r > 0.002:
		• Transfers a fraction \(\Delta h_{\text{freeze}}\) from uStateTex.r into uTerrainTex.g (\(h_{\text{crust}}\)).
		• This permanently raises the effective ground height (\(z_{\text{total}} = z_{\text{base}} + h_{\text{crust}}\)) so future lava flows divert around hardened basalt.

Pass 2: Virtual Pipe Flux & Bingham Rheology Pass

• Inputs: uTerrainTex, uStateTex, uFluxTex (Read)
• Outputs: uFluxTex (Write)
• Operations:
	1. Samples self and 4 cardinal neighbors (L, R, T, B) using texelFetch or uv ± vec2(dx, dy).
	2. Computes total surface elevation for self and each neighbor:
\(H=uTerrainTex.r+uTerrainTex.g+uStateTex.r\)
	3. Calculates temperature-dependent Bingham Yield Strength (\(\tau _{y}\)) and critical thickness (\(h_{\text{crit}}\)):
\(h_{\text{crit}}=\frac{\tau _{y}(T)}{\max (0.05,|{}\Delta H|{}/\Delta x)}\)
	4. Updates fluxes \(f_{L,R,T,B}\): if \(h_{\text{lava}} < h_{\text{crit}}\) or Δ H ≤ 0, damps flux rapidly (f ← 0.25 f) to form levees; otherwise accelerates via gravity.
	5. Volume Conservation Clamp: Scales down all 4 outflow fluxes proportionally if \((f_L + f_R + f_T + f_B)\Delta t > h_{\text{lava}} \cdot \Delta x^2\).

Pass 3: Mass Transport, Thermal Advection & T⁴ Cooling Pass

• Inputs: uStateTex (Read), uFluxTex (Read from Pass 2)
• Outputs: uStateTex (Write)
• Operations:
	1. Divergence Update: Reads outgoing fluxes from self (uFluxTex(uv)) and incoming fluxes from neighbors' opposing channels (uFluxTex(uv - dx).g, uFluxTex(uv + dx).r, etc.). Updates new depth \(h_{\text{lava}}^{\prime }\).
	2. Upwind Thermal Advection: Computes volume-weighted temperature from remaining self volume plus incoming neighbor volumes.
	3. Stefan-Boltzmann Cooling: Applies radiative heat loss inversely proportional to thickness:
\(T^{\prime }=T-\frac{k_{\text{rad}}(T^{4}-T_{\text{amb}}^{4})\Delta t}{\max (0.05,h_{\text{lava}}^{\prime })}\)
	4. Stores velocity magnitude \(\Vert{}\vec{v}\Vert{}\) in uStateTex.b to drive UV distortion in the visual render pass.

3. Rendering Pass (Zero-Copy Vertex & Fragment Shading)

Because the simulation textures already reside in VRAM, the final render pass reads uTerrainTex and uStateTex directly—zero CPU readbacks required.
• Geometry: Single subdivided PlaneGeometry (512x512 segments) or hardware-tessellated grid.
• Vertex Shader:
	• Displaces position.y to uTerrainTex.r + uTerrainTex.g + uStateTex.r.
	• Computes dynamic surface normals on the fly using central finite differences across neighboring texels of the combined heightfield.
• Fragment Shader:
	• Three-Material Blending:
		1. Base Terrain (uStateTex.r == 0 and uTerrainTex.g == 0): Rock/soil PBR material.
		2. Solidified Basalt Crust (uTerrainTex.g > 0 and uStateTex.r < 0.005): Dark, porous cooled pahoehoe/aa rock texture with high roughness.
		3. Active Molten Lava (uStateTex.r >= 0.005): Maps Kelvin temperature (973 K → 1423 K) to blackbody emission colors, modulated by animated procedural Voronoi/FBM crust cracks advected by uStateTex.b (flow velocity).
• Post-Processing: UnrealBloomPass configured with a high luminance threshold (> 1.0) so only HDR molten cracks emit glow onto surrounding dark basalt.

4. Technical Constraints & Edge Cases

• WebGL2 Extension Requirement: Verify renderer.capabilities.isWebGL2 and check gl.getExtension('EXT_color_buffer_float') at startup; fall back to THREE.HalfFloatType if full 32-bit float render targets are unsupported on mobile GPUs.
• Precision Drift on Kelvin T⁴: Computing T⁴ directly in HalfFloatType (16-bit) overflows (1423^4 ≈ 4.1e12, well above FP16 max 65504). Always normalize temperature to [0.0, 1.0] inside textures (T_norm = (T - 298.15) / 1200.0) and reconstruct Kelvin inside the shader ALU (which runs at 32-bit precision).
• Boundary Conditions: Set THREE.ClampToEdgeWrapping on all FBO textures and force fluxes to 0.0 at uv.x <= texelSize or uv.x >= 1.0 - texelSize to prevent lava wrapping across map edges.
• CPU Collision Queries (Optional): If gameplay objects (player, vehicles) need to know lava depth at (x, z), do not call gl.readPixels synchronously (stalls the pipeline). Either use WebGL2 asynchronous PixelBufferObject (PBO) readbacks 1–2 frames delayed, or keep a coarse 64x64 CPU approximation.

5. Recommended Implementation Stack

• Core Engine: three (THREE.GPUComputationRenderer from three/examples/jsm/misc/GPUComputationRenderer.js)
• Language: TypeScript (strict: true) with .glsl shader imports (vite-plugin-glsl or raw string literals)
• Post-Processing: postprocessing (by pmndrs) or Three.js EffectComposer + UnrealBloomPass
Would you like me to generate:
The complete Three.js GPUComputationRenderer TypeScript setup implementing these 3 shader passes?The GLSL fragment & vertex shaders for the zero-copy dynamic normal and blackbody crust rendering?
