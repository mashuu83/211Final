function initQuantumClockworkApp() {
    'use strict';
    const canvas = document.getElementById('glCanvas');
    const hudLayer = document.getElementById('hudLayer');
    const telemetryPill = document.getElementById('telemetryPill');
    console.log('"Iridescent Swirl" by &Toc on codepen - https://codepen.io/ol-ivier');

    function showDiagnostic(title, desc, logText = '') {
        const box = document.getElementById('fallbackMessage');
        if (!box) return;
        document.getElementById('fallbackTitle').textContent = title;
        document.getElementById('fallbackDesc').textContent = desc;
        const logEl = document.getElementById('fallbackLog');
        if (logText) {
            logEl.textContent = logText;
            logEl.style.display = 'block'
        } else {
            logEl.style.display = 'none'
        }
        box.style.display = 'flex'
    }

    function hideDiagnostic() {
        const box = document.getElementById('fallbackMessage');
        if (box) box.style.display = 'none'
    }
    let gl = null;
    let program = null;
    let uniforms = null;
    let emptyVao = null;
    const contextAttributes = {
        antialias: !1,
        alpha: !1,
        depth: !1,
        stencil: !1,
        powerPreference: 'low-power',
        preserveDrawingBuffer: !1
    };

    function createGLContext() {
        gl = canvas.getContext('webgl2', contextAttributes);
        if (!gl) {
            showDiagnostic('WebGL 2.0 unavailable', 'Your browser or graphics card does not support WebGL 2.0. Try enabling hardware acceleration in your browser settings.');
            return !1
        }
        if (gl.isContextLost()) {
            showDiagnostic('WebGL context lost at startup', 'The GPU context was lost immediately after creation. This can happen after a driver reset. Reload the page to retry.');
            return !1
        }
        return !0
    }

    function compileShader(type, source) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source.trim());
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            const info = gl.getShaderInfoLog(shader) || 'Unknown compilation error';
            gl.deleteShader(shader);
            throw new Error(info)
        }
        return shader
    }

    function buildProgram() {
        try {
            const vsSource = document.getElementById('vertex-shader').textContent;
            const fsSource = document.getElementById('fragment-shader').textContent;
            const vs = compileShader(gl.VERTEX_SHADER, vsSource);
            const fs = compileShader(gl.FRAGMENT_SHADER, fsSource);
            program = gl.createProgram();
            gl.attachShader(program, vs);
            gl.attachShader(program, fs);
            gl.linkProgram(program);
            if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
                const linkInfo = gl.getProgramInfoLog(program) || 'WebGL2 program link error';
                throw new Error(linkInfo)
            }
            gl.deleteShader(vs);
            gl.deleteShader(fs);
            uniforms = {
                resolution: gl.getUniformLocation(program, 'uResolution'),
                time: gl.getUniformLocation(program, 'uTime'),
                mouse: gl.getUniformLocation(program, 'uMouse'),
                shockOrigin: gl.getUniformLocation(program, 'uShockOrigin'),
                cameraOrbit: gl.getUniformLocation(program, 'uCameraOrbit'),
                zoom: gl.getUniformLocation(program, 'uZoom'),
                shockTime: gl.getUniformLocation(program, 'uShockTime'),
                modeWeights: gl.getUniformLocation(program, 'uModeWeights')
            };
            emptyVao = gl.createVertexArray();
            gl.bindVertexArray(emptyVao);
            return !0
        } catch (err) {
            console.error('WebGL2 Shader error:', err);
            showDiagnostic('GPU compilation error', 'The graphics driver reported an anomaly while compiling the shader:', err.message);
            return !1
        }
    }
    const SHOCK_LOCK_DURATION = 3.0;
    const DRAG_SIGN_X = -1;
    const DRAG_SIGN_Y = 1;
    const state = {
        mouseX: 0.0,
        mouseY: 0.0,
        targetMouseX: 0.0,
        targetMouseY: 0.0,
        orbitYaw: 0.35,
        orbitPitch: 0.18,
        targetYaw: 0.35,
        targetPitch: 0.18,
        zoom: 3.45,
        targetZoom: 3.45,
        isDragging: !1,
        lastPointerX: 0,
        lastPointerY: 0,
        pinchStartDist: 0,
        pinchStartZoom: 3.45,
        lastShockTimestamp: -10.0,
        shockLocked: !1,
        activeMode: 0,
        modeWeights: [1.0, 0.0, 0.0],
        targetModeWeights: [1.0, 0.0, 0.0],
        hudVisible: !0,
        shockOriginX: 0.0,
        shockOriginY: 0.0,
        pendingShockX: 0.0,
        pendingShockY: 0.0,
        pointerDownTime: 0,
        pointerDownX: 0,
        pointerDownY: 0,
        dragThresholdPx: 4 * (window.devicePixelRatio || 1)
    };
    const CLICK_MAX_DURATION_MS = 300;
    const CLICK_MAX_TOTAL_MOVE_FACTOR = 2;
    const renderScale = 0.55;

    function resizeCanvas() {
        const w = Math.max(1, Math.floor((window.innerWidth || document.documentElement.clientWidth || 800) * renderScale));
        const h = Math.max(1, Math.floor((window.innerHeight || document.documentElement.clientHeight || 600) * renderScale));
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h
        }
        if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
        state.dragThresholdPx = 4 * (window.devicePixelRatio || 1)
    }
    window.addEventListener('resize', resizeCanvas);

    function setMode(modeIndex) {
        state.activeMode = modeIndex;
        state.targetModeWeights = [modeIndex === 0 ? 1.0 : 0.0, modeIndex === 1 ? 1.0 : 0.0, modeIndex === 2 ? 1.0 : 0.0]
    }

    function toggleHud() {
        state.hudVisible = !state.hudVisible;
        hudLayer?.classList.toggle('hidden', !state.hudVisible)
    }
    let currentShaderTime = 0.0;

    function triggerShockwave(nx, ny) {
        if (state.shockLocked) return;
        if (typeof nx === 'number' && typeof ny === 'number') {
            state.shockOriginX = nx;
            state.shockOriginY = ny
        } else {
            state.shockOriginX = state.mouseX;
            state.shockOriginY = state.mouseY
        }
        state.lastShockTimestamp = currentShaderTime;
        state.shockLocked = !0
    }

    function updateNormalizedMouse(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        const nx = ((clientX - rect.left) / rect.width) * 2.0 - 1.0;
        const ny = -(((clientY - rect.top) / rect.height) * 2.0 - 1.0);
        state.targetMouseX = nx;
        state.targetMouseY = ny;
        return {
            nx,
            ny
        }
    }

    function bindInput() {
        canvas.addEventListener('pointerdown', (e) => {
            if (!e.isPrimary) return;
            state.isDragging = !0;
            state.lastPointerX = e.clientX;
            state.lastPointerY = e.clientY;
            state.pointerDownTime = performance.now();
            state.pointerDownX = e.clientX;
            state.pointerDownY = e.clientY;
            const norm = updateNormalizedMouse(e.clientX, e.clientY);
            if (norm) {
                state.pendingShockX = norm.nx;
                state.pendingShockY = norm.ny
            }
            try {
                canvas.setPointerCapture(e.pointerId)
            } catch (_) {}
        });
        canvas.addEventListener('pointermove', (e) => {
            if (!e.isPrimary) return;
            updateNormalizedMouse(e.clientX, e.clientY);
            if (state.isDragging) {
                const dx = e.clientX - state.lastPointerX;
                const dy = e.clientY - state.lastPointerY;
                state.lastPointerX = e.clientX;
                state.lastPointerY = e.clientY;
                const panSpeed = 0.0032 * (state.targetZoom / 3.45);
                state.targetYaw += DRAG_SIGN_X * dx * panSpeed;
                state.targetPitch += DRAG_SIGN_Y * dy * panSpeed
            }
        });

        function endPointerDrag(e) {
            if (!e.isPrimary) return;
            if (state.isDragging) {
                const dt = performance.now() - state.pointerDownTime;
                const totalMove = Math.hypot(e.clientX - state.pointerDownX, e.clientY - state.pointerDownY);
                const isClick = (dt < CLICK_MAX_DURATION_MS) && (totalMove < state.dragThresholdPx * CLICK_MAX_TOTAL_MOVE_FACTOR);
                if (isClick) {
                    triggerShockwave(state.pendingShockX, state.pendingShockY)
                }
            }
            state.isDragging = !1;
            try {
                if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
            } catch (_) {}
        }
        canvas.addEventListener('pointerup', endPointerDrag);
        canvas.addEventListener('pointercancel', endPointerDrag);
        canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            const zoomFactor = 1.0 + Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY) * 0.0012, 0.18);
            state.targetZoom = Math.min(5.7, Math.max(1.8, state.targetZoom * zoomFactor))
        }, {
            passive: !1
        });
        canvas.addEventListener('touchstart', (e) => {
            if (e.touches.length === 2) {
                state.isDragging = !1;
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                state.pinchStartDist = Math.hypot(dx, dy);
                state.pinchStartZoom = state.targetZoom
            }
        }, {
            passive: !0
        });
        canvas.addEventListener('touchmove', (e) => {
            if (e.touches.length === 2 && state.pinchStartDist > 0) {
                e.preventDefault();
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const dist = Math.hypot(dx, dy);
                if (dist > 0) {
                    const ratio = state.pinchStartDist / dist;
                    state.targetZoom = Math.min(5.7, Math.max(1.8, state.pinchStartZoom * ratio))
                }
            }
        }, {
            passive: !1
        });
        window.addEventListener('keydown', (e) => {
            if (e.key === 'h' || e.key === 'H') toggleHud();
            else if (e.code === 'Space') {
                e.preventDefault();
                triggerShockwave(state.mouseX, state.mouseY)
            } else if (e.key === '1') setMode(0);
            else if (e.key === '2') setMode(1);
            else if (e.key === '3') setMode(2);
        })
    }
    const targetFps = 30;
    const frameInterval = 1000 / targetFps;
    let startTime = 0;
    let lastFrameTime = 0;
    let lastRenderTick = 0;
    let frameCount = 0;
    let fpsAccumulator = 0;
    let rafId = null;
    let running = !1;

    function render(now) {
        if (!running) return;
        rafId = requestAnimationFrame(render);
        const elapsedSinceTick = now - lastRenderTick;
        if (elapsedSinceTick < frameInterval - 1.5) return;
        lastRenderTick = now - (elapsedSinceTick % frameInterval);
        const dt = Math.min(0.1, (now - lastFrameTime) * 0.001);
        lastFrameTime = now;
        currentShaderTime = (now - startTime) * 0.001;
        if (state.shockLocked && (currentShaderTime - state.lastShockTimestamp) >= SHOCK_LOCK_DURATION) {
            state.shockLocked = !1
        }
        canvas.classList.toggle('shock-locked', state.shockLocked);
        const lerpFactor = 1.0 - Math.exp(-dt * 7.5);
        state.mouseX += (state.targetMouseX - state.mouseX) * lerpFactor;
        state.mouseY += (state.targetMouseY - state.mouseY) * lerpFactor;
        state.orbitYaw += (state.targetYaw - state.orbitYaw) * lerpFactor;
        state.orbitPitch += (state.targetPitch - state.orbitPitch) * lerpFactor;
        state.zoom += (state.targetZoom - state.zoom) * lerpFactor;
        for (let i = 0; i < 3; i++) {
            state.modeWeights[i] += (state.targetModeWeights[i] - state.modeWeights[i]) * lerpFactor
        }
        gl.useProgram(program);
        gl.bindVertexArray(emptyVao);
        gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
        gl.uniform1f(uniforms.time, currentShaderTime);
        gl.uniform2f(uniforms.mouse, state.mouseX, state.mouseY);
        gl.uniform2f(uniforms.shockOrigin, state.shockOriginX, state.shockOriginY);
        gl.uniform2f(uniforms.cameraOrbit, state.orbitYaw, state.orbitPitch);
        gl.uniform1f(uniforms.zoom, state.zoom);
        gl.uniform1f(uniforms.shockTime, currentShaderTime - state.lastShockTimestamp);
        gl.uniform3f(uniforms.modeWeights, state.modeWeights[0], state.modeWeights[1], state.modeWeights[2]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        frameCount++;
        fpsAccumulator += dt;
        if (fpsAccumulator >= 0.6) {
            const fps = Math.min(targetFps, Math.round(frameCount / fpsAccumulator));
            if (telemetryPill) telemetryPill.textContent = `${fps} FPS`;
            frameCount = 0;
            fpsAccumulator = 0
        }
    }

    function startLoop() {
        if (running) return;
        running = !0;
        const now = performance.now();
        startTime = now;
        lastFrameTime = now;
        lastRenderTick = now - frameInterval;
        currentShaderTime = 0.0;
        state.shockLocked = !1;
        state.lastShockTimestamp = -10.0;
        resizeCanvas();
        rafId = requestAnimationFrame(render)
    }

    function stopLoop() {
        running = !1;
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null
        }
    }

    function bindContextEvents() {
        canvas.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            stopLoop();
            showDiagnostic('WebGL context lost', 'The GPU context was lost (driver reset, GPU switch, or system sleep). Attempting to restore…')
        }, !1);
        canvas.addEventListener('webglcontextrestored', () => {
            hideDiagnostic();
            if (!createGLContext()) return;
            if (!buildProgram()) return;
            startLoop()
        }, !1)
    }

    function init() {
        if (!createGLContext()) return;
        if (!buildProgram()) return;
        bindInput();
        bindContextEvents();
        resizeCanvas();
        startLoop();
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) stopLoop();
            else startLoop()
        })
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init)
    } else {
        init()
    }
}
initQuantumClockworkApp()