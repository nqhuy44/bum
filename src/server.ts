import express from "express";
import { createServer } from "http";
import { Server, Socket } from "socket.io";
import path from "path";
import { networkInterfaces } from "os";

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);
const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, "../public")));

// --- CONFIG ---
const TILE_SIZE = 32;
const MAP_SIZE = 20;
const GAME_DURATION = 180;
const PLAYER_SIZE = 26;

const SCORE_PLAYER = 100;
const SCORE_CREEP = 30;
const SCORE_GREAT_CREEP = 150;
const PENALTY_DEATH = 30;
const RESPAWN_TIME_PLAYER = 5000;

interface Player {
  id: string;
  username: string;
  x: number;
  y: number;
  color: string;
  score: number;
  isAlive: boolean;
  respawnTime: number;
  inputDir: { x: number; y: number };
  speed: number;
  bombRange: number;
  maxBombs: number;
  currentBombs: number;
  isHost: boolean;
}

interface Creep {
  id: string;
  x: number;
  y: number;
  dir: { x: number; y: number };
  type: "normal" | "great";
  speed: number;
  scoreVal: number;
  aiTimer: number; // Logic tick
  mode: "wander" | "chase"; // Normal creep state
}

interface Item {
  id: string;
  x: number;
  y: number;
  type: "range" | "bomb" | "speed";
}

interface Room {
  id: string;
  players: Record<string, Player>;
  map: number[][];
  bombs: any[];
  creeps: Creep[];
  explosions: any[];
  items: Item[];
  timeLeft: number;
  state: "lobby" | "countdown" | "playing" | "ended";
  megaSpawned: boolean;
}

const rooms: Record<string, Room> = {};
const NEON_PALETTE = [
  "#00FFFF",
  "#FF00FF",
  "#00FF00",
  "#FFFF00",
  "#FF0000",
  "#FFFFFF",
  "#9D00FF",
  "#0088FF",
];

// --- UTILS ---
function getUniqueColor(existingPlayers: Record<string, Player>): string {
  const usedColors = Object.values(existingPlayers).map((p) => p.color);
  const available = NEON_PALETTE.filter((c) => !usedColors.includes(c));
  return available.length > 0
    ? available[0]
    : `hsl(${Math.random() * 360}, 100%, 50%)`;
}

function checkCollision(
  nextX: number,
  nextY: number,
  room: Room,
  currentX?: number,
  currentY?: number
): boolean {
  const padding = 2;
  const points = [
    { x: nextX + padding, y: nextY + padding },
    { x: nextX + PLAYER_SIZE - padding, y: nextY + padding },
    { x: nextX + padding, y: nextY + PLAYER_SIZE - padding },
    { x: nextX + PLAYER_SIZE - padding, y: nextY + PLAYER_SIZE - padding },
  ];

  for (let p of points) {
    const c = Math.floor(p.x / TILE_SIZE);
    const r = Math.floor(p.y / TILE_SIZE);
    if (r < 0 || c < 0 || r >= MAP_SIZE || c >= MAP_SIZE) return true;
    if (room.map[r][c] === 1 || room.map[r][c] === 2) return true;

    const playerRect = {
      l: nextX,
      r: nextX + PLAYER_SIZE,
      t: nextY,
      b: nextY + PLAYER_SIZE,
    };
    for (let b of room.bombs) {
      const bombRect = {
        l: b.x,
        r: b.x + TILE_SIZE,
        t: b.y,
        b: b.y + TILE_SIZE,
      };
      if (
        playerRect.l < bombRect.r &&
        playerRect.r > bombRect.l &&
        playerRect.t < bombRect.b &&
        playerRect.b > bombRect.t
      ) {
        if (currentX !== undefined && currentY !== undefined) {
          const curRect = {
            l: currentX,
            r: currentX + PLAYER_SIZE,
            t: currentY,
            b: currentY + PLAYER_SIZE,
          };
          if (
            curRect.l < bombRect.r &&
            curRect.r > bombRect.l &&
            curRect.t < bombRect.b &&
            curRect.b > bombRect.t
          )
            continue;
        }
        return true;
      }
    }
  }
  return false;
}

