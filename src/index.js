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
    if (!partner || partner.readyState !== 1) return;

    const raw =
      typeof message === "string"
        ? message
        : new TextDecoder().decode(message);

    try {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.type === "typing") {
        partner.send(JSON.stringify({ type: "typing" }));
        return;
      }
      if (parsed && parsed.type === "chat" && typeof parsed.text === "string") {
        const clean = parsed.text.trim().slice(0, 300);
        if (clean) {
          partner.send(JSON.stringify({ type: "chat", text: clean }));
        }
        return;
      }
    } catch {}

    const fallback = String(raw).trim().slice(0, 300);
    if (fallback) {
      partner.send(JSON.stringify({ type: "chat", text: fallback }));
    }
  }

  async webSocketClose(ws) {
    if (this.waiting === ws) {
      this.waiting = null;
    }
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
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover, interactive-widget=resizes-content">
  <title>JAM's ランダムチャット（非公式）</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      height: 100dvh;
      overflow: hidden;
      background: #f0fdf4;
      color: #14532d;
      font-family: system-ui, -apple-system, "Hiragino Sans", "Noto Sans JP", sans-serif;
      -webkit-text-size-adjust: 100%;
    }
    body { display: flex; flex-direction: column; }
    header {
      background: #16a34a;
      color: #fff;
      padding: 12px;
      text-align: center;
      font-weight: bold;
      flex-shrink: 0;
    }
    .notice {
      font-size: 11px;
      background: #dcfce7;
      padding: 6px;
      text-align: center;
      color: #166534;
      flex-shrink: 0;
    }
    #start-box, #chat-box {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
      max-width: 600px;
      width: 100%;
      margin: 0 auto;
    }
    #start-box {
      justify-content: center;
      align-items: center;
      text-align: center;
      gap: 16px;
    }
    #chat-box { display: none; gap: 8px; }
    .msg-wrap {
      flex: 1;
      min-height: 0;
      position: relative;
      display: flex;
      flex-direction: column;
    }
    #messages {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      background: #fff;
      border-radius: 12px;
      padding: 12px;
      border: 1px solid #bbf7d0;
      display: flex;
      flex-direction: column;
      gap: 8px;
      overscroll-behavior: contain;
    }
    .msg {
      padding: 8px 12px;
      border-radius: 12px;
      max-width: 78%;
      word-break: break-word;
      overflow-wrap: anywhere;
      font-size: 15px;
      line-height: 1.45;
    }
    .me { background: #22c55e; color: #fff; align-self: flex-end; }
    .other { background: #f3f4f6; color: #1f2937; align-self: flex-start; }
    .sys {
      text-align: center;
      font-size: 12px;
      color: #6b7280;
      align-self: center;
      padding: 4px 10px;
    }
    .typing {
      position: absolute;
      left: 10px;
      bottom: 8px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: rgba(255, 255, 255, 0.95);
      border: 1px solid #bbf7d0;
      color: #166534;
      font-size: 12px;
      padding: 5px 10px;
      border-radius: 999px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
    }
    .typing[hidden] { display: none; }
    .typing i {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: #16a34a;
      animation: blink 1.2s infinite;
    }
    .typing i:nth-child(2) { animation-delay: 0.2s; }
    .typing i:nth-child(3) { animation-delay: 0.4s; }
    @keyframes blink {
      0%, 80%, 100% { opacity: 0.25; }
      40% { opacity: 1; }
    }
    .row { display: flex; gap: 8px; flex-shrink: 0; align-items: center; }
    input {
      flex: 1;
      min-width: 0;
      padding: 11px 12px;
      border: 1px solid #86efac;
      border-radius: 10px;
      font-size: 16px;
      background: #fff;
      color: #14532d;
    }
    button {
      padding: 11px 16px;
      background: #16a34a;
      color: #fff;
      border: none;
      border-radius: 10px;
      font-weight: bold;
      font-size: 15px;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
    }
    button:disabled { opacity: 0.45; cursor: default; }
    button.sub { background: #dc2626; padding: 11px 12px; font-size: 14px; }
  </style>
</head>
<body>
  <header>🍏 JAM's ランダムチャット</header>
  <div class="notice">※ファンによる非公式交流サイトです。個人情報やチケット売買の書き込みは禁止です。</div>

  <div id="start-box">
    <h2>ミセスファン同士で話そう🍏</h2>
    <p style="font-size:14px;color:#166534;margin:0">推し曲やライブの感想など、ランダムに繋がったJAM'sと気軽にチャットできます。</p>
    <button type="button" onclick="startChat()">チャット相手を探す</button>
  </div>

  <div id="chat-box">
    <div class="msg-wrap">
      <div id="messages" aria-live="polite"></div>
      <div class="typing" id="typing" hidden>
        <i></i><i></i><i></i><span>相手が入力しています</span>
      </div>
    </div>
    <div class="row">
      <button type="button" class="sub" onclick="nextChat()">次へ</button>
      <input id="input" placeholder="メッセージを入力..." maxlength="300" disabled>
      <button type="button" id="send" onclick="sendMsg()" disabled>送信</button>
    </div>
  </div>

  <script>
    let ws, typingTimer = null, lastTypingAt = 0;
    const msgs = document.getElementById("messages");
    const input = document.getElementById("input");
    const send = document.getElementById("send");
    const chatBox = document.getElementById("chat-box");
    const typingEl = document.getElementById("typing");

    function nearBottom() {
      return msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 100;
    }

    function scrollToEnd(force) {
      if (force || nearBottom()) {
        msgs.scrollTop = msgs.scrollHeight;
      }
    }

    function showTyping(on) {
      const stick = nearBottom();
      typingEl.hidden = !on;
      if (on && stick) scrollToEnd(true);
      clearTimeout(typingTimer);
      if (on) {
        typingTimer = setTimeout(() => showTyping(false), 4500);
      }
    }

    function startChat() {
      document.getElementById("start-box").style.display = "none";
      chatBox.style.display = "flex";
      connect();
    }

    function extractPayload(raw) {
      if (typeof raw !== "string") {
        return { kind: "chat", text: String(raw ?? "") };
      }
      try {
        const d = JSON.parse(raw);
        if (d && typeof d === "object") {
          if (d.type === "typing") return { kind: "typing" };
          if (d.type === "chat" && typeof d.text === "string") {
            return { kind: "chat", text: d.text };
          }
          if (d.type === "waiting" || d.type === "matched" || d.type === "left") {
            return { kind: d.type };
          }
        }
      } catch {}

      const mTyping = raw.match(/^\{"type"\s*:\s*"typing"\}$/);
      if (mTyping) return { kind: "typing" };

      const mChat = raw.match(/^\{"type"\s*:\s*"chat"\s*,\s*"text"\s*:\s*"([\s\S]*)"\}$/);
      if (mChat) {
        return {
          kind: "chat",
          text: mChat[1].replace(/\\"/g, '"').replace(/\\\\/g, "\\")
        };
      }

      return { kind: "chat", text: raw };
    }

    function addMsg(t, c) {
      const stick = c === "me" || nearBottom();
      const d = document.createElement("div");
      d.className = "msg " + c;
      d.textContent = t;
      msgs.appendChild(d);
      if (stick) scrollToEnd(true);
    }

    function connect() {
      if (ws) {
        try { ws.close(); } catch {}
      }
      showTyping(false);
      msgs.innerHTML = "";
      const p = location.protocol === "https:" ? "wss:" : "ws:";
      ws = new WebSocket(p + "//" + location.host + "/ws");

      ws.onmessage = (e) => {
        let d;
        try {
          d = JSON.parse(e.data);
        } catch {
          const pItem = extractPayload(e.data);
          if (pItem.kind === "typing") {
            showTyping(true);
          } else if (pItem.kind === "chat" && pItem.text) {
            showTyping(false);
            addMsg(pItem.text, "other");
          }
          return;
        }

        if (!d || typeof d.type !== "string") return;

        if (d.type === "waiting") {
          showTyping(false);
          addMsg("他のJAM'sを探しています...", "sys");
          input.disabled = send.disabled = true;
        } else if (d.type === "matched") {
          showTyping(false);
          addMsg("相手が見つかりました！挨拶してみよう🍏", "sys");
          input.disabled = send.disabled = false;
          input.focus();
        } else if (d.type === "chat" && typeof d.text === "string") {
          const inner = extractPayload(d.text);
          if (inner.kind === "typing") {
            showTyping(true);
          } else if (inner.kind === "chat") {
            showTyping(false);
            if (inner.text) addMsg(inner.text, "other");
          }
        } else if (d.type === "typing") {
          showTyping(true);
        } else if (d.type === "left") {
          showTyping(false);
          addMsg("相手が退出しました。「次へ」で新しい相手を探せます。", "sys");
          input.disabled = send.disabled = true;
        }
      };
    }

    function sendMsg() {
      const t = input.value.trim();
      if (!t || !ws || ws.readyState !== 1) return;
      ws.send(JSON.stringify({ type: "chat", text: t }));
      addMsg(t, "me");
      input.value = "";
      lastTypingAt = 0;
    }

    function nextChat() {
      connect();
    }

    input.addEventListener("input", () => {
      if (!ws || ws.readyState !== 1 || input.disabled || !input.value.trim()) return;
      const now = Date.now();
      if (now - lastTypingAt > 2500) {
        lastTypingAt = now;
        ws.send(JSON.stringify({ type: "typing" }));
      }
    });

    input.addEventListener("focus", () => {
      setTimeout(() => scrollToEnd(true), 200);
    });

    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        sendMsg();
      }
    });
  </script>
</body>
</html>`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/ws") {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("Expected WebSocket", { status: 426 });
      }
      const id = env.CHAT_ROOM.idFromName("global-lobby");
      return env.CHAT_ROOM.get(id).fetch(request);
    }
    return new Response(HTML, {
      headers: { "Content-Type": "text/html; charset=utf-8" }
    });
  }
};
