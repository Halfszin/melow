import { test } from "node:test";
import assert from "node:assert/strict";
import { parseReminder } from "../src/core/reminders.ts";

const now = new Date(2026, 11, 21, 14, 0).getTime();
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();

test("reminders: what and when", () => {
  const p = (s) => parseReminder(s, now);
  assert.deepEqual(p("me lembre de ligar pro banco às 15h"), { text: "ligar pro banco", at: at(21, 15) });
  assert.deepEqual(p("lembrar em 10 min de beber água"), { text: "beber água", at: at(21, 14, 10) });
  assert.deepEqual(p("Me lembra amanhã às 9:30 de enviar a proposta"), { text: "enviar a proposta", at: at(22, 9, 30) });
  assert.deepEqual(p("lembrete: reunião às 9"), { text: "reunião", at: at(22, 9) });
  assert.deepEqual(p("remind me to call mom in 2 hours"), { text: "call mom", at: at(21, 16) });
  assert.equal(p("me lembre de ligar"), null);
  assert.equal(p("o que você lembra das 15h?"), null);
});
