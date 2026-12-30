const http = require("http");
const { WebSocketServer, WebSocket } = require("ws");

const server = http.createServer((req, res) => {
  res.writeHead(200, {"content-type":"text/plain; charset=utf-8"});
  res.end("Traitor Orbit multiplayer relay is running.");
});
const wss = new WebSocketServer({ server });
const rooms = new Map();
const clients = new Map();
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function send(ws, data) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}
function code4() {
  let code;
  do { code = Array.from({length:4},()=>alphabet[Math.random()*alphabet.length|0]).join(""); }
  while (rooms.has(code));
  return code;
}
function closeRoom(room) {
  if (!room) return;
  rooms.delete(room.code);
  for (const ws of room.guests.values()) {
    send(ws,{type:"error",message:"Gazda a închis camera."});
    try { ws.close(); } catch {}
  }
  room.guests.clear();
}
wss.on("connection", ws => {
  const state = { room:null, role:null, transportId:null };
  clients.set(ws,state);
  ws.on("message", raw => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (!msg || typeof msg.type !== "string") return;

    if (msg.type === "create") {
      if (state.room) return;
      const code = code4();
      const room = { code, host:ws, guests:new Map(), nextTransportId:1 };
      rooms.set(code,room);
      state.room=room; state.role="host";
      send(ws,{type:"created",code});
      return;
    }
    if (msg.type === "join") {
      if (state.room) return;
      const code = String(msg.code || "").toUpperCase().replace(/[^A-Z2-9]/g,"").slice(0,4);
      const room = rooms.get(code);
      if (!room) { send(ws,{type:"error",message:"Camera nu există sau gazda nu mai este conectată."}); return; }
      if (room.guests.size >= 14) { send(ws,{type:"error",message:"Camera este plină."}); return; }
      const id = room.nextTransportId++;
      room.guests.set(id,ws);
      state.room=room; state.role="guest"; state.transportId=id;
      send(room.host,{type:"peer_join",id});
      send(ws,{type:"joined"});
      return;
    }
    if (msg.type === "to_host" && state.role === "guest" && state.room) {
      send(state.room.host,{type:"from_client",id:state.transportId,data:msg.data});
      return;
    }
    if (msg.type === "to_client" && state.role === "host" && state.room) {
      const id = Number(msg.id);
      if (state.room.guests.has(id)) send(state.room.guests.get(id),{type:"from_host",data:msg.data});
    }
  });
  ws.on("close", () => {
    const s = clients.get(ws); clients.delete(ws);
    if (!s || !s.room) return;
    if (s.role === "host") closeRoom(s.room);
    else {
      s.room.guests.delete(s.transportId);
      send(s.room.host,{type:"peer_left",id:s.transportId});
    }
  });
});
const port = Number(process.env.PORT || 3000);
server.listen(port, "0.0.0.0", () => console.log(`Traitor Orbit relay listening on ${port}`));
