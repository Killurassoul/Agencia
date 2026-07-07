(function () {
  var script = document.currentScript;
  var agentId = script && script.getAttribute("data-agent-id");
  var apiBase = script ? new URL(script.src).origin : window.location.origin;
  var sessionId = "web-" + Math.random().toString(36).slice(2);

  if (!agentId || document.getElementById("agencia-widget")) return;

  var root = document.createElement("div");
  root.id = "agencia-widget";
  root.innerHTML =
    '<button class="agencia-bubble" aria-label="Ouvrir le chat">Chat</button>' +
    '<section class="agencia-panel" hidden>' +
    '<header>Besoin d aide ?</header>' +
    '<div class="agencia-messages"></div>' +
    '<form><input placeholder="Ecrivez votre question..." autocomplete="off" /><button>Envoyer</button></form>' +
    "</section>";

  var style = document.createElement("style");
  style.textContent =
    "#agencia-widget{position:fixed;right:18px;bottom:18px;z-index:2147483647;font-family:Inter,Arial,sans-serif}" +
    ".agencia-bubble{border:0;border-radius:999px;padding:14px 18px;background:#111827;color:white;box-shadow:0 12px 30px #0003;cursor:pointer}" +
    ".agencia-panel{width:min(360px,calc(100vw - 36px));height:460px;background:white;border:1px solid #e5e7eb;border-radius:14px;box-shadow:0 20px 60px #0004;overflow:hidden}" +
    ".agencia-panel header{padding:14px 16px;font-weight:700;background:#111827;color:white}" +
    ".agencia-messages{height:338px;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:10px}" +
    ".agencia-msg{padding:10px 12px;border-radius:12px;max-width:88%;line-height:1.35;font-size:14px}" +
    ".agencia-user{align-self:flex-end;background:#2563eb;color:white}" +
    ".agencia-bot{align-self:flex-start;background:#f3f4f6;color:#111827}" +
    ".agencia-panel form{display:flex;gap:8px;padding:10px;border-top:1px solid #e5e7eb}" +
    ".agencia-panel input{flex:1;border:1px solid #d1d5db;border-radius:10px;padding:10px}" +
    ".agencia-panel form button{border:0;border-radius:10px;background:#111827;color:white;padding:0 12px;cursor:pointer}";

  document.head.appendChild(style);
  document.body.appendChild(root);

  var bubble = root.querySelector(".agencia-bubble");
  var panel = root.querySelector(".agencia-panel");
  var messages = root.querySelector(".agencia-messages");
  var form = root.querySelector("form");
  var input = root.querySelector("input");

  function addMessage(text, cls) {
    var item = document.createElement("div");
    item.className = "agencia-msg " + cls;
    item.textContent = text;
    messages.appendChild(item);
    messages.scrollTop = messages.scrollHeight;
  }

  bubble.addEventListener("click", function () {
    panel.hidden = !panel.hidden;
    bubble.hidden = !panel.hidden;
    if (!panel.hidden && !messages.children.length) {
      addMessage("Bonjour, comment puis-je vous aider ?", "agencia-bot");
    }
  });

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var text = input.value.trim();
    if (!text) return;
    input.value = "";
    addMessage(text, "agencia-user");

    fetch(apiBase + "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: agentId, sessionId: sessionId, message: text })
    })
      .then(function (response) {
        return response.json();
      })
      .then(function (json) {
        addMessage(json.ok ? json.data.reply : "Je n arrive pas a repondre pour le moment.", "agencia-bot");
      })
      .catch(function () {
        addMessage("Connexion impossible. Reessayez dans un instant.", "agencia-bot");
      });
  });
})();