function getNextStep(
  startX: number,
  startY: number,
  targetX: number,
  targetY: number,
  room: Room
): { x: number; y: number } {
  const startTileX = Math.floor((startX + 16) / TILE_SIZE);
  const startTileY = Math.floor((startY + 16) / TILE_SIZE);
  const targetTileX = Math.floor((targetX + 16) / TILE_SIZE);
  const targetTileY = Math.floor((targetY + 16) / TILE_SIZE);

  if (startTileX === targetTileX && startTileY === targetTileY)
    return { x: 0, y: 0 };

  const queue: {
    x: number;
    y: number;
    firstMove: { x: number; y: number } | null;
  }[] = [];
  const visited = new Set<string>();
  queue.push({ x: startTileX, y: startTileY, firstMove: null });
  visited.add(`${startTileX},${startTileY}`);

  const dirs = [
    { x: 0, y: -1 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
    { x: 1, y: 0 },
  ];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.x === targetTileX && current.y === targetTileY)
      return current.firstMove || { x: 0, y: 0 };

    for (const d of dirs) {
      const nx = current.x + d.x,
        ny = current.y + d.y;
      const key = `${nx},${ny}`;
      if (nx < 0 || ny < 0 || nx >= MAP_SIZE || ny >= MAP_SIZE) continue;
      if (visited.has(key)) continue;
      if (room.map[ny][nx] !== 0) continue;
      if (
        room.bombs.some(
          (b: any) =>
            Math.round(b.x / TILE_SIZE) === nx &&
            Math.round(b.y / TILE_SIZE) === ny
        )
      )
        continue;

      visited.add(key);
      queue.push({
        x: nx,
        y: ny,
        firstMove: current.firstMove ? current.firstMove : d,
      });
    }
  }
  return { x: 0, y: 0 };
}

function generateMap(): number[][] {
  let m = [];
  for (let r = 0; r < MAP_SIZE; r++) {
    let row = [];
    for (let c = 0; c < MAP_SIZE; c++) {
      if (r === 0 || c === 0 || r === MAP_SIZE - 1 || c === MAP_SIZE - 1)
        row.push(1);
      else if (r % 2 === 0 && c % 2 === 0) row.push(1);
      else if (Math.random() < 0.3) row.push(2);
      else row.push(0);
    }
    m.push(row);
  }
  m[1][1] = 0;
  m[1][2] = 0;
  m[2][1] = 0;
  return m;
}

function spawnCreep(room: Room, type: "normal" | "great" = "normal") {
  let cx = 1,
    cy = 1,
    attempts = 0;
  do {
    cx = Math.floor(Math.random() * MAP_SIZE);
    cy = Math.floor(Math.random() * MAP_SIZE);
    attempts++;
  } while (room.map[cy][cx] !== 0 && attempts < 100);

  if (room.map[cy][cx] === 0) {
    room.creeps.push({
      id: `c_${Date.now()}_${Math.random()}`,
      x: cx * TILE_SIZE,
      y: cy * TILE_SIZE,
      dir: { x: 0, y: 0 },
      type: type,
      speed: type === "great" ? 2.5 : 1.5,
      scoreVal: type === "great" ? SCORE_GREAT_CREEP : SCORE_CREEP,
      aiTimer: 0,
      mode: "wander",
    });
  }
}

