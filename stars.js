const canvas = document.getElementById("starfield");
const ctx = canvas?.getContext("2d");

if (canvas && ctx) {
  let stars = [];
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
  let userLines =
    JSON.parse(localStorage.getItem("userConstellationLines")) || [];

  let selectedStar = null;
  let mousePos = { x: null, y: null };
  let mouseActive = false;

  // Activated ONLY when the user opens the "star canvas" tab
  window.setCanvasPaintMode = function (active) {
    isEditMode = active;
    isStationaryStars = active;
    selectedStar = null;

    // Lock stars to their seeded base positions so drawings don't drift
    if (active) {
      stardust = [];
      for (const star of stars) {
        star.x = star.baseX;
        star.y = star.baseY;
        star.ox = 0;
        star.oy = 0;
      }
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
      if (userLines.length > 0) {
        userLines.pop();
        localStorage.setItem(
          "userConstellationLines",
          JSON.stringify(userLines)
        );
      } else if (defaultLines.length > 0) {
        defaultLines.pop();
      }
      selectedStar = null;
    });
  }

  if (clearCanvasBtn) {
    clearCanvasBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      userLines = [];
      defaultLines = [];
      localStorage.removeItem("userConstellationLines");
      selectedStar = null;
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

  function createStars() {
    seed = 999;
    const baseCount = Math.min(220, Math.floor((width * height) / 6500));

    stars = Array.from({ length: baseCount }, (_, index) => {
      const bx = predictableRandom() * width;
      const by = predictableRandom() * height;
      return {
        id: index,
        baseX: bx,
        baseY: by,
        x: bx,
        y: by,
        ox: 0,
        oy: 0,
        radius: predictableRandom() * 1.2 + 0.4,
        speed: predictableRandom() * 4 + 1,
        phase: predictableRandom() * Math.PI * 2,
        twinkleSpeed: predictableRandom() * 2 + 0.8,
      };
    });

    // Deterministic empty-space fill pass so detailed constellations can be drawn anywhere
    const cellSize = Math.max(58, Math.min(70, Math.round(Math.min(width, height) / 11)));
    const cols = Math.max(6, Math.floor((width - 28) / cellSize));
    const rows = Math.max(6, Math.floor((height - 28) / cellSize));
    const padX = (width - cols * cellSize) / 2;
    const padY = (height - rows * cellSize) / 2;
    const minDistSq = (cellSize * 0.56) ** 2;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const bx = padX + (c + 0.18 + predictableRandom() * 0.64) * cellSize;
        const by = padY + (r + 0.18 + predictableRandom() * 0.64) * cellSize;

        let hasNearbyStar = false;
        for (let i = 0; i < stars.length; i++) {
          const dx = stars[i].baseX - bx;
          const dy = stars[i].baseY - by;
          if (dx * dx + dy * dy < minDistSq) {
            hasNearbyStar = true;
            break;
          }
        }

        if (!hasNearbyStar) {
          stars.push({
            id: stars.length,
            baseX: bx,
            baseY: by,
            x: bx,
            y: by,
            ox: 0,
            oy: 0,
            radius: predictableRandom() * 1.15 + 0.5,
            speed: predictableRandom() * 4 + 1,
            phase: predictableRandom() * Math.PI * 2,
            twinkleSpeed: predictableRandom() * 2 + 0.8,
            canvasOnly: true,
          });
        }
      }
    }
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    createStars();
    defaultLines = [];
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

  function drawStars(deltaTime, hideEditorPreview = false) {
    ctx.clearRect(0, 0, width, height);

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
        starVisibility = 0.05 + 0.95 * 0.5 * (1 + Math.cos(fadeOutT * Math.PI));
      } else if (progress < 0.72) {
        starVisibility = 0.05;
      } else {
        const fadeInT = (progress - 0.72) / 0.28;
        starVisibility = 0.05 + 0.95 * 0.5 * (1 - Math.cos(fadeInT * Math.PI));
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

    for (const star of stars) {
      if (star.canvasOnly && !isEditMode) continue;
      let proximity = 0;

      if (!reducedMotion.matches) {
        // Keep stars stationary when on the Star Canvas tab
        if (!isStationaryStars) {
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
        } else {
          star.ox = 0;
          star.oy = 0;
        }
        star.phase += (star.twinkleSpeed * deltaTime) / 1000;
      }

      const drawX = star.x + (star.ox || 0);
      const drawY = star.y + (star.oy || 0);
      const opacity =
        Math.min(
          1,
          0.45 + (Math.sin(star.phase) + 1) * 0.275 + proximity * 0.35
        ) * starVisibility;

      if (
        !isStationaryStars &&
        !hideEditorPreview &&
        proximity > 0.05 &&
        nearCursorStars.length < 28
      ) {
        nearCursorStars.push({ x: drawX, y: drawY, proximity });
      }

      // Parallel high-speed starstreaks opposite to rocket's heading
      if (!isStationaryStars && boostIntensity > 0.05) {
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
        trailGrad.addColorStop(0, "rgba(142, 187, 255, 0)");
        trailGrad.addColorStop(
          0.55,
          `rgba(165, 205, 255, ${opacity * 0.45 * boostIntensity})`
        );
        trailGrad.addColorStop(1, `rgba(235, 245, 255, ${opacity * 0.9})`);

        ctx.beginPath();
        ctx.strokeStyle = trailGrad;
        ctx.lineWidth = star.radius * 1.45;
        ctx.lineCap = "round";
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(drawX, drawY);
        ctx.stroke();
      }

      const glowRadius = star.radius * (5 + proximity * 3);
      const glow = ctx.createRadialGradient(
        drawX,
        drawY,
        0,
        drawX,
        drawY,
        glowRadius
      );

      glow.addColorStop(
        0,
        proximity > 0.2
          ? `rgba(180, 175, 255, ${opacity * 0.7})`
          : `rgba(135, 180, 255, ${opacity * 0.55})`
      );
      glow.addColorStop(1, "rgba(100, 150, 255, 0)");

      ctx.beginPath();
      ctx.arc(drawX, drawY, glowRadius, 0, Math.PI * 2);
      ctx.fillStyle = glow;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(drawX, drawY, star.radius * (1 + proximity * 0.35), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(235, 243, 255, ${opacity})`;
      ctx.fill();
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
              (1 - pairDist / 115) * Math.min(a.proximity, b.proximity) * 0.42;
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
    if (stardust.length > 0 && !hideEditorPreview && !isStationaryStars) {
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

    // --- DRAW CONSTELLATION LINES ONLY IN STAR CANVAS SECTION ---
    if (isEditMode) {
      ctx.save();
      ctx.lineWidth = 1.5;
      ctx.shadowBlur = 8;
      ctx.shadowColor = "#8EBBFF";
      ctx.strokeStyle = "rgba(142, 187, 255, 0.7)";

      const allLines = [...defaultLines, ...userLines];

      for (const line of allLines) {
        const star1 = stars.find((s) => s.id === line.s1);
        const star2 = stars.find((s) => s.id === line.s2);

        if (star1 && star2) {
          ctx.beginPath();
          ctx.moveTo(star1.x, star1.y);
          ctx.lineTo(star2.x, star2.y);
          ctx.stroke();

          ctx.fillStyle = "#8EBBFF";
          ctx.beginPath();
          ctx.arc(star1.x, star1.y, 2.5, 0, Math.PI * 2);
          ctx.arc(star2.x, star2.y, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (
        !hideEditorPreview &&
        selectedStar &&
        mousePos.x !== null &&
        !reducedMotion.matches
      ) {
        ctx.strokeStyle = "rgba(142, 187, 255, 0.5)";
        ctx.beginPath();
        ctx.moveTo(selectedStar.x, selectedStar.y);
        ctx.lineTo(mousePos.x, mousePos.y);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(
          selectedStar.x,
          selectedStar.y,
          selectedStar.radius * 3,
          0,
          Math.PI * 2
        );
        ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
        ctx.fill();
      }
      ctx.restore();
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
    if (reducedMotion.matches) return;

    if (!isEditMode) {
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

    let clickedStar = null;
    let closestDist = 26;

    for (const star of stars) {
      const dx = star.x - event.clientX;
      const dy = star.y - event.clientY;
      const dist = Math.hypot(dx, dy);
      if (dist < closestDist) {
        closestDist = dist;
        clickedStar = star;
      }
    }

    if (clickedStar) {
      if (selectedStar) {
        if (selectedStar !== clickedStar) {
          userLines.push({ s1: selectedStar.id, s2: clickedStar.id });
          localStorage.setItem(
            "userConstellationLines",
            JSON.stringify(userLines)
          );

          selectedStar = clickedStar;
        } else {
          selectedStar = null;
        }
      } else {
        selectedStar = clickedStar;
      }
    } else {
      selectedStar = null;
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