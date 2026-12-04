const WS_BASE_URL = "wss://websocket.azhkthg1.net/websocket?token=";
const DEFAULT_TOKEN =
  "eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJnZW5kZXIiOjAsImNhblZpZXdTdGF0IjpmYWxzZSwiZGlzcGxheU5hbWUiOiJzc2NoaWNobWVtIiwiYm90IjowLCJpc01lcmNoYW50IjpmYWxzZSwidmVyaWZpZWRCYW5rQWNjb3VudCI6ZmFsc2UsInBsYXlFdmVudExvYmJ5IjpmYWxzZSwiY3VzdG9tZXJJZCI6MzI2OTA1OTg1LCJhZmZJZCI6InN1bndpbiIsImJhbm5lZCI6ZmFsc2UsImJyYW5kIjoic3VuLndpbiIsInRpbWVzdGFtcCI6MTc2NTQ2OTYxNjg3MCwibG9ja0dhbWVzIjpbXSwiYW1vdW50IjowLCJsb2NrQ2hhdCI6ZmFsc2UsInBob25lVmVyaWZpZWQiOmZhbHNlLCJpcEFkZHJlc3MiOiIyNDAyOjgwMDo2ZjVmOmNiYzU6ODRjMTo2YzQzOjhmZGQ6NDdkYSIsIm11dGUiOmZhbHNlLCJhdmF0YXIiOiJodHRwczovL2ltYWdlcy5zd2luc2hvcC5uZXQvaW1hZ2VzL2F2YXRhci9hdmF0YXJfMTkucG5nIiwicGxhdGZvcm1JZCI6MiwidXNlcklkIjoiOWQyMTliNGYtMjQxYS00ZmU2LTkyNDItMDQ5MWYxYzRhMDVjIiwicmVnVGltZSI6MTc2MzcyNzkwNzk0MCwicGhvbmUiOiIiLCJkZXBvc2l0IjpmYWxzZSwidXNlcm5hbWUiOiJTQ19naWF0aGluaDIxMzMifQ.XGiELjKKAgIc-0dKYjZFOlDeH2e-LC_PvrvrzPcdY1U";
const DEFAULT_SIGNATURE =
  "473ABDDDA6BDD74D8F0B6036223B0E3A002A518203A9BB9F95AD763E3BF969EC2CBBA61ED1A3A9E217B52A4055658D7BEA38F89B806285974C7F3F62A9400066709B4746585887D00C9796552671894F826E69EFD234F6778A5DDC24830CEF68D51217EF047644E0B0EB1CB26942EB34AEF114AEC36A6DF833BB10F7D122EA5E";

let cache = {
  ts: 0,
  items: []
};

function normHistoryItem(raw) {
  const session = Number(raw?.sid ?? raw?.session ?? 0) || 0;
  const dice = Array.isArray(raw?.dice)
    ? raw.dice.map(Number)
    : [Number(raw?.d1), Number(raw?.d2), Number(raw?.d3)];
  const validDice = dice.length === 3 && dice.every((n) => Number.isFinite(n));
  const total = validDice
    ? dice.reduce((a, b) => a + b, 0)
    : Number(raw?.total ?? 0) || 0;

  return {
    session,
    dice: validDice ? dice : [],
    total,
    result: total >= 11 ? "Tài" : "Xỉu",
    tx: total >= 11 ? "T" : "X"
  };
}

function fetchHistoryFromWs(token, signature) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS_BASE_URL}${token}`);
    let pingTimer = null;
    let settled = false;

    const done = (err, data = []) => {
      if (settled) return;
      settled = true;
      if (pingTimer) clearInterval(pingTimer);
      try {
        ws.close();
      } catch {}
      if (err) reject(err);
      else resolve(data);
    };

    const timeout = setTimeout(() => {
      done(new Error("Timeout chờ dữ liệu lịch sử htr từ WebSocket"));
    }, 10000);

    ws.addEventListener("open", () => {
      const authPayload = [
        1,
        "MiniGame",
        "SC_giathinh2133",
        "thinh211",
        {
          info: JSON.stringify({
            ipAddress: "2402:800:62cd:b4d1:8c64:a3c9:12bf:c19a",
            wsToken: token,
            userId: "cdbaf598-e4ef-47f8-b4a6-a4881098db86",
            username: "SC_hellokietne212",
            timestamp: Date.now()
          }),
          signature,
          pid: 5,
          subi: true
        }
      ];

      ws.send(JSON.stringify(authPayload));
      ws.send(JSON.stringify([6, "MiniGame", "taixiuPlugin", { cmd: 1005 }]));

      pingTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify([6, "MiniGame", "taixiuPlugin", { cmd: 1005 }]));
        }
      }, 2000);
    });

    ws.addEventListener("message", (event) => {
      try {
        const text =
          typeof event.data === "string"
            ? event.data
            : new TextDecoder().decode(event.data);
        if (!text.startsWith("[") && !text.startsWith("{")) return;

        const json = JSON.parse(text);
        if (Array.isArray(json) && Array.isArray(json[1]?.htr)) {
          const parsed = json[1].htr
            .map(normHistoryItem)
            .filter((i) => i.session > 0)
            .sort((a, b) => b.session - a.session);
          clearTimeout(timeout);
          done(null, parsed);
        }
      } catch {}
    });

    ws.addEventListener("error", (e) => {
      clearTimeout(timeout);
      done(new Error(e?.message || "Lỗi kết nối WebSocket"));
    });
  });
}

async function getHistory(env, force = false) {
  const now = Date.now();
  if (!force && cache.items.length > 0 && now - cache.ts < 5000) {
    return cache.items;
  }

  const token = env?.WS_TOKEN || DEFAULT_TOKEN;
  const signature = env?.WS_SIGNATURE || DEFAULT_SIGNATURE;
  const items = await fetchHistoryFromWs(token, signature);

  if (items.length > 0) {
    cache = { ts: Date.now(), items };
  }
  return items;
}

function jsonResp(obj, status = 200) {
  return new Response(JSON.stringify(obj, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Cache-Control": "no-store"
    }
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type"
        }
      });
    }

    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";

    try {
      if (["/", "/history", "/lichsu", "/api/taixiu/history"].includes(pathname)) {
        const limit = Math.max(1, Math.min(200, Number(url.searchParams.get("limit") || 30)));
        const force = url.searchParams.get("refresh") === "1";
        const items = await getHistory(env, force);
        return jsonResp({
          status: 0,
          count: Math.min(limit, items.length),
          data: items.slice(0, limit)
        });
      }

      return jsonResp({ status: 404, message: "not found" }, 404);
    } catch (err) {
      return jsonResp(
        { status: 500, message: String(err?.message || err).slice(0, 240) },
        500
      );
    }
  }
};
