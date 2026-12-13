import { DurableObject } from "cloudflare:workers";

export class ChatRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.waiting = null;
    this.pairs = new Map();
  }

  async fetch(request) {
    const webSocketPair = new WebSocketPair();
    const [client, server] = Object.values(webSocketPair);
    this.ctx.acceptWebSocket(server);

    if (this.waiting && this.waiting.readyState === 1) {
      const partner = this.waiting;
      this.waiting = null;
      this.pairs.set(server, partner);
      this.pairs.set(partner, server);
      server.send(JSON.stringify({ type: "matched" }));
      partner.send(JSON.stringify({ type: "matched" }));
    } else {
      this.waiting = server;
      server.send(JSON.stringify({ type: "waiting" }));
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    const partner = this.pairs.get(ws);
    if (partner && partner.readyState === 1) {
      partner.send(JSON.stringify({ type: "chat", text: String(message).slice(0, 300) }));
    }
  }

  async webSocketClose(ws) {
    if (this.waiting === ws) this.waiting = null;
    const partner = this.pairs.get(ws);
    if (partner) {
      this.pairs.delete(ws);
      this.pairs.delete(partner);
      if (partner.readyState === 1) {
        partner.send(JSON.stringify({ type: "left" }));
      }
    }
  }
}

const HTML = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>JAM's ランダムチャット（非公式）</title>
<style>
  body { font-family: sans-serif; margin: 0; background: #f0fdf4; color: #14532d; display: flex; flex-direction: column; height: 100dvh; }
  header { background: #16a34a; color: white; padding: 12px; text-align: center; font-weight: bold; }
  .notice { font-size: 11px; background: #dcfce7; padding: 6px; text-align: center; color: #166534; }
  #start-box, #chat-box { flex: 1; display: flex; flex-direction: column; padding: 16px; max-width: 600px; width: 100%; margin: 0 auto; box-sizing: border-box; }
  #start-box { justify-content: center; align-items: center; text-align: center; gap: 16px; }
  #chat-box { display: none; }
  #messages { flex: 1; overflow-y: auto; background: white; border-radius: 12px; padding: 12px; margin-bottom: 10px; border: 1px solid #bbf7d0; display: flex; flex-direction: column; gap: 8px; }
  .msg { padding: 8px 12px; border-radius: 12px; max-width: 75%; word-break: break-word; font-size: 15px; }
  .me { background: #22c55e; color: white; align-self: flex-end; }
  .other { background: #f3f4f6; color: #1f2937; align-self: flex-start; }
  .sys { text-align: center; font-size: 12px; color: #6b7280; align-self: center; }
  .row { display: flex; gap: 8px; }
  input { flex: 1; padding: 12px; border: 1px solid #86efac; border-radius: 8px; font-size: 16px; }
  button { padding: 12px 20px; background: #16a34a; color: white; border: none; border-radius: 8px; font-weight: bold; font-size: 16px; cursor: pointer; }
  button.sub { background: #dc2626; padding: 12px 14px; font-size: 14px; }
</style>
</head>
<body>
<header>🍏 JAM's ランダムチャット</header>
<div class="notice">※ファンによる非公式交流サイトです。個人情報やチケット売買の書き込みは禁止です。</div>

<div id="start-box">
  <h2>ミセスファン同士で話そう🍏</h2>
  <p style="font-size: 14px; color: #166534;">推し曲やライブの感想など、ランダムに繋がったJAM'sと気軽にチャットできます。</p>
  <button onclick="startChat()">チャット相手を探す</button>
</div>

<div id="chat-box">
  <div id="messages"></div>
  <div class="row">
    <input id="input" placeholder="メッセージを入力..." disabled>
    <button id="send" onclick="sendMsg()" disabled>送信</button>
    <button class="sub" onclick="nextChat()">次へ</button>
  </div>
</div>

<script>
let ws;
const msgs = document.getElementById("messages");
const input = document.getElementById("input");
const send = document.getElementById("send");

function startChat() {
  document.getElementById("start-box").style.display = "none";
  document.getElementById("chat-box").style.display = "flex";
  connect();
}

function addMsg(text, cls) {
  const d = document.createElement("div");
  d.className = "msg " + cls;
  d.textContent = text;
  msgs.appendChild(d);
  msgs.scrollTop = msgs.scrollHeight;
}

function connect() {
  if (ws) ws.close();
  msgs.innerHTML = "";
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  ws = new WebSocket(proto + "//" + location.host + "/ws");
  ws.onmessage = (e) => {
    const data = JSON.parse(e.data);
    if (data.type === "waiting") {
      addMsg("他のJAM'sを探しています...", "sys");
      input.disabled = send.disabled = true;
    } else if (data.type === "matched") {
      addMsg("相手が見つかりました！挨拶してみよう🍏", "sys");
      input.disabled = send.disabled = false;
    } else if (data.type === "chat") {
      addMsg(data.text, "other");
    } else if (data.type === "left") {
      addMsg("相手が退出しました。「次へ」で新しい相手を探せます。", "sys");
      input.disabled = send.disabled = true;
    }
  };
}

function sendMsg() {
  const t = input.value.tr
