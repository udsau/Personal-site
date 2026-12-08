const TOTAL_STARS = 290;

const canvas = document.getElementById("starfield");
const ctx = canvas?.getContext("2d");
const heroTitleEl = document.querySelector("#hero .hero-title");

if (canvas && ctx) {
  let stars = [];
  let canvasStars = [];
  let shootingStars = [];
  let stardust = [];
  let width = 0;
  let height = 0;
  let lastTime = 0;
  let animationId = null;
  let shootingStarTimer = null;
  let lastDustTime = 0;
  let lastDustPos = { x: 0, y: 0 };

  // --- ROCKET TRANSIT DIRECTIONAL SPEED STATE ---
  let rocketBoostActive = false;
  let boostElapsed = 0;
  let boostDuration = 1300;
  let boostDirection = 1;

  window.triggerRocketBoost = function (direction = 1, duration = 1300) {
    if (reducedMotion.matches) return;
    boostDirection = direction;
    boostDuration = duration;
    boostElapsed = 0;
    rocketBoostActive = true;
  };

  window.launchShootingStar = function (startX, startY) {
    if (reducedMotion.matches || isEditMode) return;
    const x =
      typeof startX === "number" ? startX : Math.random() * width * 0.7;
    const y =
      typeof startY === "number" ? startY : Math.random() * height * 0.4;
    const fromClick = typeof startX === "number" && typeof startY === "number";

    shootingStars.push({
      x,
      y,
      length: fromClick ? 115 + Math.random() * 55 : 140 + Math.random() * 70,
      speed: fromClick ? 320 + Math.random() * 90 : 180 + Math.random() * 60,
      progress: 0,
      duration: fromClick ? 950 : 1600,
      angle: fromClick
        ? Math.PI / 5 + (Math.random() - 0.5) * 0.35
        : Math.PI / 4,
    });
  };

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  // --- Predictable Randomizer ---
  let seed = 1;
  function predictableRandom() {
    let x = Math.sin(seed++) * 10000;
    return x - Math.floor(x);
  }

  // --- CONSTELLATION STUDIO / PAINT STATE ---
  let isEditMode = false;
  let isStationaryStars = false;
  let defaultLines = [];
  let customStars = [];
  let userLines = [];
  let undoStack = [];
  let customStarCounter = 1;

  try {
    const savedStars = JSON.parse(
      localStorage.getItem("userConstellationStars") || "[]"
    );
    if (Array.isArray(savedStars)) {
      customStars = savedStars
        .filter(
          (s) =>
            s &&
            typeof s.id === "string" &&
            Number.isFinite(s.x) &&
            Number.isFinite(s.y)
        )
        .map((s) => ({
          ...s,
          radius: Math.min(1.5, Math.max(0.9, Number(s.radius) || 1.35)),
          glowSpread: Number.isFinite(s.glowSpread) ? Math.min(2, s.glowSpread) : 2,
          pulseDuration: 0,
          pulseElapsed: 0,
        }));
      for (const s of customStars) {
        const match = /^custom-(\d+)$/.exec(s.id);
        if (match) {
          customStarCounter = Math.max(
            customStarCounter,
            Number(match[1]) + 1
          );
        }
      }
    }
  } catch (_) {
    customStars = [];
  }

  try {
    const savedLines = JSON.parse(
      localStorage.getItem("userConstellationLines") || "[]"
    );
    if (Array.isArray(savedLines)) {
      userLines = savedLines.filter(
        (l) =>
          l &&
          Number.isFinite(l.x1) &&
          Number.isFinite(l.y1) &&
          Number.isFinite(l.x2) &&
          Number.isFinite(l.y2)
      );
    }
  } catch (_) {
    userLines = [];
  }

  function saveConstellationState() {
    localStorage.setItem("userConstellationLines", JSON.stringify(userLines));
    localStorage.setItem("userConstellationStars", JSON.stringify(customStars));
  }

  let selectedStar = null;
  let mousePos = { x: null, y: null };
  let mouseActive = false;

  // Activated ONLY when the user opens the "star canvas" tab
  window.setCanvasPaintMode = function (active) {
    isEditMode = active;
    isStationaryStars = active;
    selectedStar = null;

    if (active) {
      stardust = [];
    }

    if (reducedMotion.matches) {
      drawStars(0);
    }
  };

  const undoCanvasBtn = document.getElementById("undo-canvas-btn");
  const clearCanvasBtn = document.getElementById("clear-canvas-btn");
  const saveCanvasBtn = document.getElementById("save-canvas-btn");

  if (undoCanvasBtn) {
    undoCanvasBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (undoStack.length > 0) {
        const lastAction = undoStack.pop();
        if (lastAction.type === "star") {
          const isReferenced = userLines.some(
            (l) => l.s1 === lastAction.starId || l.s2 === lastAction.starId
          );
          if (!isReferenced) {
            customStars = customStars.filter((s) => s.id !== lastAction.starId);
          }
        } else if (lastAction.type === "line" && userLines.length > 0) {
          userLines.pop();
          if (lastAction.createdStarId) {
            const isStillReferenced = userLines.some(
              (l) =>
                l.s1 === lastAction.createdStarId ||
                l.s2 === lastAction.createdStarId
            );
            if (!isStillReferenced) {
              customStars = customStars.filter(
                (s) => s.id !== lastAction.createdStarId
              );
            }
          }
        }
        saveConstellationState();
      } else if (userLines.length > 0) {
        userLines.pop();
        saveConstellationState();
      } else if (customStars.length > 0) {
        customStars.pop();
        saveConstellationState();
      } else if (defaultLines.length > 0) {
        defaultLines.pop();
      }
      selectedStar = null;
      if (reducedMotion.matches) {
        drawStars(0);
      }
    });
  }

  if (clearCanvasBtn) {
    clearCanvasBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      userLines = [];
      defaultLines = [];
      customStars = [];
      undoStack = [];
      localStorage.removeItem("userConstellationLines");
      localStorage.removeItem("userConstellationStars");
      selectedStar = null;
      if (reducedMotion.matches) {
        drawStars(0);
      }
    });
  }

  if (saveCanvasBtn) {
    saveCanvasBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      selectedStar = null;

      // Render a clean frame without the active cursor preview line
      drawStars(0, true);

      const exportCanvas = document.createElement("canvas");
      exportCanvas.width = canvas.width;
      exportCanvas.height = canvas.height;
      const exportCtx = exportCanvas.getContext("2d");

      // Paint deep space background gradient
      const bgGrad = exportCtx.createRadialGradient(
        exportCanvas.width * 0.5,
        exportCanvas.height * 0.4,
        10,
        exportCanvas.width * 0.5,
        exportCanvas.height * 0.5,
        Math.max(exportCanvas.width, exportCanvas.height) * 0.85
      );
      bgGrad.addColorStop(0, "#121728");
      bgGrad.addColorStop(0.55, "#0b0e18");
      bgGrad.addColorStop(1, "#07080d");
      exportCtx.fillStyle = bgGrad;
      exportCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

      // Composite the stars and constellation lines on top
      exportCtx.drawImage(canvas, 0, 0);

      // Trigger PNG download
      const link = document.createElement("a");
      link.download = "my-constellation.png";
      link.href = exportCanvas.toDataURL("image/png");
      link.click();
    });
  }

  const GLOBAL_STAR_PALETTE = [
    { hex: "#ffffff", rgb: "255, 255, 255", threshold: 0.75 },
    { hex: "#fef3c7", rgb: "254, 243, 199", threshold: 0.9 },
    { hex: "#bae6fd", rgb: "186, 230, 253", threshold: 1.0 },
  ];

  const CANVAS_STAR_PALETTE = [
    { hex: "#ffffff", rgb: "255, 255, 255", threshold: 0.72 },
    { hex: "#bae6fd", rgb: "186, 230, 253", threshold: 0.9 },
    { hex: "#fef3c7", rgb: "254, 243, 199", threshold: 1.0 },
  ];

  function pickStarColor(roll, palette = CANVAS_STAR_PALETTE) {
    for (const entry of palette) {
      if (roll < entry.threshold) return entry;
    }
    return palette[0];
  }

  function buildShuffledTiers(
    total,
    brightRatio,
    mediumRatio,
    defaultTier = "tiny"
  ) {
    const brightCount =
      total > 0 && brightRatio > 0
        ? Math.max(1, Math.round(total * brightRatio))
        : 0;
    const mediumCount = Math.round(total * mediumRatio);
    const tiers = [];
    for (let i = 0; i < total; i++) {
      if (i < brightCount) tiers.push("bright");
      else if (i < brightCount + mediumCount) tiers.push("medium");
      else tiers.push(defaultTier);
    }
    for (let i = tiers.length - 1; i > 0; i--) {
      const j = Math.floor(predictableRandom() * (i + 1));
      [tiers[i], tiers[j]] = [tiers[j], tiers[i]];
    }
    return tiers;
  }

  function createStars() {
    seed = 999;
    const baseCount =
      width < 768
        ? Math.max(55, Math.round(TOTAL_STARS * (width / 768)))
        : TOTAL_STARS;
    const tiers = buildShuffledTiers(baseCount, 0.1, 0.25, "small");

    stars = Array.from({ length: baseCount }, (_, index) => {
      const bx = predictableRandom() * width;
      const by = predictableRandom() * height;
      const tier = tiers[index];
      const color = pickStarColor(predictableRandom(), GLOBAL_STAR_PALETTE);

      let radius;
      let baseOpacity;
      let glowSpread = 0;

      if (tier === "bright") {
        radius = 2.0;
        baseOpacity = 1.0;
        glowSpread = 5;
      } else if (tier === "medium") {
        radius = 1.5;
        baseOpacity = 0.8;
        glowSpread = 2;
      } else {
        radius = 1.1;
        baseOpacity = 0.55;
      }

      return {
        id: index,
        baseX: bx,
        baseY: by,
        x: bx,
        y: by,
        ox: 0,
        oy: 0,
        tier,
        radius,
        baseOpacity,
        glowSpread,
        rgb: color.rgb,
        speed: predictableRandom() * 4 + 1,
        phase: predictableRandom() * Math.PI * 2,
        twinkleSpeed: predictableRandom() * 2 + 0.8,
      };
    });
  }

  const CANVAS_SNAP_RADIUS = 14;

  function samplePoissonDisc(
    regionWidth,
    regionHeight,
    minDist = 48,
    maxGapDist = 58,
    maxCandidates = 30
  ) {
    const cellSize = minDist / Math.SQRT2;
    const cols = Math.max(1, Math.ceil(regionWidth / cellSize));
    const rows = Math.max(1, Math.ceil(regionHeight / cellSize));
    const grid = new Array(cols * rows).fill(-1);
    const points = [];
    const active = [];
    const minDistSq = minDist * minDist;

    const findNearestDistSq = (cx, cy, searchRadius) => {
      const gx = Math.floor(cx / cellSize);
      const gy = Math.floor(cy / cellSize);
      const cellSpan = Math.max(2, Math.ceil(searchRadius / cellSize));
      let nearestSq = Infinity;

      for (
        let ny = Math.max(0, gy - cellSpan);
        ny <= Math.min(rows - 1, gy + cellSpan);
        ny++
      ) {
        for (
          let nx = Math.max(0, gx - cellSpan);
          nx <= Math.min(cols - 1, gx + cellSpan);
          nx++
        ) {
          const neighborIdx = grid[ny * cols + nx];
          if (neighborIdx !== -1) {
            const neighbor = points[neighborIdx];
            const dx = neighbor.x - cx;
            const dy = neighbor.y - cy;
            const distSq = dx * dx + dy * dy;
            if (distSq < nearestSq) {
              nearestSq = distSq;
            }
          }
        }
      }

      return nearestSq;
    };

    const insertPoint = (x, y) => {
      const idx = points.length;
      points.push({ x, y });
      active.push(idx);
      const gx = Math.floor(x / cellSize);
      const gy = Math.floor(y / cellSize);
      if (gx >= 0 && gx < cols && gy >= 0 && gy < rows) {
        grid[gy * cols + gx] = idx;
      }
    };

    insertPoint(
      regionWidth * (0.25 + predictableRandom() * 0.5),
      regionHeight * (0.25 + predictableRandom() * 0.5)
    );

    while (active.length > 0) {
      const activeIndex = Math.floor(predictableRandom() * active.length);
      const point = points[active[activeIndex]];
      let found = false;

      for (let i = 0; i < maxCandidates; i++) {
        const angle = predictableRandom() * Math.PI * 2;
        const radius = minDist * (1 + predictableRandom());
        const cx = point.x + Math.cos(angle) * radius;
        const cy = point.y + Math.sin(angle) * radius;

        if (cx < 0 || cx >= regionWidth || cy < 0 || cy >= regionHeight) {
          continue;
        }

        if (findNearestDistSq(cx, cy, minDist) >= minDistSq) {
          insertPoint(cx, cy);
          found = true;
          break;
        }
      }

      if (!found) {
        active.splice(activeIndex, 1);
      }
    }

    // Gap-check pass so no empty region larger than ~90px exists without a star
    const step = 22;
    const maxGapDistSq = maxGapDist * maxGapDist;
    for (let gy = step * 0.5; gy < regionHeight; gy += step) {
      for (let gx = step * 0.5; gx < regionWidth; gx += step) {
        const cx = Math.min(
          regionWidth - 1,
          Math.max(0, gx + (predictableRandom() - 0.5) * 12)
        );
        const cy = Math.min(
          regionHeight - 1,
          Math.max(0, gy + (predictableRandom() - 0.5) * 12)
        );
        const nearestSq = findNearestDistSq(cx, cy, maxGapDist + minDist);
        if (nearestSq > maxGapDistSq && nearestSq >= minDistSq) {
          insertPoint(cx, cy);
        }
      }
    }

    return points;
  }

  function createCustomStar(x, y) {
    const color = pickStarColor(Math.random());
    const star = {
      id: `custom-${customStarCounter++}`,
      x,
      y,
      tier: "medium",
      radius: 1.25 + Math.random() * 0.25,
      baseOpacity: 0.85 + Math.random() * 0.15,
      glowSpread: 2,
      phase: Math.random() * Math.PI * 2,
      twinkleSpeed: 0.8 + Math.random() * 1.1,
      hex: color.hex,
      rgb: color.rgb,
      pulseElapsed: 0,
      pulseDuration: 420,
      isCustom: true,
    };
    customStars.push(star);
    return star;
  }

  function createCanvasStars() {
    seed = 2026;

    // Poisson-disc sampled stars (~48px min distance) with gap-check pass (~90px max empty region)
    const margin = 24;
    const usableWidth = Math.max(48, width - margin * 2);
    const usableHeight = Math.max(48, height - margin * 2);
    const sampledPoints = samplePoissonDisc(usableWidth, usableHeight, 48, 58);

    // 25% capped 1.3-1.5px stars with tight 2px glow, 75% crisp 0.9-1.2px pinpricks (zero blur)
    const tiers = buildShuffledTiers(sampledPoints.length, 0, 0.25, "small");

    canvasStars = sampledPoints.map((pt, index) => {
      const tier = tiers[index];
      const color = pickStarColor(predictableRandom());
      const isMedium = tier === "medium";

      return {
        id: index,
        x: margin + pt.x,
        y: margin + pt.y,
        tier,
        radius: isMedium
          ? 1.3 + predictableRandom() * 0.2
          : 0.9 + predictableRandom() * 0.3,
        baseOpacity: isMedium
          ? 0.78 + predictableRandom() * 0.22
          : 0.42 + predictableRandom() * 0.33,
        glowSpread: isMedium ? 2 : 0,
        phase: predictableRandom() * Math.PI * 2,
        twinkleSpeed: 0.7 + predictableRandom() * 1.3,
        hex: color.hex,
        rgb: color.rgb,
      };
    });
  }

  function findCanvasStarAt(px, py, maxRadius = CANVAS_SNAP_RADIUS) {
    let closest = null;
    let closestDist = maxRadius;

    for (const star of canvasStars) {
      const dist = Math.hypot(star.x - px, star.y - py);
      if (dist <= closestDist) {
        closestDist = dist;
        closest = star;
      }
    }

    for (const star of customStars) {
      const dist = Math.hypot(star.x - px, star.y - py);
      if (dist <= closestDist) {
        closestDist = dist;
        closest = star;
      }
    }

    return closest;
  }

  function resolveLineEndpoint(id, fallbackX, fallbackY, starMap) {
    const star = starMap.get(id);
    if (
      star &&
      (typeof fallbackX !== "number" ||
        typeof fallbackY !== "number" ||
        Math.hypot(star.x - fallbackX, star.y - fallbackY) <= 2)
    ) {
      return star;
    }
    if (typeof fallbackX === "number" && typeof fallbackY === "number") {
      return { id: null, x: fallbackX, y: fallbackY };
    }
    return star || null;
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    createStars();
    createCanvasStars();
    defaultLines = [];
    selectedStar = null;
    drawStars(0);
  }

  function scheduleShootingStar() {
    clearTimeout(shootingStarTimer);
    if (reducedMotion.matches) return;

    shootingStarTimer = setTimeout(() => {
      if (!document.hidden && !reducedMotion.matches) {
        shootingStars.push({
          x: Math.random() * width * 0.7,
          y: Math.random() * height * 0.4,
          length: 140 + Math.random() * 70,
          speed: 180 + Math.random() * 60,
          progress: 0,
          duration: 1600,
          angle: Math.PI / 4,
        });
      }
      scheduleShootingStar();
    }, 10000);
  }

  function drawConstellationCanvas(deltaTime, hideEditorPreview = false) {
    const hoveredStar =
      !hideEditorPreview && mouseActive && mousePos.x !== null
        ? findCanvasStarAt(mousePos.x, mousePos.y)
        : null;

    const allInteractiveStars = [...canvasStars, ...customStars];
    const starMap = new Map(allInteractiveStars.map((s) => [s.id, s]));
    const allLines = [...defaultLines, ...userLines];
    const connectedStarIds = new Set();
    const resolvedLines = [];

    for (const line of allLines) {
      const ep1 = resolveLineEndpoint(line.s1, line.x1, line.y1, starMap);
      const ep2 = resolveLineEndpoint(line.s2, line.x2, line.y2, starMap);
      if (ep1 && ep2) {
        resolvedLines.push([ep1, ep2]);
        if (ep1.id !== null) connectedStarIds.add(ep1.id);
        if (ep2.id !== null) connectedStarIds.add(ep2.id);
      }
    }

    // 1. Constellation lines & active cursor preview (drawn beneath star cores)
    ctx.save();
    ctx.lineWidth = 1.25;
    ctx.shadowBlur = 6;
    ctx.shadowColor = "rgba(142, 187, 255, 0.55)";
    ctx.strokeStyle = "rgba(186, 230, 253, 0.68)";

    for (const [ep1, ep2] of resolvedLines) {
      ctx.beginPath();
      ctx.moveTo(ep1.x, ep1.y);
      ctx.lineTo(ep2.x, ep2.y);
      ctx.stroke();
    }

    if (!hideEditorPreview && selectedStar && mousePos.x !== null) {
      const previewX = hoveredStar ? hoveredStar.x : mousePos.x;
      const previewY = hoveredStar ? hoveredStar.y : mousePos.y;
      ctx.lineWidth = 1.1;
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(186, 230, 253, 0.48)";
      ctx.beginPath();
      ctx.moveTo(selectedStar.x, selectedStar.y);
      ctx.lineTo(previewX, previewY);
      ctx.stroke();
    }
    ctx.restore();

    // 2. Crisp pinprick stars (0.9-1.2px zero blur; largest capped at 1.5px with tight 2px glow)
    for (const star of allInteractiveStars) {
      if (!reducedMotion.matches) {
        star.phase += (star.twinkleSpeed * deltaTime) / 1000;
      }
      const isHovered = star === hoveredStar;
      const isSelected = !hideEditorPreview && star === selectedStar;
      const isConnected = connectedStarIds.has(star.id);
      const twinkle = reducedMotion.matches ? 0 : Math.sin(star.phase) * 0.04;

      let pulseScale = 1;
      let pulseProgress = null;
      if (
        !hideEditorPreview &&
        !reducedMotion.matches &&
        star.pulseDuration > 0 &&
        star.pulseElapsed < star.pulseDuration
      ) {
        star.pulseElapsed = Math.min(
          star.pulseDuration,
          star.pulseElapsed + deltaTime
        );
        const t = star.pulseElapsed / star.pulseDuration;
        pulseProgress = t;
        pulseScale =
          1 + Math.sin(t * Math.PI) * 0.6 - (1 - t) * (1 - t) * 0.65;
      }

      const drawRadius = star.radius * pulseScale;

      if (star.glowSpread > 0) {
        const opacity = isHovered
          ? 1
          : Math.min(1, Math.max(0.75, star.baseOpacity + twinkle));

        ctx.save();
        ctx.shadowBlur = star.glowSpread;
        ctx.shadowColor = `rgba(${star.rgb}, 0.85)`;
        ctx.beginPath();
        ctx.arc(star.x, star.y, drawRadius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${star.rgb}, ${opacity})`;
        ctx.fill();
        ctx.restore();
      } else {
        const baseSmallOpacity = Math.min(
          0.75,
          Math.max(0.42, star.baseOpacity + twinkle)
        );
        const opacity =
          isHovered || isSelected
            ? 0.95
            : isConnected
              ? Math.max(0.75, baseSmallOpacity + 0.18)
              : baseSmallOpacity;

        ctx.beginPath();
        ctx.arc(star.x, star.y, drawRadius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${star.rgb}, ${opacity})`;
        ctx.fill();
      }

      if (pulseProgress !== null && pulseProgress < 1) {
        ctx.beginPath();
        ctx.arc(
          star.x,
          star.y,
          star.radius + 2 + pulseProgress * 10,
          0,
          Math.PI * 2
        );
        ctx.strokeStyle = `rgba(186, 230, 253, ${(1 - pulseProgress) * 0.45})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      if (isHovered && !isSelected) {
        ctx.beginPath();
        ctx.arc(star.x, star.y, Math.max(star.radius + 4.5, 6), 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(186, 230, 253, 0.72)";
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (isSelected) {
        ctx.beginPath();
        ctx.arc(star.x, star.y, Math.max(star.radius + 5, 6.5), 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    }
  }

  function drawStars(deltaTime, hideEditorPreview = false) {
    ctx.clearRect(0, 0, width, height);

    if (isEditMode) {
      drawConstellationCanvas(deltaTime, hideEditorPreview);
    } else {
      let boostIntensity = 0;
      let starVisibility = 1;
      if (rocketBoostActive && !reducedMotion.matches) {
        boostElapsed += deltaTime;
        const progress = Math.min(boostElapsed / boostDuration, 1);

        // Speed peaks mid-rocket flight, then eases down as content arrives
        const speedPhase = Math.min(progress / 0.78, 1);
        boostIntensity = Math.sin(speedPhase * Math.PI);

        // Stars fade out smoothly a bit earlier as content arrives, then softly return
        if (progress < 0.1) {
          starVisibility = 1;
        } else if (progress < 0.52) {
          const fadeOutT = (progress - 0.1) / 0.42;
          starVisibility =
            0.05 + 0.95 * 0.5 * (1 + Math.cos(fadeOutT * Math.PI));
        } else if (progress < 0.72) {
          starVisibility = 0.05;
        } else {
          const fadeInT = (progress - 0.72) / 0.28;
          starVisibility =
            0.05 + 0.95 * 0.5 * (1 - Math.cos(fadeInT * Math.PI));
        }

        if (progress >= 1) {
          rocketBoostActive = false;
          boostIntensity = 0;
          starVisibility = 1;
        }
      }

      // Opposite unit vector to rocket's exact trajectory across the viewport
      const rocketDx = boostDirection * 1.16 * width;
      const rocketDy = -0.56 * height;
      const rocketLen = Math.hypot(rocketDx, rocketDy) || 1;
      const flowX = -rocketDx / rocketLen;
      const flowY = -rocketDy / rocketLen;

      const nearCursorStars = [];
      const cursorRadius = 150;
      let titleClearBox = null;
      if (document.body.classList.contains("on-home") && heroTitleEl) {
        const rect = heroTitleEl.getBoundingClientRect();
        if (
          rect.width > 0 &&
          rect.height > 0 &&
          rect.bottom > 0 &&
          rect.top < height
        ) {
          titleClearBox = {
            left: rect.left - 10,
            right: rect.right + 10,
            top: rect.top - 6,
            bottom: rect.bottom + 6,
          };
        }
      }

      for (const star of stars) {
        let proximity = 0;

        if (!reducedMotion.matches) {
          if (boostIntensity > 0.02) {
            const parallax = 0.45 + star.radius * 0.55;
            const travelSpeed = 640 * boostIntensity * parallax;
            const step = (travelSpeed * deltaTime) / 1000;
            star.x += flowX * step;
            star.y += flowY * step;

            if (star.x < -20) star.x += width + 40;
            else if (star.x > width + 20) star.x -= width + 40;
            if (star.y < -20) star.y += height + 40;
            else if (star.y > height + 20) star.y -= height + 40;
          } else {
            star.y += (star.speed * deltaTime) / 1000;
            if (star.y > height) {
              star.y = -10;
              star.x = Math.random() * width;
            }
          }

          // Subtle gravitational starlight bend near the cursor
          let targetOx = 0;
          let targetOy = 0;
          if (mouseActive && mousePos.x !== null) {
            const dx = star.x - mousePos.x;
            const dy = star.y - mousePos.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 0 && dist < cursorRadius) {
              proximity = 1 - dist / cursorRadius;
              const push = proximity * 14;
              targetOx = (dx / dist) * push;
              targetOy = (dy / dist) * push;
            }
          }
          star.ox += (targetOx - star.ox) * 0.1;
          star.oy += (targetOy - star.oy) * 0.1;
          star.phase += (star.twinkleSpeed * deltaTime) / 1000;
        }

        const drawX = star.x + (star.ox || 0);
        const drawY = star.y + (star.oy || 0);

        if (
          titleClearBox &&
          drawX >= titleClearBox.left &&
          drawX <= titleClearBox.right &&
          drawY >= titleClearBox.top &&
          drawY <= titleClearBox.bottom
        ) {
          continue;
        }

        const twinkle = reducedMotion.matches ? 0 : Math.sin(star.phase) * 0.05;
        let baseAlpha;
        if (star.tier === "bright") {
          baseAlpha = 1.0;
        } else if (star.tier === "medium") {
          baseAlpha = Math.min(
            0.95,
            Math.max(0.7, star.baseOpacity + twinkle + proximity * 0.1)
          );
        } else {
          baseAlpha = Math.min(
            0.75,
            Math.max(0.48, star.baseOpacity + twinkle + proximity * 0.12)
          );
        }

        const opacity = baseAlpha * starVisibility;

        if (
          !hideEditorPreview &&
          proximity > 0.05 &&
          nearCursorStars.length < 28
        ) {
          nearCursorStars.push({ x: drawX, y: drawY, proximity });
        }

        // Parallel high-speed starstreaks opposite to rocket's heading
        if (boostIntensity > 0.05) {
          const parallax = 0.45 + star.radius * 0.55;
          const streakLen = Math.min(54, 46 * boostIntensity * parallax);
          const tailX = drawX - flowX * streakLen;
          const tailY = drawY - flowY * streakLen;
          const trailGrad = ctx.createLinearGradient(
            tailX,
            tailY,
            drawX,
            drawY
          );
          trailGrad.addColorStop(0, `rgba(${star.rgb}, 0)`);
          trailGrad.addColorStop(
            0.55,
            `rgba(${star.rgb}, ${opacity * 0.45 * boostIntensity})`
          );
          trailGrad.addColorStop(1, `rgba(${star.rgb}, ${opacity * 0.9})`);

          ctx.beginPath();
          ctx.strokeStyle = trailGrad;
          ctx.lineWidth = star.radius * 1.45;
          ctx.lineCap = "round";
          ctx.moveTo(tailX, tailY);
          ctx.lineTo(drawX, drawY);
          ctx.stroke();
        }

        const drawRadius = star.radius * (1 + proximity * 0.25);
        if (star.glowSpread > 0) {
          ctx.save();
          ctx.shadowBlur = star.glowSpread;
          ctx.shadowColor = `rgba(${star.rgb}, ${(star.tier === "bright" ? 0.9 : 0.78) * starVisibility})`;
          ctx.beginPath();
          ctx.arc(drawX, drawY, drawRadius, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${star.rgb}, ${opacity})`;
          ctx.fill();
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(drawX, drawY, drawRadius, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${star.rgb}, ${opacity})`;
          ctx.fill();
        }
      }

      // --- TEMPORARY CONSTELLATION THREADS AROUND CURSOR ---
      if (nearCursorStars.length > 1 && !hideEditorPreview) {
        ctx.save();
        ctx.lineWidth = 0.9;
        for (let i = 0; i < nearCursorStars.length; i++) {
          for (let j = i + 1; j < nearCursorStars.length; j++) {
            const a = nearCursorStars[i];
            const b = nearCursorStars[j];
            const pairDist = Math.hypot(a.x - b.x, a.y - b.y);
            if (pairDist < 115) {
              const lineAlpha =
                (1 - pairDist / 115) *
                Math.min(a.proximity, b.proximity) *
                0.42;
              ctx.strokeStyle = `rgba(158, 198, 255, ${lineAlpha})`;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            }
          }
        }
        ctx.restore();
      }

      // --- STARDUST CURSOR TRAIL ---
      if (stardust.length > 0 && !hideEditorPreview) {
        for (let i = stardust.length - 1; i >= 0; i--) {
          const p = stardust[i];
          p.life += deltaTime;
          p.x += (p.vx * deltaTime) / 1000;
          p.y += (p.vy * deltaTime) / 1000;

          const t = p.life / p.maxLife;
          if (t >= 1) {
            stardust.splice(i, 1);
            continue;
          }
          const alpha = (1 - t) * 0.75;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1 - t * 0.4), 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${p.rgb}, ${alpha})`;
          ctx.fill();
        }
      }
    }

    if (shootingStars.length > 0 && !hideEditorPreview) {
      for (let i = shootingStars.length - 1; i >= 0; i--) {
        const s = shootingStars[i];
        if (!reducedMotion.matches) {
          s.progress += deltaTime;
          const moveDist = (s.speed * deltaTime) / 1000;
          s.x += Math.cos(s.angle) * moveDist;
          s.y += Math.sin(s.angle) * moveDist;
        }

        const progress = Math.min(s.progress / s.duration, 1);
        const opacity = Math.sin(progress * Math.PI);
        const tailX = s.x - Math.cos(s.angle) * s.length;
        const tailY = s.y - Math.sin(s.angle) * s.length;

        const trailGlow = ctx.createLinearGradient(tailX, tailY, s.x, s.y);
        trailGlow.addColorStop(0, "rgba(100, 150, 255, 0)");
        trailGlow.addColorStop(0.65, `rgba(135, 180, 255, ${opacity * 0.12})`);
        trailGlow.addColorStop(1, `rgba(170, 205, 255, ${opacity * 0.65})`);

        ctx.save();
        ctx.lineCap = "round";
        ctx.shadowBlur = 16;
        ctx.shadowColor = "#8EBBFF";
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(s.x, s.y);
        ctx.strokeStyle = trailGlow;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();

        const trail = ctx.createLinearGradient(tailX, tailY, s.x, s.y);
        trail.addColorStop(0, "rgba(200, 220, 255, 0)");
        trail.addColorStop(1, `rgba(245, 250, 255, ${opacity})`);

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(s.x, s.y);
        ctx.strokeStyle = trail;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();

        const glowRadius = 18;
        const glow = ctx.createRadialGradient(
          s.x,
          s.y,
          0,
          s.x,
          s.y,
          glowRadius
        );
        glow.addColorStop(0, `rgba(255, 255, 255, ${opacity * 0.95})`);
        glow.addColorStop(0.2, `rgba(180, 210, 255, ${opacity * 0.6})`);
        glow.addColorStop(1, "rgba(100, 150, 255, 0)");

        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(s.x, s.y, glowRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.shadowBlur = 14;
        ctx.shadowColor = "#8EBBFF";
        ctx.fillStyle = `rgba(255, 255, 255, ${opacity})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (progress >= 1) {
          shootingStars.splice(i, 1);
        }
      }
    }
  }

  function animate(time) {
    const deltaTime = lastTime ? Math.min(time - lastTime, 50) : 0;
    lastTime = time;
    drawStars(deltaTime);
    animationId = requestAnimationFrame(animate);
  }

  function startAnimation() {
    cancelAnimationFrame(animationId);
    clearTimeout(shootingStarTimer);
    shootingStars = [];
    stardust = [];
    lastTime = 0;

    if (reducedMotion.matches) {
      drawStars(0);
    } else {
      animationId = requestAnimationFrame(animate);
      scheduleShootingStar();
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clearTimeout(shootingStarTimer);
    } else if (!reducedMotion.matches) {
      scheduleShootingStar();
    }
  });

  const dustPalette = ["142, 187, 255", "196, 181, 253", "167, 243, 208"];

  window.addEventListener("mousemove", (event) => {
    mousePos.x = event.clientX;
    mousePos.y = event.clientY;
    mouseActive = true;

    if (isEditMode && reducedMotion.matches) {
      drawStars(0);
    }

    if (!isStationaryStars && !reducedMotion.matches) {
      const now = performance.now();
      const movedDist = Math.hypot(
        event.clientX - lastDustPos.x,
        event.clientY - lastDustPos.y
      );
      if (now - lastDustTime > 24 && movedDist > 10 && stardust.length < 45) {
        lastDustTime = now;
        lastDustPos.x = event.clientX;
        lastDustPos.y = event.clientY;
        stardust.push({
          x: event.clientX + (Math.random() - 0.5) * 8,
          y: event.clientY + (Math.random() - 0.5) * 8,
          vx: (Math.random() - 0.5) * 18,
          vy: (Math.random() - 0.5) * 18 - 6,
          size: Math.random() * 1.4 + 0.8,
          life: 0,
          maxLife: 550 + Math.random() * 250,
          rgb: dustPalette[Math.floor(Math.random() * dustPalette.length)],
        });
      }
    }
  });

  document.addEventListener("mouseleave", () => {
    mouseActive = false;
  });

  window.addEventListener("blur", () => {
    mouseActive = false;
  });

  window.addEventListener("click", (event) => {
    if (!isEditMode) {
      if (reducedMotion.matches) return;
      if (
        !event.target.closest(
          "a, button, input, textarea, form, .top-navbar, .canvas-hud, .photo-frame, .project-card, .message-box-dark, .modal, .coming-soon-box, .hero-flank"
        )
      ) {
        window.launchShootingStar(event.clientX, event.clientY);
      }
      return;
    }

    // Ignore clicks on the top navbar or canvas toolbar
    if (
      event.target.closest(".top-navbar") ||
      event.target.closest(".canvas-hud")
    ) {
      return;
    }

    const clickedStar = findCanvasStarAt(event.clientX, event.clientY);

    if (clickedStar) {
      if (selectedStar) {
        if (selectedStar !== clickedStar) {
          userLines.push({
            s1: selectedStar.id,
            s2: clickedStar.id,
            x1: selectedStar.x,
            y1: selectedStar.y,
            x2: clickedStar.x,
            y2: clickedStar.y,
          });
          undoStack.push({ type: "line", createdStarId: null });
          saveConstellationState();
          selectedStar = clickedStar;
        } else {
          selectedStar = null;
        }
      } else {
        selectedStar = clickedStar;
      }
    } else if (selectedStar) {
      // Actively drawing: single-click on empty sky spawns a star and connects to it
      const newStar = createCustomStar(event.clientX, event.clientY);
      userLines.push({
        s1: selectedStar.id,
        s2: newStar.id,
        x1: selectedStar.x,
        y1: selectedStar.y,
        x2: newStar.x,
        y2: newStar.y,
      });
      undoStack.push({ type: "line", createdStarId: newStar.id });
      saveConstellationState();
      selectedStar = newStar;
    }

    if (reducedMotion.matches) {
      drawStars(0);
    }
  });

  window.addEventListener("dblclick", (event) => {
    if (!isEditMode) return;

    // Ignore double-clicks inside the top toolbar or bottom planet dock
    if (
      event.target.closest(".top-navbar") ||
      event.target.closest(".canvas-hud")
    ) {
      return;
    }

    // Idle on empty sky: spawn a custom star and set it as the active starting star
    if (!findCanvasStarAt(event.clientX, event.clientY)) {
      const newStar = createCustomStar(event.clientX, event.clientY);
      undoStack.push({ type: "star", starId: newStar.id });
      saveConstellationState();
      selectedStar = newStar;

      if (reducedMotion.matches) {
        drawStars(0);
      }
    }
  });

  window.addEventListener("contextmenu", (event) => {
    if (!isEditMode || !selectedStar) return;
    if (
      event.target.closest(".top-navbar") ||
      event.target.closest(".canvas-hud")
    ) {
      return;
    }
    event.preventDefault();
    selectedStar = null;
    if (reducedMotion.matches) {
      drawStars(0);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && isEditMode && selectedStar) {
      selectedStar = null;
      if (reducedMotion.matches) {
        drawStars(0);
      }
    }
  });

  window.addEventListener("resize", resizeCanvas);
  reducedMotion.addEventListener("change", startAnimation);

  resizeCanvas();
  startAnimation();
}

// ==========================================
// DISCORD WEBHOOK CONTACT FORM
// ==========================================
const webhookURL = "https://portfolio-contact.sauudita.workers.dev/";

const contactForm = document.getElementById("transmission-form");
const submitBtn = document.getElementById("submit-btn");

let lastSubmissionTime = 0;
const cooldownDuration = 20000;

if (contactForm) {
  contactForm.addEventListener("submit", function (e) {
    e.preventDefault();

    const botField = document.getElementById("bot-field")?.value;
    if (botField && botField !== "") return;

    const currentTime = Date.now();
    const timeElapsed = currentTime - lastSubmissionTime;

    if (timeElapsed < cooldownDuration) {
      const secondsLeft = Math.ceil((cooldownDuration - timeElapsed) / 1000);
      submitBtn.innerText = `Wait ${secondsLeft}s`;
      setTimeout(() => (submitBtn.innerText = "Send"), 2000);
      return;
    }

    const nameInput = document.getElementById("sender-name").value.trim();
    const messageInput = document.getElementById("sender-message").value.trim();
    if (messageInput === "") return;

    const finalName = nameInput === "" ? "Anonymous Visitor" : nameInput;

    submitBtn.innerText = "Transmitting...";
    submitBtn.disabled = true;

    const payload = {
      username: "Transmisson Bot",
      avatar_url: "https://i.imgur.com/4M34hi2.png",
      embeds: [
        {
          title: `New Message from: ${finalName}`,
          description: messageInput,
          color: 9354239,
        },
      ],
    };

    fetch(webhookURL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
      .then((response) => {
        if (response.ok) {
          lastSubmissionTime = Date.now();
          submitBtn.innerText = "Sent!";
          contactForm.reset();
          setTimeout(() => {
            submitBtn.innerText = "Send";
            submitBtn.disabled = false;
          }, 3000);
        } else {
          submitBtn.innerText = "Error!";
          submitBtn.disabled = false;
        }
      })
      .catch(() => {
        submitBtn.innerText = "Error!";
        submitBtn.disabled = false;
      });
  });
}

// Fix loading
const backgroundImage = new Image();
backgroundImage.src = new URL("nightsky.webp", document.baseURI).href;

backgroundImage.onload = () => {
  document.querySelectorAll("#hero, .hero").forEach((hero) => {
    hero.classList.add("background-loaded");
  });
};

document.addEventListener("DOMContentLoaded", () => {
  const loadingScreen = document.getElementById("loading-screen");
  const percentageText = document.getElementById("loading-percentage");
  let progress = 0;

  const loadingInterval = setInterval(() => {
    if (progress < 90) {
      progress += Math.floor(Math.random() * 5) + 1;
      if (progress > 90) progress = 90;

      if (percentageText) {
        percentageText.innerText = `${progress}%`;
      }
    }
  }, 100);

  window.addEventListener("load", () => {
    clearInterval(loadingInterval);

    let finalProgress = progress;
    const finishInterval = setInterval(() => {
      finalProgress += 2;

      if (finalProgress >= 100) {
        finalProgress = 100;
        clearInterval(finishInterval);

        if (percentageText) {
          percentageText.innerText = "100%";
        }

        setTimeout(() => {
          if (loadingScreen) {
            loadingScreen.classList.add("hidden");
          }
        }, 400);
      } else {
        if (percentageText) {
          percentageText.innerText = `${finalProgress}%`;
        }
      }
    }, 20);
  });
});