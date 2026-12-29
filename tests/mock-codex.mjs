import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";
import { appendFileSync } from "node:fs";
const send = (o) => console.log(JSON.stringify({ jsonrpc: "2.0", ...o }));
let goal;
for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  if (id == null) continue;
  if (process.env.MOCK_LOG) appendFileSync(process.env.MOCK_LOG, line + "\n");
  const thread = { id: randomUUID() };
  const turn = { id: "test", status: "completed" };
  if (method === "thread/goal/set") goal = params;
  const result = {
    "thread/goal/set": { goal },
    initialize: {},
    "model/list": {
      data: [
        {
          id: "sample",
          displayName: "Sample",
          supportedReasoningEfforts: [{ reasoningEffort: "medium" }],
        },
        {
          id: "test-6.3-astra",
          displayName: "Test 6.3 Astra",
          supportedReasoningEfforts: ["low", "high"].map((reasoningEffort) => ({
            reasoningEffort,
          })),
        },
      ],
    },
    "thread/start": { thread },
    "turn/start": { turn },
  }[method];
  send({ id, result });
  if (method === "turn/start") {
    const { threadId } = params;
    for (const item of [
      { type: "agentMessage", phase: "commentary", text: "Checking save" },
      {
        type: "fileChange",
        status: "completed",
        changes: [{ path: "a.gd" }, { path: "a.gd" }],
      },
    ])
      send({ method: "item/completed", params: { threadId, item } });
    if (process.env.MOCK_HOLD) continue;
    if (goal) {
      send({ method: "turn/completed", params: { threadId, turn } });
      send({
        method: "turn/started",
        params: { threadId, turn: { id: "next" } },
      });
      send({
        method: "thread/goal/updated",
        params: { threadId, goal: { ...goal, status: "complete" } },
      });
    }
    send({
      method: "item/completed",
      params: {
        threadId,
        item: { type: "agentMessage", text: "DONE\nTest OK" },
      },
    });
    send({ method: "turn/completed", params: { threadId, turn } });
  }
}