// --- SOCKET ---
io.on("connection", (socket: Socket) => {
  let currentRoomId: string | null = null;

  socket.on("createGame", (username) => {
    const roomId = Math.floor(100000 + Math.random() * 900000).toString();
    rooms[roomId] = {
      id: roomId,
      players: {},
      map: generateMap(),
      bombs: [],
      creeps: [],
      explosions: [],
      items: [],
      timeLeft: 3,
      state: "lobby",
      megaSpawned: false,
    };
    joinRoom(socket, roomId, username, true);
  });

  socket.on("joinGame", ({ roomId, username }) => {
    if (!rooms[roomId]) return socket.emit("errorMsg", "Room not found");
    joinRoom(socket, roomId, username, false);
  });

  function joinRoom(
    socket: Socket,
    roomId: string,
    username: string,
    isHost: boolean
  ) {
    currentRoomId = roomId;
    socket.join(roomId);
    rooms[roomId].players[socket.id] = {
      id: socket.id,
      username: username || "Player",
      x: TILE_SIZE + 3,
      y: TILE_SIZE + 3,
      color: getUniqueColor(rooms[roomId].players),
      score: 0,
      isAlive: true,
      respawnTime: 0,
      inputDir: { x: 0, y: 0 },
      speed: 4,
      bombRange: 2,
      maxBombs: 1,
      currentBombs: 0,
      isHost: isHost,
    };
    socket.emit("joined", { roomId, isHost });
  }

  socket.on("startGame", () => {
    if (!currentRoomId || !rooms[currentRoomId]) return;
    const room = rooms[currentRoomId];
    const player = room.players[socket.id];
    if (player && player.isHost && room.state === "lobby") {
      room.state = "countdown";
      room.timeLeft = 3;
      for (let i = 0; i < 6; i++) spawnCreep(room, "normal");
      io.to(room.id).emit("gameStarted");
    }
  });

  socket.on("updateInput", (dir) => {
    if (!currentRoomId || !rooms[currentRoomId]) return;
    const p = rooms[currentRoomId].players[socket.id];
    if (p) p.inputDir = dir;
  });

  socket.on("placeBomb", () => {
    if (!currentRoomId || !rooms[currentRoomId]) return;
    const room = rooms[currentRoomId];
    if (room.state !== "playing") return;
    const p = room.players[socket.id];
    if (!p || !p.isAlive || p.currentBombs >= p.maxBombs) return;

    const cx = p.x + PLAYER_SIZE / 2;
    const cy = p.y + PLAYER_SIZE / 2;
    const bx = Math.floor(cx / TILE_SIZE) * TILE_SIZE;
    const by = Math.floor(cy / TILE_SIZE) * TILE_SIZE;

    const exists = room.bombs.find((b: any) => b.x === bx && b.y === by);
    if (!exists) {
      room.bombs.push({
        x: bx,
        y: by,
        range: p.bombRange,
        owner: socket.id,
        placedAt: Date.now(),
      });
      p.currentBombs++;
    }
  });

  socket.on("disconnect", () => {
    if (currentRoomId && rooms[currentRoomId])
      delete rooms[currentRoomId].players[socket.id];
  });
});

