import { randomUUID } from "node:crypto";

export async function conversationCases({ a, b, c, Client, admin, asActor, expect, pass, requests, setMock, waitForMock, takeRelease }) {
  const path = id => "/api/conversations/" + id;
  const create = async client => { const id = randomUUID(), result = await client.request("/api/conversations", { conversationId: id }); expect(result.status === 200, "Conversation creation failed"); return id; };
  const get = (client, id, suffix = "") => client.request(path(id) + suffix);
  const send = (client, id, input) => client.request(path(id) + "/turns", input);
  const body = (question, afterTurnId = null, scope = "all") => ({ turnId: randomUUID(), attemptId: randomUUID(), question, scope, afterTurnId });
  const remove = (client, id) => client.request(path(id), undefined, { Origin: "http://127.0.0.1:3001" }, "DELETE");
  const retry = (client, id, turnId, attemptId = randomUUID()) => client.request(path(id) + "/turns/" + turnId + "/retry", { attemptId });
  await admin.query("DELETE FROM app.request_budgets WHERE actor_id=ANY($1::text[]) AND kind='query'", [[a.id, b.id, c.id]]);
  expect((await c.client.request("/api/auth/sign-in/email", { email: c.email, password: c.password })).status === 200, "Conversation fixture re-login failed");
  const id = await create(c.client);
  expect((await c.client.request("/api/conversations", { conversationId: id })).status === 200, "Creating the same conversation was not idempotent");
  expect((await get(b.client, id)).status === 404, "Another account opened a private conversation");
  expect((await b.client.request(path(id), { title: "Forged" }, {}, "PATCH")).status === 404, "Another account renamed a conversation");
  expect((await remove(b.client, id)).status === 404, "Another account deleted a conversation");
  expect((await c.client.request("/api/conversations?cursor=invalid")).status === 400, "An invalid conversation cursor was accepted");
  const outsider = new Client();
  expect((await outsider.request("/api/conversations")).status === 401, "A signed-out user listed conversations");
  expect((await c.client.request(path(id), { title: "Cross origin" }, { Origin: "http://outside.example" }, "PATCH")).status === 403, "A cross-origin chat mutation was accepted");
  pass("saved conversations enforce account isolation, origin checks, and idempotent creation");

  const first = body("I am building a fictional greenhouse planner called Moss.");
  const firstReply = await send(c.client, id, first);
  expect(firstReply.status === 200 && firstReply.data.turns.length === 1 && firstReply.data.turns[0].state === "completed", "The first message/reply was not saved atomically");
  const follow = body("Can you expand on that?", first.turnId);
  const followed = await send(c.client, id, follow);
  expect(followed.status === 200 && followed.data.turns.at(-1).reply.history.turnsUsed === 1, "Follow-up history was not used");
  const input = requests.at(-1);
  expect(input.messages[1].role === "user" && input.messages[1].content === first.question && input.messages[2].role === "assistant", "Prior turns were not in conversation order");
  expect(!JSON.stringify(input).includes(first.turnId) && !JSON.stringify(input).includes(id), "Conversation identifiers reached the provider");
  const reload = await get(c.client, id);
  expect(reload.status === 200 && reload.data.turns.map(t => t.id).join(",") === [first.turnId, follow.turnId].join(","), "A reload changed or lost saved messages");
  expect((await c.client.request(path(id), { title: "Moss development" }, {}, "PATCH")).status === 200, "Conversation rename failed");
  const fresh = new Client();
  expect((await fresh.request("/api/auth/sign-in/email", { email: c.email, password: c.password })).status === 200, "Fresh chat session failed");
  expect((await get(fresh, id)).data.conversation.title === "Moss development", "A fresh session lost the conversation or title");
  pass("messages, titles, and follow-up context survive reload and a fresh authenticated session");

  const replayCount = requests.length;
  const replay = await send(c.client, id, follow);
  expect(replay.status === 200 && replay.data.replayed && requests.length === replayCount, "A completed message replay called the model again");
  expect((await send(c.client, id, { ...follow, question: "Different content" })).status === 409, "A stable message identifier accepted changed content");
  expect((await send(c.client, id, body("Stale tab", first.turnId))).status === 409, "A stale window appended a message");
  expect((await send(c.client, id, { ...body("Reused attempt", follow.turnId), attemptId: follow.attemptId })).status === 409, "An attempt identifier was reused for a different message");
  pass("completed replays return saved results without calls; changed content and stale tabs are rejected");

  setMock("chat/completions", "hold");
  const heldBody = body("Continue the fictional planner discussion.", follow.turnId), pending = send(c.client, id, heldBody);
  await waitForMock(pending); const heldCount = requests.length;
  const heldReplay = await send(c.client, id, heldBody);
  expect(heldReplay.status === 202 && heldReplay.data.turns.at(-1).state === "processing" && requests.length === heldCount, "An in-flight replay dispatched a duplicate model request");
  expect((await send(c.client, id, body("Concurrent message", follow.turnId))).status === 409, "Concurrent messages reordered a conversation");
  takeRelease()(); expect((await pending).status === 200, "The held conversation reply failed");
  pass("in-flight replays expose saved processing status and concurrent sends cannot reorder turns");

  setMock("chat/completions", "bad-citation");
  const failedBody = body("Explain the fictional planner.", heldBody.turnId);
  expect((await send(c.client, id, failedBody)).status === 502, "Invalid answer was saved as successful");
  const failed = (await get(c.client, id)).data.turns.at(-1);
  expect(failed.state === "failed" && failed.question === failedBody.question && failed.reply === null, "A failed reply lost its original user message");
  const beforeRetry = requests.length;
  expect((await send(c.client, id, failedBody)).status === 200 && requests.length === beforeRetry, "Replaying a failed attempt automatically called the provider");
  const retryId = randomUUID(), retried = await retry(c.client, id, failed.id, retryId);
  expect(retried.status === 200 && retried.data.turns.length === 4 && retried.data.turns.at(-1).assistantId === failed.assistantId, "Retry duplicated a user message or reply identity");
  const retryCalls = requests.length;
  expect((await retry(c.client, id, failed.id, retryId)).status === 200 && requests.length === retryCalls, "Retry replay was not idempotent");
  expect((await retry(c.client, id, failed.id)).status === 409, "A completed reply was regenerated through retry");
  pass("failed replies persist and explicit retries keep stable message identities without duplicate calls");

  setMock("chat/completions", "hold");
  const staleBody = body("A recovery fixture question.", failed.id), stalePending = send(c.client, id, staleBody);
  await waitForMock(stalePending); const releaseStale = takeRelease();
  await admin.query("UPDATE app.conversation_turns SET processing_started_at=now()-interval '3 minutes' WHERE id=$1", [staleBody.turnId]);
  await admin.query("UPDATE app.ai_requests SET created_at=now()-interval '3 minutes' WHERE id=$1", [staleBody.attemptId]);
  expect((await get(c.client, id)).data.turns.at(-1).state === "failed", "An interrupted reply could not be recovered");
  const recovered = await retry(c.client, id, staleBody.turnId);
  expect(recovered.status === 200, "An interrupted reply could not be retried");
  const recoveredId = recovered.data.turns.at(-1).attemptId;
  releaseStale(); expect((await stalePending).status === 409, "An old worker overwrote a recovered reply");
  expect((await get(c.client, id)).data.turns.at(-1).attemptId === recoveredId, "A late completion replaced the current attempt");
  pass("interrupted requests recover safely and late workers cannot overwrite a newer retry");

  // Populate pagination fixtures without spending provider calls.
  await asActor(c, async db => {
    for (let sequence = 6; sequence <= 32; sequence++) {
      const turnId = randomUUID(), attemptId = randomUUID();
      await db.query(`INSERT INTO app.conversation_turns(id,conversation_id,owner_id,sequence,question,scope,state,current_attempt_id,answer_text,mode,finished_at)
        VALUES($1,$2,$3,$4,'A pagination fixture.','all','completed',$5,'A fictional pagination reply.','ai',now())`, [turnId, id, c.id, sequence, attemptId]);
      await db.query("INSERT INTO app.conversation_attempts(id,turn_id,conversation_id,owner_id) VALUES($1,$2,$3,$4)", [attemptId, turnId, id, c.id]);
    }
    await db.query("UPDATE app.conversations SET next_sequence=33 WHERE id=$1", [id]);
    for (let i = 0; i < 31; i++) await db.query("INSERT INTO app.conversations(id,owner_id,title) VALUES($1,$2,'A pagination fixture')", [randomUUID(), c.id]);
  });
  const newest = (await get(c.client, id)).data, earlier = (await get(c.client, id, "?beforeSequence=" + newest.beforeSequence)).data;
  const ordered = [...earlier.turns, ...newest.turns].map(t => t.sequence);
  expect(newest.turns.length === 25 && ordered.length === 32 && ordered.every((value, index) => value === index + 1), "Message pagination lost or duplicated turns");
  const lists = (await c.client.request("/api/conversations")).data;
  const more = (await c.client.request("/api/conversations?cursor=" + encodeURIComponent(lists.nextCursor))).data;
  expect(lists.conversations.length === 30 && new Set([...lists.conversations, ...more.conversations].map(item => item.id)).size >= 32, "Conversation pagination lost rows");
  expect((await get(c.client, id, "?beforeSequence=NaN")).status === 400, "Invalid message pagination was accepted");
  pass("conversation and message pagination preserve stable ordering without duplicate rows");

  const extracted = await c.client.request("/api/assistant/suggestions", { messageId: first.turnId, requestId: randomUUID() });
  expect(extracted.status === 200 && extracted.data.count === 1, "Saved-message memory extraction failed");
  const memory = extracted.data.workspace.state.memories.find(item => item.sourceMessageId === first.turnId);
  expect(memory && memory.sourceConversationId === id && memory.evidence === first.question, "Suggestion did not retain its private source link");
  const source = await get(c.client, id, "/source?messageId=" + first.turnId);
  expect(source.status === 200 && source.data.text === first.question, "The original saved message could not be opened");
  expect((await get(b.client, id, "/source?messageId=" + first.turnId)).status === 404, "Source-message access crossed accounts");
  expect((await c.client.request("/api/assistant/suggestions", { messageId: failed.assistantId, requestId: randomUUID() })).status === 404, "An assistant message was accepted as a memory source");
  expect((await get(c.client, id, "?beforeSequence=2")).data.turns.find(t => t.id === first.turnId).extractionComplete, "Memory extraction status did not persist");
  const extractionCalls = requests.length;
  expect((await c.client.request("/api/assistant/suggestions", { messageId: first.turnId, requestId: randomUUID() })).status === 200 && requests.length === extractionCalls, "A reviewed saved-message extraction repeated its provider call");
  await c.client.action({ type: "memory.confirm", id: memory.id, expectedVersion: 1 });
  expect((await remove(c.client, id)).status === 200 && (await get(c.client, id)).status === 404, "Conversation deletion failed");
  const retained = (await c.client.workspace()).state.memories.find(item => item.id === memory.id);
  expect(retained?.status === "confirmed" && !retained.sourceMessageId && !retained.sourceConversationId, "Deleting chat lost a confirmed memory or left a dangling source");
  expect((await asActor(c, db => db.query("SELECT 1 FROM app.conversation_turns WHERE conversation_id=$1", [id]))).rowCount === 0, "Deleted chat retained its messages");
  pass("memory review links to owned saved user messages; deleting chat preserves saved memories and clears the link");

  await admin.query("DELETE FROM app.request_budgets WHERE actor_id=ANY($1::text[]) AND kind='query'", [[b.id, c.id]]);
  let w = await a.client.action({ type: "memory.add", text: "I am planning a fictional cobalt orchard expansion.", category: "Projects" });
  const cited = w.state.memories.find(item => item.versions.at(-1).text.includes("cobalt orchard")).id;
  w = await a.client.action({ type: "memory.add", text: "I prefer fictitious lavender tea on tiny moons.", category: "Personal" });
  const uncited = w.state.memories.find(item => item.versions.at(-1).text.includes("lavender tea")).id;
  await a.client.action({ type: "sharing.publish", recipientId: b.id, selections: [{ memoryId: cited, version: 1 }, { memoryId: uncited, version: 1 }], days: 7, expectedRevision: w.sharingRevisions[b.id] });
  const sharedChat = await create(b.client), sharedFirst = body("What cobalt orchard project was shared?");
  expect((await send(b.client, sharedChat, sharedFirst)).status === 200, "Shared conversation answer failed");
  setMock("chat/completions", "history-only");
  const derived = body("Can you expand on that?", sharedFirst.turnId), derivedReply = await send(b.client, sharedChat, derived);
  expect(derivedReply.status === 200 && derivedReply.data.turns.at(-1).reply.facts.length === 0, "The uncited derived-reply fixture was not created");
  const dependencies = (await admin.query("SELECT dependencies FROM app.conversation_turns WHERE id=$1", [derived.turnId])).rows[0].dependencies;
  expect(dependencies.some(item => item.memoryId === uncited), "A reply lost an uncited source dependency");
  await admin.query("UPDATE app.grants SET expires_at=published_at+interval '1 millisecond' WHERE memory_id=$1 AND recipient_id=$2 AND active", [uncited, b.id]);
  const withdrawn = (await get(b.client, sharedChat)).data;
  expect(withdrawn.turns.every(turn => !turn.historyAllowed), "Withdrawn sources remained eligible in saved history");
  const independent = body("Switch to a fresh fictional gardening topic.", derived.turnId);
  const newReply = await send(b.client, sharedChat, independent);
  expect(newReply.status === 200 && newReply.data.turns.at(-1).reply.history.omitted && requests.at(-1).messages.length === 2, "A withdrawn ancestor was replayed through derived conversation history");
  const resumed = body("Expand on the new topic.", independent.turnId);
  expect((await send(b.client, sharedChat, resumed)).status === 200 && requests.at(-1).messages.length === 4, "Independent later history could not resume after withdrawal");
  pass("all saved reply dependencies propagate; expired uncited ancestors cannot be replayed through later turns");
  const scoped = body("Use only my own context in this scope.", resumed.turnId, c.id);
  expect((await send(b.client, sharedChat, scoped)).status === 200 && requests.at(-1).messages.length === 2, "A scope change replayed another person's prior context");
  expect((await asActor(c, db => db.query("SELECT id FROM app.conversation_turns WHERE conversation_id=$1", [sharedChat]))).rowCount === 0, "Database RLS exposed foreign conversation turns");
  pass("scope changes exclude earlier context and PostgreSQL isolates saved conversation turns");

  const deleting = await create(c.client), deletingBody = body("Explain a fictional greenhouse project.");
  setMock("chat/completions", "hold"); const deletedPending = send(c.client, deleting, deletingBody);
  await waitForMock(deletedPending); const finishDeleted = takeRelease();
  expect((await remove(c.client, deleting)).status === 200, "A pending conversation could not be deleted");
  const nextChat = await create(c.client), nextBody = body("A new fictional conversation.");
  expect((await send(c.client, nextChat, nextBody)).status === 429, "Deleting chat released a still-running provider concurrency reservation");
  finishDeleted(); expect((await deletedPending).status === 409, "A deleted conversation returned or restored a late answer");
  expect((await get(c.client, deleting)).status === 404 && (await send(c.client, nextChat, nextBody)).status === 200, "Deletion recovery failed or resurrected the conversation");
  pass("deletion during generation discards late replies and preserves provider concurrency limits");
}
