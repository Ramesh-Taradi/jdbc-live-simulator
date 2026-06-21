const SCENARIOS = {
  default: `Class.forName("com.mysql.cj.jdbc.Driver");

Connection con = DriverManager.getConnection(
    "jdbc:mysql://localhost:3306/mydb", "user", "password");

Statement stmt = con.createStatement();

ResultSet rs = stmt.executeQuery("SELECT * FROM employees");

while (rs.next()) {
    System.out.println(rs.getString("name"));
}
rs.close();
stmt.close();
con.close();`,

  postgres: `Class.forName("org.postgresql.Driver");

Connection con = DriverManager.getConnection(
    "jdbc:postgresql://localhost:5432/orders", "admin", "secret");

Statement stmt = con.createStatement();

ResultSet rs = stmt.executeQuery("SELECT id, total FROM orders");

while (rs.next()) {
    System.out.println(rs.getString("id"));
}
rs.close();
stmt.close();
con.close();`,

  leak: `Class.forName("com.mysql.cj.jdbc.Driver");

Connection con = DriverManager.getConnection(
    "jdbc:mysql://localhost:3306/mydb", "user", "password");

Statement stmt = con.createStatement();

ResultSet rs = stmt.executeQuery("SELECT * FROM employees");

while (rs.next()) {
    System.out.println(rs.getString("name"));
}
// Forgot to close resources!`,

  "no-conn": `Class.forName("com.mysql.cj.jdbc.Driver");

// Missing Connection statement!

Statement stmt = con.createStatement();

ResultSet rs = stmt.executeQuery("SELECT * FROM employees");

rs.close();
stmt.close();`,

  syntax: `Class.forName("com.mysql.cj.jdbc.Driver") // Missing semicolon!

Connection con = DriverManager.getConnection(
    "jdbc:mysql://localhost:3306/mydb", "user", "password") // Missing semicolon!

Statement stmt = con.createStatement();

ResultSet rs = stmt.executeQuery("SELECT * FROM employees" // Unclosed parenthesis!

while (rs.next()) {
    System.out.println(rs.getString("name"));
}
rs.close();
stmt.close();
con.close();`
};

const DEFAULT_CODE = SCENARIOS.default;

const editor = document.getElementById('editor');
const editorReadonly = document.getElementById('editor-readonly');
const scenarioSelect = document.getElementById('scenario-select');
const runBtn = document.getElementById('run-btn');
const resetBtn = document.getElementById('reset-btn');
const voiceBtn = document.getElementById('voice-btn');
const logEl = document.getElementById('log');
const badge = document.getElementById('status-badge');
const dot = document.getElementById('dot');
const caption = document.getElementById('pipeline-caption');

const centers = [104, 254, 404, 554];
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let running = false;
let runToken = 0;
let voiceEnabled = false;

// ── Voice Narration ──────────────────────────────────────────
const synth = window.speechSynthesis;

function speak(text) {
  // Always returns a Promise; resolves when speech ends (or immediately if voice off)
  return new Promise((resolve) => {
    if (!voiceEnabled || !synth) {
      resolve();
      return;
    }
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.92;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;
    // Prefer a natural-sounding English voice if available
    const voices = synth.getVoices();
    const preferred = voices.find(v =>
      v.lang.startsWith('en') && (v.name.includes('Google') || v.name.includes('Samantha') || v.name.includes('Alex') || v.name.includes('Daniel'))
    ) || voices.find(v => v.lang.startsWith('en'));
    if (preferred) utterance.voice = preferred;
    utterance.onend = () => resolve();
    utterance.onerror = () => resolve(); // Resolve on error too so simulation never gets stuck
    synth.speak(utterance);
  });
}

// Toggle voice on/off button
if (voiceBtn) {
  voiceBtn.addEventListener('click', () => {
    voiceEnabled = !voiceEnabled;
    voiceBtn.classList.toggle('voice-on', voiceEnabled);
    voiceBtn.classList.toggle('voice-off', !voiceEnabled);
    voiceBtn.setAttribute('aria-pressed', voiceEnabled);
    voiceBtn.innerHTML = voiceEnabled
      ? '<i class="ti ti-volume" aria-hidden="true"></i> Voice'
      : '<i class="ti ti-volume-off" aria-hidden="true"></i> Voice';
    if (voiceEnabled) {
      speak('Voice narration enabled. Click Run to start the JDBC simulation.'); // fire-and-forget for toggle
    } else {
      synth.cancel();
    }
  });
}
// ─────────────────────────────────────────────────────────────

