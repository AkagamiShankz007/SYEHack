(function () {
  var APP_URL = 'https://kitaab-band.onrender.com';

  // Theme toggle (shared key kb-theme with the main app)
  var root = document.documentElement;
  var toggleBtn = document.getElementById('theme-toggle');
  function applyTheme(t) {
    root.setAttribute('data-theme', t);
    try {
      localStorage.setItem('kb-theme', t);
    } catch (_) {}
    if (toggleBtn) {
      var isDark = t === 'dark';
      toggleBtn.setAttribute('aria-pressed', String(isDark));
      toggleBtn.textContent = isDark ? 'Light paper' : 'Dark paper';
    }
  }
  if (toggleBtn) {
    applyTheme(root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
    toggleBtn.addEventListener('click', function () {
      applyTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    });
  }

  // Wake Render free backend on hover/focus/click (at most once per minute)
  var lastWake = 0;
  var wakeNote = document.getElementById('wake-note');
  function wakeApp() {
    var now = Date.now();
    if (now - lastWake < 60000) return;
    lastWake = now;
    if (wakeNote) wakeNote.textContent = 'Waking the book...';
    fetch(APP_URL + '/api/health', { mode: 'cors' })
      .then(function (r) {
        if (wakeNote) wakeNote.textContent = r.ok ? 'The book is awake.' : '';
      })
      .catch(function () {
        if (wakeNote) wakeNote.textContent = '';
      });
  }
  document.querySelectorAll('[data-wake]').forEach(function (el) {
    el.addEventListener('mouseenter', wakeApp);
    el.addEventListener('focus', wakeApp);
  });

  // Draw on the page (wax crayon brush, offline, zero uploads)
  var canvas = document.getElementById('draw-canvas');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  var prompts = [
    'Draw a book that talks.',
    'Draw yourself reading.',
    'Draw the lie the book told you.',
  ];
  var promptEl = document.getElementById('draw-prompt');
  if (promptEl) {
    promptEl.textContent = prompts[Math.floor(Math.random() * prompts.length)];
  }

  var color = '#1f5fc4';
  var brushSize = 10;
  var drawing = false;
  var lastX = 0;
  var lastY = 0;

  function resizeCanvas() {
    var ratio = Math.min(window.devicePixelRatio || 1, 2);
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(300, Math.round(rect.width));
    var h = Math.max(170, Math.round(rect.height));
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
  resizeCanvas();

  function stampDab(x, y) {
    for (var i = 0; i < 6; i++) {
      var ox = (Math.random() - 0.5) * brushSize;
      var oy = (Math.random() - 0.5) * brushSize;
      var r = Math.max(1.2, (brushSize / 4) * Math.random());
      ctx.globalAlpha = 0.22 + Math.random() * 0.28;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function pos(e) {
    var rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', function (e) {
    drawing = true;
    canvas.setPointerCapture(e.pointerId);
    var p = pos(e);
    lastX = p.x;
    lastY = p.y;
    stampDab(p.x, p.y);
  });

  canvas.addEventListener('pointermove', function (e) {
    if (!drawing) return;
    var p = pos(e);
    var dx = p.x - lastX;
    var dy = p.y - lastY;
    var steps = Math.max(1, Math.hypot(dx, dy) / 3);
    for (var i = 1; i <= steps; i++) {
      stampDab(lastX + (dx * i) / steps, lastY + (dy * i) / steps);
    }
    lastX = p.x;
    lastY = p.y;
  });

  canvas.addEventListener('pointerup', function () {
    drawing = false;
  });

  document.querySelectorAll('[data-color]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      color = btn.getAttribute('data-color') || '#1f5fc4';
      document.querySelectorAll('[data-color]').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b === btn));
      });
    });
  });

  document.querySelectorAll('[data-size]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      brushSize = Number(btn.getAttribute('data-size') || '10');
    });
  });

  var clearBtn = document.getElementById('draw-clear');
  if (clearBtn) {
    clearBtn.addEventListener('click', function () {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    });
  }

  var saveBtn = document.getElementById('draw-save');
  if (saveBtn) {
    saveBtn.addEventListener('click', function () {
      var a = document.createElement('a');
      a.download = 'kitaab-band-drawing.png';
      a.href = canvas.toDataURL('image/png');
      a.click();
    });
  }

  // Keyboard sticker stamping (pure canvas paths, no emoji)
  document.querySelectorAll('[data-sticker]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var rect = canvas.getBoundingClientRect();
      var x = 40 + Math.random() * Math.max(60, rect.width - 80);
      var y = 40 + Math.random() * Math.max(60, rect.height - 80);
      var kind = btn.getAttribute('data-sticker');
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      if (kind === 'star') {
        for (var i = 0; i < 10; i++) {
          var rad = i % 2 === 0 ? 18 : 8;
          var ang = (Math.PI / 5) * i - Math.PI / 2;
          if (i === 0) ctx.moveTo(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad);
          else ctx.lineTo(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad);
        }
        ctx.closePath();
        ctx.stroke();
      } else if (kind === 'book') {
        ctx.strokeRect(x - 14, y - 16, 28, 32);
        ctx.beginPath();
        ctx.moveTo(x - 7, y);
        ctx.lineTo(x - 2, y - 6);
        ctx.lineTo(x + 2, y + 6);
        ctx.lineTo(x + 7, y);
        ctx.stroke();
      } else if (kind === 'heart') {
        ctx.arc(x - 7, y - 4, 8, Math.PI, 0);
        ctx.arc(x + 7, y - 4, 8, Math.PI, 0);
        ctx.lineTo(x, y + 14);
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
    });
  });
})();