// --- LOOP ---
setInterval(() => {
  const now = Date.now();
  for (const roomId in rooms) {
    const room = rooms[roomId];

    if (room.state === "lobby") {
      io.to(roomId).emit("lobbyUpdate", Object.values(room.players));
      continue;
    }

    if (room.state === "countdown") {
      room.timeLeft -= 1 / 60;
      if (room.timeLeft <= 0) {
        room.state = "playing";
        room.timeLeft = GAME_DURATION;
        room.megaSpawned = false;
      }
    } else if (room.state === "playing") {
      room.timeLeft -= 1 / 60;
      if (room.timeLeft <= 0) {
        room.state = "ended";
        io.to(roomId).emit("gameOver", room.players);
      }

      // SPAWN MEGA (90s)
      if (room.timeLeft <= 90 && !room.megaSpawned) {
        const count = Math.floor(Math.random() * 3) + 1;
        io.to(roomId).emit("megaCreepWarning");
        for (let i = 0; i < count; i++) spawnCreep(room, "great");
        room.megaSpawned = true;
      }
      // Time Warning
      if (room.timeLeft <= 10 && room.timeLeft > 0)
        io.to(roomId).emit("timeWarning", Math.ceil(room.timeLeft));
      // Refill
      if (
        room.creeps.filter((c) => c.type === "normal").length < 5 &&
        Math.random() < 0.005
      )
        spawnCreep(room, "normal");

      // PLAYERS
      for (let pid in room.players) {
        const p = room.players[pid];
        if (!p.isAlive) continue;
        let dx = p.inputDir.x,
          dy = p.inputDir.y;
        if (dx && dy) {
          dx *= 0.707;
          dy *= 0.707;
        }
        if (Math.abs(dx) > 0 && Math.abs(dy) < 0.1) {
          const centerY =
            Math.round(p.y / TILE_SIZE) * TILE_SIZE +
            (TILE_SIZE - PLAYER_SIZE) / 2;
          p.y += Math.abs(p.y - centerY) > 1 ? (centerY - p.y) * 0.2 : 0;
          if (Math.abs(p.y - centerY) <= 1) p.y = centerY;
        }
        if (Math.abs(dy) > 0 && Math.abs(dx) < 0.1) {
          const centerX =
            Math.round(p.x / TILE_SIZE) * TILE_SIZE +
            (TILE_SIZE - PLAYER_SIZE) / 2;
          p.x += Math.abs(p.x - centerX) > 1 ? (centerX - p.x) * 0.2 : 0;
          if (Math.abs(p.x - centerX) <= 1) p.x = centerX;
        }
        const moveX = dx * p.speed,
          moveY = dy * p.speed;
        if (moveX !== 0 && !checkCollision(p.x + moveX, p.y, room, p.x, p.y))
          p.x += moveX;
        if (moveY !== 0 && !checkCollision(p.x, p.y + moveY, room, p.x, p.y))
          p.y += moveY;

        room.items = room.items.filter((item) => {
          const cx = p.x + PLAYER_SIZE / 2,
            cy = p.y + PLAYER_SIZE / 2;
          if (
            Math.abs(cx - (item.x + TILE_SIZE / 2)) < 15 &&
            Math.abs(cy - (item.y + TILE_SIZE / 2)) < 15
          ) {
            if (item.type === "bomb") p.maxBombs++;
            if (item.type === "range") p.bombRange++;
            if (item.type === "speed") p.speed = Math.min(p.speed + 1, 8);
            return false;
          }
          return true;
        });
      }

      // CREEP AI
      room.creeps.forEach((c) => {
        c.aiTimer--;

        // --- 1. FIND NEAREST ALIVE TARGET ---
        let target = null;
        let minDist = 9999;
        for (let pid in room.players) {
          const p = room.players[pid];
          if (!p.isAlive) continue;
          const dist = Math.sqrt((p.x - c.x) ** 2 + (p.y - c.y) ** 2);
          if (dist < minDist) {
            minDist = dist;
            target = p;
          }
        }

        // --- 2. MEGA CREEP BEHAVIOR ---
        if (c.type === "great") {
          if (c.aiTimer <= 0) {
            c.aiTimer = 10;
            if (target) {
              c.dir = getNextStep(c.x, c.y, target.x, target.y, room);
            } else {
              // IF NO TARGET, WANDER RANDOMLY (Fix for standing still)
              c.dir = [
                { x: 1, y: 0 },
                { x: -1, y: 0 },
                { x: 0, y: 1 },
                { x: 0, y: -1 },
              ][Math.floor(Math.random() * 4)];
            }
          }
          // Move
          const nextX = c.x + c.dir.x * c.speed;
          const nextY = c.y + c.dir.y * c.speed;
          if (!checkCollision(nextX, nextY, room)) {
            c.x = nextX;
            c.y = nextY;
          } else {
            // Stuck? Reset timer to pick new dir faster
            c.aiTimer = 0;
          }
        }

        // --- 3. NORMAL CREEP BEHAVIOR ---
        if (c.type === "normal") {
          // Vision Check: Is player within 5 tiles?
          if (target && minDist < TILE_SIZE * 5) c.mode = "chase";
          else c.mode = "wander";

          if (c.mode === "chase" && target && c.aiTimer <= 0) {
            c.aiTimer = 20; // Recalc path
            c.dir = getNextStep(c.x, c.y, target.x, target.y, room);
          }

          const nextX = c.x + c.dir.x * c.speed;
          const nextY = c.y + c.dir.y * c.speed;

          if (
            (c.dir.x === 0 && c.dir.y === 0) ||
            checkCollision(nextX, nextY, room)
          ) {
            // Force random direction if hit wall
            const dirs = [
              { x: 1, y: 0 },
              { x: -1, y: 0 },
              { x: 0, y: 1 },
              { x: 0, y: -1 },
            ];
            const validDirs = dirs.filter(
              (d) => !checkCollision(c.x + d.x * 5, c.y + d.y * 5, room)
            );
            if (validDirs.length > 0)
              c.dir = validDirs[Math.floor(Math.random() * validDirs.length)];
            else c.dir = { x: -c.dir.x, y: -c.dir.y };
            c.aiTimer = 0; // Reset chase timer if we hit a wall
          } else {
            c.x = nextX;
            c.y = nextY;
          }
          // Small chance to random turn
          if (Math.random() < 0.01)
            c.dir = [
              { x: 1, y: 0 },
              { x: -1, y: 0 },
              { x: 0, y: 1 },
              { x: 0, y: -1 },
            ][Math.floor(Math.random() * 4)];
        }

        // Kill
        for (let pid in room.players) {
          let p = room.players[pid];
          if (
            p.isAlive &&
            Math.abs(p.x - c.x) < 20 &&
            Math.abs(p.y - c.y) < 20
          ) {
            p.isAlive = false;
            p.respawnTime = now + RESPAWN_TIME_PLAYER;
          }
        }
      });

      for (let pid in room.players) {
        let p = room.players[pid];
        if (!p.isAlive && now > p.respawnTime) {
          let rx = 1,
            ry = 1;
          for (let k = 0; k < 50; k++) {
            const tx = Math.floor(Math.random() * MAP_SIZE),
              ty = Math.floor(Math.random() * MAP_SIZE);
            if (room.map[ty][tx] === 0) {
              rx = tx;
              ry = ty;
              break;
            }
          }
          p.isAlive = true;
          p.x = rx * TILE_SIZE + (TILE_SIZE - PLAYER_SIZE) / 2;
          p.y = ry * TILE_SIZE + (TILE_SIZE - PLAYER_SIZE) / 2;
          p.score = Math.max(0, p.score - PENALTY_DEATH);
          p.currentBombs = 0;
        }
      }

      room.bombs = room.bombs.filter((b: any) => {
        if (now - b.placedAt > 3000) {
          if (room.players[b.owner]) room.players[b.owner].currentBombs--;
          const dirs = [
            { x: 0, y: 0 },
            { x: 1, y: 0 },
            { x: -1, y: 0 },
            { x: 0, y: 1 },
            { x: 0, y: -1 },
          ];
          const bx = b.x / TILE_SIZE,
            by = b.y / TILE_SIZE;
          dirs.forEach((d) => {
            for (let i = 0; i <= b.range; i++) {
              if (d.x === 0 && d.y === 0 && i > 0) continue;
              const tx = bx + d.x * i,
                ty = by + d.y * i;
              if (tx < 0 || ty < 0 || tx >= MAP_SIZE || ty >= MAP_SIZE) break;
              if (room.map[ty][tx] === 1) break;

              room.explosions.push({
                x: tx * TILE_SIZE,
                y: ty * TILE_SIZE,
                expires: now + 500,
              });

              if (room.map[ty][tx] === 2) {
                room.map[ty][tx] = 0;
                if (Math.random() < 0.3) {
                  const rand = Math.random();
                  let type: "bomb" | "range" | "speed" = "bomb";
                  if (rand < 0.33) type = "range";
                  else if (rand < 0.66) type = "speed";
                  room.items.push({
                    id: `i_${Date.now()}_${tx}`,
                    x: tx * TILE_SIZE,
                    y: ty * TILE_SIZE,
                    type,
                  });
                }
                break;
              }
              for (let pid in room.players) {
                let p = room.players[pid];
                if (
                  p.isAlive &&
                  p.x < tx * TILE_SIZE + 32 &&
                  p.x + PLAYER_SIZE > tx * TILE_SIZE &&
                  p.y < ty * TILE_SIZE + 32 &&
                  p.y + PLAYER_SIZE > ty * TILE_SIZE
                ) {
                  p.isAlive = false;
                  p.respawnTime = now + RESPAWN_TIME_PLAYER;
                  if (room.players[b.owner] && b.owner !== pid)
                    room.players[b.owner].score += SCORE_PLAYER;
                }
              }
              room.creeps = room.creeps.filter((c) => {
                if (
                  Math.abs(c.x - tx * TILE_SIZE) < 20 &&
                  Math.abs(c.y - ty * TILE_SIZE) < 20
                ) {
                  if (room.players[b.owner])
                    room.players[b.owner].score += c.scoreVal;
                  return false;
                }
                return true;
              });
            }
          });
          return false;
        }
        return true;
      });
      room.explosions = room.explosions.filter((e: any) => e.expires > now);
    }
    io.to(roomId).emit("state", {
      players: room.players,
      bombs: room.bombs,
      explosions: room.explosions,
      creeps: room.creeps,
      items: room.items,
      map: room.map,
      time: Math.ceil(room.timeLeft),
      gameState: room.state,
    });
  }
}, 1000 / 60);

httpServer.listen(Number(PORT), "0.0.0.0", () => {
  console.log(`Server running on port ${PORT}`);
});