// Mapping simulator status to css style tokens and labels
const STATUS = {
  idle: {
    bg: 'var(--color-background-secondary)',
    fg: 'var(--color-text-secondary)',
    icon: 'ti-circle-dashed',
    label: 'Idle'
  },
  connecting: {
    bg: 'var(--color-background-warning)',
    fg: 'var(--color-text-warning)',
    icon: 'ti-loader-2 spin',
    label: 'Connecting…'
  },
  connected: {
    bg: 'var(--color-background-success)',
    fg: 'var(--color-text-success)',
    icon: 'ti-plug-connected',
    label: 'Connected'
  },
  error: {
    bg: 'var(--color-background-danger)',
    fg: 'var(--color-text-danger)',
    icon: 'ti-alert-triangle',
    label: 'Error'
  },
  closed: {
    bg: 'var(--color-background-info)',
    fg: 'var(--color-text-info)',
    icon: 'ti-plug-off',
    label: 'Closed'
  }
};

/**
 * Updates status badge using predefined styles.
 * @param {string} state
 */
function updateStatus(state) {
  const s = STATUS[state];
  if (!s) return;
  badge.style.background = s.bg;
  badge.style.color = s.fg;
  badge.innerHTML = `<i class="ti ${s.icon}" aria-hidden="true"></i><span>${s.label}</span>`;
}

/**
 * Append line to logs container.
 * @param {string} text
 * @param {string} kind - info, ok, warn, error
 */
function appendLog(text, kind) {
  const colors = {
    info: 'var(--color-text-secondary)',
    ok: 'var(--color-text-success)',
    warn: 'var(--color-text-warning)',
    error: 'var(--color-text-danger)'
  };
  
  const line = document.createElement('div');
  line.className = 'log-line';
  line.style.color = colors[kind] || colors.info;
  
  const prefix = document.createElement('span');
  prefix.className = 'log-prefix';
  prefix.innerHTML = '&#8250;';
  
  const content = document.createElement('span');
  content.textContent = text;
  
  line.appendChild(prefix);
  line.appendChild(content);
  
  logEl.appendChild(line);
  logEl.scrollTop = logEl.scrollHeight;
}

/**
 * Animates the orange indicator dot horizontally.
 * @param {number} targetX
 */
function animateDot(targetX) {
  const startX = parseFloat(dot.getAttribute('cx')) || centers[0];
  if (reducedMotion) {
    dot.setAttribute('cx', targetX);
    return;
  }
  
  const duration = 1800; // ms
  const startTime = performance.now();
  
  function frame(now) {
    const elapsed = now - startTime;
    const t = Math.min(elapsed / duration, 1);
    
    // Ease-in-out quadratic curve
    const eased = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
    
    const currentX = startX + (targetX - startX) * eased;
    dot.setAttribute('cx', currentX);
    
    if (t < 1) {
      requestAnimationFrame(frame);
    }
  }
  requestAnimationFrame(frame);
}

/**
 * Activates connection lines and boxes on the pipeline.
 * @param {number[]} activeBoxes - Index of active boxes [0-3]
 * @param {number[]} activeConns - Index of active lines [0-2]
 */
function setActive(activeBoxes, activeConns) {
  [0, 1, 2, 3].forEach(b => {
    const box = document.getElementById(`box${b}`);
    if (box) {
      box.classList.toggle('dim', !activeBoxes.includes(b));
    }
  });
  
  [0, 1, 2].forEach(c => {
    const conn = document.getElementById(`conn${c}`);
    if (conn) {
      conn.classList.toggle('active', activeConns.includes(c));
    }
  });
}

/**
 * Performs simple validation of Java syntax for common errors.
 * @param {string} code
 * @returns {string[]} Array of syntax error messages
 */
