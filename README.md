# 🔌 JDBC Live Code Simulator

An interactive browser-based simulator that **visualizes the full JDBC (Java Database Connectivity) lifecycle** step-by-step — with live code debugging, voice narration, and animated pipeline visualization.

![JDBC Simulator](https://img.shields.io/badge/HTML-CSS-JS-cream?style=flat-square&logo=html5)
![License](https://img.shields.io/badge/license-MIT-green?style=flat-square)

---

## ✨ Features

| Feature | Description |
|---|---|
| 🎨 **Cream Theme** | Warm professional cream/ivory design with matching text |
| 🖥️ **Split Layout** | Code editor on the left, live pipeline visualization on the right |
| 📋 **Template Scenarios** | 5 built-in scenarios: MySQL, PostgreSQL, Resource Leak, Null Connection, Syntax Error |
| 🔍 **Syntax Validator** | Catches missing semicolons, unclosed braces, and Java case errors before running |
| 🐛 **Line-by-Line Debugger** | Green highlighted active line steps through code during execution |
| 💬 **Dynamic Captions** | Real-time explanations update above the pipeline at each step |
| 🔊 **Voice Narration** | Toggle AI voice on/off — speaks each step fully before advancing |
| ⏳ **Voice-Sync Steps** | Pointer waits for full narration to finish before moving to the next step |
| 🟡 **Animated Dot** | Smooth indicator glides across 4 pipeline stages (Java App → JDBC API → Driver → DB) |
| 🏷️ **Status Badge** | Live connection status: Idle / Connecting / Connected / Closed / Error |

---

## 🚀 Getting Started

No build tools or dependencies required. Just serve the files with any HTTP server.

### Option 1: Python (recommended)

```bash
cd jdbc-live-simulator
python -m http.server 8000
```

Then open: [http://localhost:8000](http://localhost:8000)

### Option 2: Node.js

```bash
npx serve .
```

---

## 📁 Project Structure

```
jdbc-live-simulator/
├── index.html   # Main HTML layout
├── style.css    # Cream theme, debug line styles, layout
└── app.js       # Simulation engine, voice narration, syntax validator
```

---

## 🧪 How to Use

1. **Select a template** from the "Load Template" dropdown or write your own JDBC code
2. Click **Run** to start the simulation
3. The code editor switches to **debug mode** — the active line is highlighted in green
4. The **animated dot** moves across the pipeline stages in sync with the step
5. The **caption box** above the pipeline explains what is happening at each stage
6. Optionally click **Voice** 🔊 to enable step-by-step audio narration

---

## 🔊 Voice Narration

- Uses the browser's built-in **Web Speech API** — no API key or internet needed
- The simulation **pauses** at each step until narration fully completes before advancing
- Works in Chrome, Edge, Firefox, and Safari

---

## 📚 JDBC Lifecycle Visualized

```
Java App  →  JDBC API (DriverManager)  →  JDBC Driver  →  Database
  [1]              [2]                        [3]             [4]
Class.forName()
getConnection()
createStatement()
executeQuery()
close()
```

---

## 📄 License

MIT License — free to use, modify, and share.
