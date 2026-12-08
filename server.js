const http = require("http");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Süper Derbi 2D Online Sunucusu Çalışıyor!");
});

const wss = new WebSocketServer({ server });
const rooms = new Map();

function generateCode() {
  let code;
  do {
    code = String(Math.floor(1000 + Math.random() * 9000));
  } while (rooms.has(code));
  return code;
}

function safeSend(ws, obj) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(obj));
  }
}

wss.on("connection", (ws) => {
  ws.roomCode = null;
  ws.role = null;

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === "create_room") {
      const code = generateCode();
      rooms.set(code, {
        host: ws,
        guest: null,
        hostTeam: msg.team || "fb",
        guestTeam: msg.guestTeam || "gs",
        duration: Number(msg.duration) || 180
      });
      ws.roomCode = code;
      ws.role = "host";
      safeSend(ws, { type: "room_created", code });
      return;
    }

    if (msg.type === "join_room") {
      const code = String(msg.code || "").trim();
      const room = rooms.get(code);
      if (!room) {
        safeSend(ws, { type: "error", message: "Oda bulunamadı. Kodu kontrol et." });
        return;
      }
      if (room.guest) {
        safeSend(ws, { type: "error", message: "Bu oda dolu." });
        return;
      }
      room.guest = ws;
      ws.roomCode = code;
      ws.role = "guest";

      safeSend(ws, {
        type: "joined_room",
        code,
        hostTeam: room.hostTeam,
        guestTeam: room.guestTeam,
        duration: room.duration
      });
      safeSend(room.host, {
        type: "guest_joined",
        guestTeam: room.guestTeam
      });
      return;
    }

    const room = ws.roomCode ? rooms.get(ws.roomCode) : null;
    if (!room) return;

    if (ws.role === "host" && room.guest) {
      if (msg.type === "start_match" || msg.type === "state_sync") {
        safeSend(room.guest, msg);
      }
    } else if (ws.role === "guest" && room.host) {
      if (msg.type === "guest_input" || msg.type === "guest_action") {
        safeSend(room.host, msg);
      }
    }
  });

  ws.on("close", () => {
    const code = ws.roomCode;
    if (!code) return;
    const room = rooms.get(code);
    if (!room) return;

    const peer = ws.role === "host" ? room.guest : room.host;
    safeSend(peer, { type: "peer_left", message: "Diğer oyuncu odadan ayrıldı." });
    rooms.delete(code);
  });
});

server.listen(PORT, () => {
  console.log(`Sunucu ${PORT} portunda çalışıyor...`);
});