function validateJavaSyntax(code) {
  const errors = [];
  
  // 1. Matching Braces only (curly braces for blocks)
  let braceDepth = 0;
  const lines = code.split('\n');
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    // Skip comments
    if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) return;
    for (const ch of trimmed) {
      if (ch === '{') braceDepth++;
      if (ch === '}') braceDepth--;
    }
  });
  if (braceDepth > 0) {
    errors.push(`Missing closing brace '}': ${braceDepth} unclosed block(s) found.`);
  } else if (braceDepth < 0) {
    errors.push(`Extra closing brace '}': Found ${-braceDepth} unmatched closing brace(s).`);
  }

  // 2. Statement Endings (Semicolons) — respects multi-line expressions
  let parenDepth = 0;
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.length === 0) return;
    
    // Skip comment lines
    if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) return;
    
    // Track open/close parentheses to detect multi-line method calls
    for (const ch of trimmed) {
      if (ch === '(') parenDepth++;
      if (ch === ')') parenDepth--;
    }
    
    // If we're inside an open parenthesis (e.g. a multi-line call), skip semicolon check
    if (parenDepth > 0) return;
    
    // Skip block headers (while, if, for, try, catch, else)
    if (/^(while|if|else\s*if|for|try|catch|else)\s*[\({]/.test(trimmed) || trimmed === 'else' || trimmed === 'else {' || trimmed.startsWith('else {')) return;
    
    // Skip lines that are continuations (start with string literals or operators)
    if (trimmed.startsWith('"') || trimmed.startsWith("'") || trimmed.startsWith('.') || trimmed.startsWith('+') || trimmed.startsWith('//')) return;
    
    // Now check: line must end with ; { } or ,
    if (!trimmed.endsWith(';') && !trimmed.endsWith('{') && !trimmed.endsWith('}') && !trimmed.endsWith(',')) {
      errors.push(`Line ${idx + 1}: Statement appears to be missing a semicolon ';'.`);
    }
  });
  
  // 3. Common Java Case Sensitivity Checks
  if (/Class\.forname\s*\(/.test(code) || /class\.forName\s*\(/.test(code)) {
    errors.push(`Syntax error: Use 'Class.forName' (Java is case-sensitive).`);
  }
  if (/Drivermanager\./.test(code) || /driverManager\./.test(code)) {
    errors.push(`Syntax error: Use 'DriverManager' (Java is case-sensitive).`);
  }
  
  return errors;
}

/**
 * Resets the visual environment.
 * @param {boolean} clearCode - Reverts the editor's text to default template
 */
function resetVisuals(clearCode) {
  logEl.innerHTML = '';
  updateStatus('idle');
  setActive([], []);
  dot.setAttribute('cx', centers[0]);
  
  if (editor) editor.classList.remove('hidden');
  if (editorReadonly) {
    editorReadonly.classList.add('hidden');
    editorReadonly.innerHTML = '';
  }
  
  if (caption) {
    caption.textContent = 'Ready. Click "Run" to begin the JDBC lifecycle simulation.';
  }
  if (clearCode) {
    editor.value = DEFAULT_CODE;
    if (scenarioSelect) scenarioSelect.value = 'default';
  }
}

/**
 * Evaluates instructions in code using simple regular expressions.
 * @param {string} code
 * @returns {Array<{type: string, index: number, detail: string}>} Array of sequence events
 */
function analyzeCode(code) {
  const events = [];
  let m;
  
  // 1. Driver loading
  m = /Class\.forName\s*\(\s*["']([^"']*)["']/.exec(code);
  if (m) {
    events.push({ type: 'driver', index: m.index, detail: m[1] });
  }
  
  // 2. Database connection
  m = /DriverManager\.getConnection\s*\(([^)]*)\)/.exec(code);
  if (m) {
    const urlMatch = /["']([^"']*)["']/.exec(m[1]);
    events.push({ type: 'connect', index: m.index, detail: urlMatch ? urlMatch[1] : '(no url found)' });
  }
  
  // 3. Statement creation
  m = /\.(createStatement|prepareStatement|prepareCall)\s*\(/.exec(code);
  if (m) {
    events.push({ type: 'statement', index: m.index, detail: m[1] });
  }
  
  // 4. Query execution
  m = /\.(executeQuery|executeUpdate|execute)\s*\(([^)]*)\)/.exec(code);
  if (m) {
    const sqlMatch = /["']([^"']*)["']/.exec(m[2]);
    events.push({ type: 'execute', index: m.index, detail: sqlMatch ? sqlMatch[1] : '(query)' });
  }
  
  // 5. Connection/Resources cleanup
  const closes = [...code.matchAll(/\.close\s*\(\s*\)/g)];
  if (closes.length > 0) {
    events.push({ type: 'close', index: closes[0].index, detail: `${closes.length} resource(s)` });
  }
  
  // Sort events chronologically by order of appearance in code editor
  events.sort((a, b) => a.index - b.index);
  return events;
}

/**
 * Runs the visual JDBC execution simulation.
 */
function runSimulation() {
  if (running) return;
  
  const code = editor.value;
  
  // Validate Syntax first
  const syntaxErrors = validateJavaSyntax(code);
  if (syntaxErrors.length > 0) {
    resetVisuals(false);
    syntaxErrors.forEach(err => {
      appendLog(err, 'error');
    });
    if (caption) {
      caption.innerHTML = `<strong>Compilation Failed:</strong> ${syntaxErrors.length} syntax error(s) found. Check the console below.`;
    }
    updateStatus('error');
    return;
  }
  
  const events = analyzeCode(code);
  resetVisuals(false);
  
  if (events.length === 0) {
    appendLog('No recognizable JDBC calls found in the code. Please include valid JDBC API calls.', 'warn');
    if (caption) {
      caption.innerHTML = `<strong>Syntax Warning:</strong> No JDBC operations detected. Add database calls to animate the pipeline.`;
    }
    return;
  }
  
  // Enter Debug Mode: Hide textarea, show readonly div
  if (editor) editor.classList.add('hidden');
  if (editorReadonly) {
    editorReadonly.classList.remove('hidden');
    
    // Generate HTML with line numbers
    const lines = code.split('\n');
    let html = '';
    lines.forEach((line, idx) => {
      const lineNum = idx + 1;
      const escaped = line
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      html += `<div class="debug-line" id="debug-line-${lineNum}"><span class="line-number">${lineNum}</span><span class="line-content">${escaped || ' '}</span></div>`;
    });
    editorReadonly.innerHTML = html;
  }
  
  running = true;
  runBtn.disabled = true;
  
  const myToken = ++runToken;
  let hasConnected = false;
  let hasStatement = false;
  let hadError = false;
  let hasClosed = false;
  let i = 0;
  
  // Function to highlight active debugging line
  function highlightDebugLine(index) {
    const lineNum = code.substring(0, index).split('\n').length;
    document.querySelectorAll('.debug-line').forEach(l => l.classList.remove('active-debug-line'));
    const activeEl = document.getElementById(`debug-line-${lineNum}`);
    if (activeEl) {
      activeEl.classList.add('active-debug-line');
      activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }
  
  function handleEvent(ev) {
    highlightDebugLine(ev.index);
    
    if (ev.type === 'driver') {
      speak(`Step 1: Load Driver. The line Class dot forName loads the ${ev.detail} driver class into memory. This tells Java which database vendor driver to use when making connections.`);
      appendLog(`Loading driver class "${ev.detail}"...`, 'info');
      if (caption) {
        caption.innerHTML = `<strong>Step 1: Load Driver</strong> — <code>Class.forName("${ev.detail}")</code> registers the database driver with the DriverManager.`;
      }
      setActive([0, 2], []);
      animateDot(centers[2]);
      appendLog('Driver loaded successfully.', 'ok');
    } 
    else if (ev.type === 'connect') {
      speak(`Step 2: Get Connection. DriverManager dot getConnection opens a live network connection to the database at ${ev.detail}. The connection object is your bridge between Java and the data store.`);
      updateStatus('connecting');
      appendLog(`Connecting to database at "${ev.detail}"...`, 'info');
      if (caption) {
        caption.innerHTML = `<strong>Step 2: Get Connection</strong> — <code>DriverManager.getConnection()</code> opens a socket link to the data store at <code>${ev.detail}</code>.`;
      }
      setActive([0, 1, 2], [0, 1]);
      animateDot(centers[2]);
      hasConnected = true;
      appendLog('Connection established successfully.', 'ok');
      updateStatus('connected');
    } 
    else if (ev.type === 'statement') {
      if (!hasConnected) {
        speak(`Error: Null Connection. You called ${ev.detail} before establishing a database connection. This will cause a Null Pointer Exception at runtime. Always open a connection before creating a statement.`);
        appendLog(`Warning: ${ev.detail}() called but connection is not established. This will throw a NullPointerException!`, 'error');
        if (caption) {
          caption.innerHTML = `<strong>Error: Null Connection</strong> — Attempted to call <code>${ev.detail}()</code> before establishing a connection.`;
        }
        updateStatus('error');
        hadError = true;
      } else {
        speak(`Step 3: Create Statement. Calling connection dot ${ev.detail} creates a Statement object. This is the container that will hold and send your SQL query to the database.`);
        appendLog(`Creating statement object (${ev.detail})...`, 'info');
        if (caption) {
          caption.innerHTML = `<strong>Step 3: Create Statement</strong> — <code>con.${ev.detail}()</code> builds a command container to execute SQL statements.`;
        }
        setActive([0, 1, 2], [0, 1]);
        animateDot(centers[1]);
        hasStatement = true;
        appendLog('Statement object is ready for use.', 'ok');
      }
    } 
    else if (ev.type === 'execute') {
      if (!hasStatement) {
        speak(`Error: No Statement object. You attempted to execute a query without first creating a Statement. Always call createStatement before executing any SQL.`);
        appendLog('Warning: Query executed directly without creating a Statement or PreparedStatement object.', 'error');
        if (caption) {
          caption.innerHTML = `<strong>Error: No Statement</strong> — Attempted to execute query without first creating a Statement object.`;
        }
        updateStatus('error');
        hadError = true;
      } else {
        speak(`Step 4: Execute SQL Query. The query "${ev.detail}" is transmitted to the database engine. The database processes it and sends back the matching rows as a Result Set.`);
        appendLog(`Executing SQL statement: "${ev.detail}"...`, 'info');
        if (caption) {
          caption.innerHTML = `<strong>Step 4: Execute SQL Query</strong> — <code>stmt.executeQuery("${ev.detail}")</code> transmits the query to the DB and returns the ResultSet.`;
        }
        setActive([2, 3], [2]);
        animateDot(centers[3]);
        appendLog('Query execution complete. Results retrieved.', 'ok');
      }
    } 
    else if (ev.type === 'close') {
      speak(`Step 5: Clean Up Resources. Calling close on the result set, statement, and connection releases the database locks and network sockets. Always close resources to prevent connection leaks in production.`);
      appendLog(`Closing resources (${ev.detail})...`, 'info');
      if (caption) {
        caption.innerHTML = `<strong>Step 5: Clean Up Resources</strong> — <code>close()</code> releases the connection and statement locks back to the database.`;
      }
      setActive([], []);
      animateDot(centers[0]);
      hasClosed = true;
      appendLog('All open resources closed successfully.', 'ok');
      if (!hadError) {
        updateStatus('closed');
      }
    }
  }
  
  async function handleEventAsync(ev) {
    highlightDebugLine(ev.index);

    if (ev.type === 'driver') {
      await speak(`Step 1: Load Driver. The line Class dot forName loads the ${ev.detail} driver class into memory. This tells Java which database vendor driver to use when making connections.`);
      appendLog(`Loading driver class "${ev.detail}"...`, 'info');
      if (caption) caption.innerHTML = `<strong>Step 1: Load Driver</strong> — <code>Class.forName("${ev.detail}")</code> registers the database driver with the DriverManager.`;
      setActive([0, 2], []);
      animateDot(centers[2]);
      appendLog('Driver loaded successfully.', 'ok');
    }
    else if (ev.type === 'connect') {
      updateStatus('connecting');
      await speak(`Step 2: Get Connection. DriverManager dot getConnection opens a live network connection to the database at ${ev.detail}. The connection object is your bridge between Java and the data store.`);
      appendLog(`Connecting to database at "${ev.detail}"...`, 'info');
      if (caption) caption.innerHTML = `<strong>Step 2: Get Connection</strong> — <code>DriverManager.getConnection()</code> opens a socket link to the data store at <code>${ev.detail}</code>.`;
      setActive([0, 1, 2], [0, 1]);
      animateDot(centers[2]);
      hasConnected = true;
      appendLog('Connection established successfully.', 'ok');
      updateStatus('connected');
    }
    else if (ev.type === 'statement') {
      if (!hasConnected) {
        await speak(`Error: Null Connection. You called ${ev.detail} before establishing a database connection. This will cause a Null Pointer Exception at runtime. Always open a connection before creating a statement.`);
        appendLog(`Warning: ${ev.detail}() called but connection is not established. This will throw a NullPointerException!`, 'error');
        if (caption) caption.innerHTML = `<strong>Error: Null Connection</strong> — Attempted to call <code>${ev.detail}()</code> before establishing a connection.`;
        updateStatus('error');
        hadError = true;
      } else {
        await speak(`Step 3: Create Statement. Calling connection dot ${ev.detail} creates a Statement object. This is the container that will hold and send your SQL query to the database.`);
        appendLog(`Creating statement object (${ev.detail})...`, 'info');
        if (caption) caption.innerHTML = `<strong>Step 3: Create Statement</strong> — <code>con.${ev.detail}()</code> builds a command container to execute SQL statements.`;
        setActive([0, 1, 2], [0, 1]);
        animateDot(centers[1]);
        hasStatement = true;
        appendLog('Statement object is ready for use.', 'ok');
      }
    }
    else if (ev.type === 'execute') {
      if (!hasStatement) {
        await speak(`Error: No Statement object. You attempted to execute a query without first creating a Statement. Always call createStatement before executing any SQL.`);
        appendLog('Warning: Query executed directly without creating a Statement or PreparedStatement object.', 'error');
        if (caption) caption.innerHTML = `<strong>Error: No Statement</strong> — Attempted to execute query without first creating a Statement object.`;
        updateStatus('error');
        hadError = true;
      } else {
        await speak(`Step 4: Execute SQL Query. The query "${ev.detail}" is transmitted to the database engine. The database processes it and sends back the matching rows as a Result Set.`);
        appendLog(`Executing SQL statement: "${ev.detail}"...`, 'info');
        if (caption) caption.innerHTML = `<strong>Step 4: Execute SQL Query</strong> — <code>stmt.executeQuery("${ev.detail}")</code> transmits the query to the DB and returns the ResultSet.`;
        setActive([2, 3], [2]);
        animateDot(centers[3]);
        appendLog('Query execution complete. Results retrieved.', 'ok');
      }
    }
    else if (ev.type === 'close') {
      await speak(`Step 5: Clean Up Resources. Calling close on the result set, statement, and connection releases the database locks and network sockets. Always close resources to prevent connection leaks in production.`);
      appendLog(`Closing resources (${ev.detail})...`, 'info');
      if (caption) caption.innerHTML = `<strong>Step 5: Clean Up Resources</strong> — <code>close()</code> releases the connection and statement locks back to the database.`;
      setActive([], []);
      animateDot(centers[0]);
      hasClosed = true;
      appendLog('All open resources closed successfully.', 'ok');
      if (!hadError) updateStatus('closed');
    }
  }

  async function step() {
    if (myToken !== runToken) return;

    if (i >= events.length) {
      document.querySelectorAll('.debug-line').forEach(l => l.classList.remove('active-debug-line'));

      if (!hasConnected) {
        appendLog('Result: Connection was never established. Visualized pipeline aborted.', 'error');
        if (caption) caption.innerHTML = `<strong>Execution Blocked:</strong> Visualized pipeline aborted because no connection could be made.`;
        updateStatus('error');
        await speak(`Execution blocked. The JDBC pipeline was aborted because no database connection was established.`);
      } else if (!hasClosed) {
        appendLog('Warning: Resources were not closed. This can leak connection handles in production environments.', 'warn');
        if (caption) caption.innerHTML = `<strong>Finished (Leak Warning):</strong> Simulator completed but database connection resources were not closed!`;
        await speak(`Warning: Execution finished but database resources were not closed. This can cause connection leaks in production environments.`);
      } else {
        if (caption) caption.innerHTML = `<strong>Execution Finished:</strong> JDBC pipeline run completed successfully and all connections closed.`;
        await speak(`Execution complete. The full JDBC lifecycle ran successfully. Driver loaded, connection opened, query executed, and all resources closed cleanly.`);
      }

      running = false;
      runBtn.disabled = false;
      return;
    }

    await handleEventAsync(events[i]);
    i++;
    // Brief pause between steps (800ms) — voice already provided the main delay
    await new Promise(r => setTimeout(r, 800));
    step();
  }

  step();
}

// Bind button listeners
runBtn.addEventListener('click', runSimulation);
resetBtn.addEventListener('click', () => resetVisuals(true));

scenarioSelect.addEventListener('change', (e) => {
  const selected = e.target.value;
  if (SCENARIOS[selected]) {
    editor.value = SCENARIOS[selected];
    resetVisuals(false);
  }
});

// Initialize application state
editor.value = DEFAULT_CODE;
resetVisuals(false);

// Automatically execute initial run after small delay
setTimeout(runSimulation, 600);
