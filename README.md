# BUM - Neon Arcade Battle

![Game Badge](https://img.shields.io/badge/Game-Multiplayer-magenta) ![Tech](https://img.shields.io/badge/Tech-Node.js%20%7C%20Socket.io%20%7C%20Canvas-cyan) ![Docker](https://img.shields.io/badge/Deployment-Docker-blue)

**BUM** is a high-octane, multiplayer arcade game inspired by classic Bomberman mechanics, reimagined with a neon "Cyberpunk" aesthetic. Built with **Node.js, TypeScript, Socket.io, and HTML5 Canvas**, it runs entirely in the browser and supports both desktop and mobile play with zero installation.

**Live Demo:** [bum.firstdraft.sh](https://bum.firstdraft.sh) _(Example URL)_

---

## 🕹 Game Concept

Players are dropped into a **20x20 neon grid arena**. The objective is simple: **Survive, Destroy, and Score.**

You must place bombs to clear obstacles, collect power-ups, and eliminate enemy players. But you aren't alone—the arena is infested with AI "Creeps" that hunt you down. As the clock ticks, the danger escalates with the arrival of smarter, faster "Mega Creeps."

**The game ends when:**

1.  Time runs out (3 Minutes).
2.  Ranking is determined by the total score.

---

## 🎮 Gameplay Mechanics

### 1. The Arena

- **🟦 Walls (Cyan):** Indestructible barriers.
- **🟧 Boxes (Orange):** Destructible blocks. Blast them to open paths and find items.
- **🔴 Bombs:** Explode after 3 seconds in a cross pattern.
  - _Physics Note:_ Players cannot walk through placed bombs unless they are currently trapped inside one (anti-stuck mechanic).

### 2. Controls

| Action         | 💻 Desktop (Keyboard)   | 📱 Mobile (Touch)          |
| :------------- | :---------------------- | :------------------------- |
| **Move**       | Arrow Keys / W, A, S, D | Virtual D-Pad (Left)       |
| **Place Bomb** | Spacebar                | Bomb Action Button (Right) |

- **Smart Movement:** The game uses **Server-Authoritative Physics** with **Axis Snapping**, ensuring players slide smoothly around corners without getting stuck on pixels.

### 3. Enemies (AI)

- **🟢 Normal Creep:** \* Spawns regularly.
  - Behavior: Wanders randomly. If a player enters within a 5-tile radius, it switches to "Chase Mode."
- **🔴 Mega Creep (The Boss):** \* Spawns when **1:30 (90s)** remains on the clock.
  - Behavior: Faster, smarter, and uses **BFS Pathfinding** to hunt players, navigating around walls and bombs intelligently.

### 4. Scoring System

| Action            | Score Change            |
| :---------------- | :---------------------- |
| Kill Normal Creep | **+30**                 |
| Kill Mega Creep   | **+150**                |
| Kill Player       | **+100**                |
| **Death Penalty** | **-30** (Respawn in 5s) |

---

## ✨ Features

### 🚀 Tech Stack

- **Backend:** Node.js + TypeScript (Strict typing for robust game state).
- **Networking:** Socket.io (Real-time, low-latency bidirectional communication).
- **Frontend:** Vanilla HTML5 Canvas (Optimized rendering, no heavy engines like Unity/Phaser).
- **Infrastructure:** Docker (Multi-stage build) + Nginx (Reverse Proxy with Gzip).

### 📱 Mobile First Design

- **Responsive Canvas:** Automatically scales and centers the map.
- **Camera System:** Smoothly follows the player on smaller screens.
- **Touch Controls:** Glassmorphism-style UI designed for thumbs.

### ⚔️ Game Loop

- **Lobby System:** Players gather in a waiting room. The **Host** (first player) controls the start.
- **Live Leaderboard:** Real-time ranking updates in the HUD.
- **Dynamic Events:**
  - **90s:** Mega Creep Invasion (Visual Warning).
  - **10s:** "Time Up" Countdown.

### ⚡ Power-Ups

Items drop randomly (**30% chance**) when a box is destroyed:

- 🔵 **Bomb Up:** Increase max bombs you can place at once.
- 🔴 **Fire Up:** Increase explosion range.
- 🟡 **Speed Up:** Increase movement speed (Caps at 8).

---

## 🛠 Installation & Setup

### Prerequisites

- Node.js (v18+)
- Docker & Docker Compose (Optional, for production)

### Local Development

1.  **Clone the repository:**

    ```bash
    git clone [https://github.com/your-username/bum-game.git](https://github.com/your-username/bum-game.git)
    cd bum-game
    ```

2.  **Install dependencies:**

    ```bash
    npm install
    ```

3.  **Run in Development Mode:**
    ```bash
    npm run dev
    ```
    - **PC:** Open `http://localhost:3000`
    - **Mobile:** Connect to `http://YOUR_LOCAL_IP:3000` (IP is shown in the terminal).

### Production (Docker)

This project includes a production-ready **Docker Compose** setup with Nginx.

1.  **Build and Run:**

    ```bash
    docker-compose up --build -d
    ```

2.  **Access:**
    - The game runs on Port **80**.
    - Access via `http://localhost`.

---

## 📂 Project Structure

```text
bum-game/
├── src/
│   └── server.ts       # Main Game Engine (Physics, Game Loop, Socket Logic)
├── public/
│   ├── client.js       # Client Logic (Rendering, Inputs, Interpolation)
│   ├── style.css       # Neon UI & Responsive Design
│   └── index.html      # Game Container & HUD
├── nginx/
│   └── nginx.conf      # Reverse Proxy Configuration
├── Dockerfile          # Multi-stage optimized build
├── docker-compose.yml  # Container orchestration
└── package.json
```
